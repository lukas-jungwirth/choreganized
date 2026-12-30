/**
 * Push subscription lifecycle — POST to register this device, DELETE to forget
 * it (→ docs/ARCHITECTURE.md, one of the three JSON endpoints the
 * load-and-form-actions rule allows, DECISIONS #20).
 *
 * A form action would be the house style, but the body here is produced by
 * `PushSubscription.toJSON()` in the browser and never typed by a person, so
 * there is no form and no progressive enhancement to preserve: without
 * JavaScript there is no subscription in the first place.
 *
 * Scoped to the **user**, not the household: a subscription belongs to a
 * browser on a device, and the same person keeps theirs when they move house
 * (→ DATA-MODEL.md `push_subscriptions`).
 */
import { error, json, type RequestEvent } from '@sveltejs/kit';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { catalog } from '$lib/i18n';
import { db } from '$lib/server/db';
import { pushSubscriptions } from '$lib/server/db/schema';
import { requireUserApi } from '$lib/server/guards';
import { readJsonBody } from '$lib/server/json-body';
import { DEVICES_MAX, isPushEndpoint } from '$lib/server/push-services';
import type { RequestHandler } from './$types';

/** Three short strings; anything bigger is not a subscription. */
const MAX_BODY_BYTES = 4096;

/** Long enough for any real push endpoint; a subscription is three short strings. */
const MAX_FIELD_CHARS = 1024;

type SubscriptionBody = {
	endpoint: string;
	keys: { p256dh: string; auth: string };
};

function readBody({ request, locals }: RequestEvent): Promise<unknown> {
	return readJsonBody(request, MAX_BODY_BYTES, catalog(locals.locale));
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0 && value.length <= MAX_FIELD_CHARS;
}

/**
 * The browser's own `PushSubscription.toJSON()` shape. Validated rather than
 * trusted: these three strings are handed straight to the push service later,
 * and a row with a null key would fail every send until someone pruned it.
 */
function parseSubscription(body: unknown): SubscriptionBody {
	const candidate = body as Partial<SubscriptionBody> | null;
	const keys = candidate?.keys;

	if (
		!isNonEmptyString(candidate?.endpoint) ||
		!isNonEmptyString(keys?.p256dh) ||
		!isNonEmptyString(keys?.auth)
	) {
		error(400, 'Expected { endpoint, keys: { p256dh, auth } }');
	}

	if (!isPushEndpoint(candidate.endpoint)) {
		// Said in the log so that a browser with a push service we don't know yet is
		// noticed. The host only: the rest of the address is the device's secret.
		const host = URL.parse(candidate.endpoint)?.host ?? 'not a URL';
		console.warn(`[push] refused a device: ${host} is not a known push service`);
		error(400, 'Not a known push service');
	}

	return { endpoint: candidate.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/**
 * Upsert on `endpoint`, because that string *is* the device: re-subscribing
 * (new keys after a browser update) must update the row rather than collide
 * with its unique index, and a second person signing in on the same phone takes
 * the endpoint over — it can only ever deliver to whoever is signed in there.
 * The app posts it again on every start for that reason (→ `push-client.ts`
 * `claimDevice`).
 */
export const POST: RequestHandler = async (event) => {
	const { request } = event;
	const user = requireUserApi(event).id;
	const { endpoint, keys } = parseSubscription(await readBody(event));
	const userAgent = request.headers.get('user-agent')?.slice(0, 512) ?? null;

	db.transaction((tx) => {
		tx.insert(pushSubscriptions)
			.values({
				userId: user,
				endpoint,
				p256dh: keys.p256dh,
				auth: keys.auth,
				userAgent,
				// The device's own language, so a nudge to a phone that never visited
				// Settings still arrives in the language the phone is set to.
				locale: event.locals.locale
			})
			.onConflictDoUpdate({
				target: pushSubscriptions.endpoint,
				set: {
					userId: user,
					p256dh: keys.p256dh,
					auth: keys.auth,
					userAgent,
					locale: event.locals.locale
				}
			})
			.run();

		// One notification goes to every row, so an account can't pile them up.
		const surplus = tx
			.select({ id: pushSubscriptions.id })
			.from(pushSubscriptions)
			.where(and(eq(pushSubscriptions.userId, user), ne(pushSubscriptions.endpoint, endpoint)))
			.orderBy(desc(pushSubscriptions.createdAt), desc(sql`rowid`))
			.all()
			.slice(DEVICES_MAX - 1)
			.map((row) => row.id);
		if (surplus.length > 0) {
			tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, surplus)).run();
		}
	});

	return json({ subscribed: true });
};

/**
 * The device asked to stop. Scoped to the signed-in user so one account can't
 * unsubscribe another's device by guessing an endpoint; a row left behind by a
 * failed delete prunes itself on the next send (410).
 */
export const DELETE: RequestHandler = async (event) => {
	const user = requireUserApi(event).id;
	const body = (await readBody(event)) as { endpoint?: unknown } | null;

	if (!isNonEmptyString(body?.endpoint)) error(400, 'Expected { endpoint }');

	const result = db
		.delete(pushSubscriptions)
		.where(and(eq(pushSubscriptions.endpoint, body.endpoint), eq(pushSubscriptions.userId, user)))
		.run();

	return json({ removed: result.changes > 0 });
};
