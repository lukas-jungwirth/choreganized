/**
 * Push subscription lifecycle — POST to register this device, DELETE to forget
 * it (→ docs/ARCHITECTURE.md, one of the JSON endpoints the
 * load-and-form-actions rule allows, DECISIONS #20).
 *
 * A form action would be the house style, but the body here is produced by
 * `PushSubscription.toJSON()` in the browser and never typed by a person, so
 * there is no form and no progressive enhancement to preserve: without
 * JavaScript there is no subscription in the first place.
 *
 * Scoped to the **user**, not the household (→ `services/push-devices.ts`).
 */
import { error, json } from '@sveltejs/kit';
import { requireUserApi } from '$lib/server/guards';
import { hostOf, isPushEndpoint } from '$lib/server/push-services';
import { removeDevice, saveDevice } from '$lib/server/services/push-devices';
import type { RequestHandler } from './$types';

/**
 * A cheap early-out, not the real bound: a body sent without `content-length`
 * (chunked) reads as 0 and sails past. adapter-node's `bodySizeLimit` is what
 * actually caps this; the three strings are then length-checked individually,
 * which is what keeps a 4 MB "endpoint" out of the database.
 */
const MAX_BODY_BYTES = 4096;

/** Long enough for any real push endpoint; a subscription is three short strings. */
const MAX_FIELD_CHARS = 1024;

type SubscriptionBody = {
	endpoint: string;
	keys: { p256dh: string; auth: string };
};

async function readBody(request: Request): Promise<unknown> {
	const length = Number(request.headers.get('content-length') ?? '0');
	if (length > MAX_BODY_BYTES) error(413, 'Body too large');

	try {
		return await request.json();
	} catch {
		error(400, 'Expected JSON');
	}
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
		// noticed.
		console.warn(
			`[push] refused a device: ${hostOf(candidate.endpoint)} is not a known push service`
		);
		error(400, 'Not a known push service');
	}

	return { endpoint: candidate.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

export const POST: RequestHandler = async (event) => {
	const user = requireUserApi(event).id;
	const device = parseSubscription(await readBody(event.request));

	saveDevice(user, {
		...device,
		userAgent: event.request.headers.get('user-agent')?.slice(0, 512) ?? null,
		locale: event.locals.locale
	});

	return json({ subscribed: true });
};

export const DELETE: RequestHandler = async (event) => {
	const user = requireUserApi(event).id;
	const body = (await readBody(event.request)) as { endpoint?: unknown } | null;

	if (!isNonEmptyString(body?.endpoint)) error(400, 'Expected { endpoint }');

	return json({ removed: removeDevice(user, body.endpoint) });
};
