/**
 * Web push (VAPID) — the one module that talks to the push service.
 *
 * Two rules, both from docs/ARCHITECTURE.md "Notifications":
 *
 * - **Nothing here throws.** Event-driven sends are fire-and-forget (`void
 *   sendToMembers(…)` straight out of a service, never awaited in a request),
 *   so a push service having a bad afternoon must not fail an action — or, in
 *   Node 24, take the process down via an unhandled rejection. Every exported
 *   function catches and logs, and reports how many devices it reached.
 * - **A dead subscription prunes itself.** 404/410 from the push service means
 *   that endpoint will never work again (the browser unsubscribed, the app was
 *   uninstalled); the row goes. So does one whose address is no push service's
 *   (→ `push-services.ts`), unsent.
 *
 * Payload contract with `src/service-worker.ts`: `PushPayload`, JSON-encoded.
 * `title` carries the message — see docs/DECISIONS.md #55.
 */
import { and, eq, inArray, ne } from 'drizzle-orm';
import webpush from 'web-push';
import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { catalog, DEFAULT_LOCALE, isLocale, type Locale } from '$lib/i18n';
import type { NotificationPref } from '$lib/utils/notifications';
import { accountAllowed } from './allowed-emails';
import { db } from './db';
import { members, pushSubscriptions, user, type PushSubscription } from './db/schema';
import { hostOf, isPushEndpoint } from './push-services';

/**
 * What the service worker hands to `showNotification`.
 *
 * `title` is the whole message ("🛒 Elisabeth added 3 items to the list"): it's
 * the bold line, the one that survives truncation on a lock screen, and the
 * platform already prints the app name above it (→ DECISIONS #55).
 */
export type PushPayload = {
	title: string;
	/** Optional second line. Most notifications say everything in the title. */
	body?: string;
	/** Groups & replaces: a second `task-due-{id}` overwrites the first. */
	tag: string;
	/** Same-origin deep link `notificationclick` focuses or opens. */
	url: string;
	/** Buzz again when replacing a notification with the same `tag`. */
	renotify?: boolean;
	/** Android haptics; the service worker has a default. */
	vibrate?: number[];
	/**
	 * Keep it on screen until it is acted on, rather than letting the platform
	 * fade it after a few seconds. For the one notification somebody is actively
	 * waiting for — a timer going off (→ DECISIONS #134). Honoured on desktop;
	 * Android keeps notifications until they are swiped either way.
	 */
	requireInteraction?: boolean;
	/** When the thing happened, in ms since the epoch, if that isn't when this arrives. */
	timestamp?: number;
	/** Buttons on the notification, handled by the worker without opening the app. */
	actions?: { action: string; title: string }[];
	/** The cook timer this is about, for the Stop button (→ DECISIONS #252). */
	timerId?: string;
};

/**
 * A notification, written in the recipient's language.
 *
 * Every send takes one of these rather than a finished payload, because this is
 * the one place the app addresses somebody who isn't making the request: a
 * shopping nudge goes to the *other* housemate, and the morning sweep goes out
 * with nobody on the other end of a request at all. `deliver` resolves each
 * device's language and calls this once per language in play.
 */
export type PayloadFor = (m: ReturnType<typeof catalog>) => PushPayload;

export type SendOptions = {
	/**
	 * How long the push service may keep trying, in seconds. Everything this app
	 * sends is about *now* — "due today", "the pasta is done" — so the default is
	 * deliberately short: a phone that was off all weekend should not wake up to
	 * Friday's nudges. (web-push's own default is four weeks.)
	 */
	ttlSeconds?: number;
	/**
	 * How hard the push service should try to reach a sleeping phone. At the default,
	 * Android may hold a message until its next maintenance window, which can be
	 * minutes on a locked phone lying still. Only for what can't wait.
	 */
	urgency?: 'normal' | 'high';
};

export type MemberSendOptions = SendOptions & {
	/** Member id to skip — you are never told about your own action. */
	except?: string;
	/** Only members with this preference switched on. */
	pref?: NotificationPref;
};

export const DEFAULT_TTL_SECONDS = 12 * 60 * 60;

/** A hung socket in a cron sweep is worse than a dropped notification. */
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * VAPID identifies *us* to the push service. Configured once at import; if the
 * keys are missing or malformed the app runs perfectly well without push rather
 * than refusing to boot — a missing key is a deployment detail, not a bug in
 * the shopping list.
 */
const vapidConfigured = configureVapid();

function configureVapid(): boolean {
	// `vite build` evaluates server modules to prerender; there is no env there
	// and nothing to send to.
	if (building) return false;

	const publicKey = publicEnv.PUBLIC_VAPID_PUBLIC_KEY;
	const privateKey = env.VAPID_PRIVATE_KEY;
	const subject = env.VAPID_SUBJECT || 'mailto:hello@haushaltsheld.app';

	if (!publicKey || !privateKey) {
		console.warn(
			'[push] PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set — notifications are off. Generate a pair with `npx web-push generate-vapid-keys`.'
		);
		return false;
	}

	try {
		webpush.setVapidDetails(subject, publicKey, privateKey);
		return true;
	} catch (error) {
		console.error('[push] invalid VAPID configuration — notifications are off:', error);
		return false;
	}
}

/** Whether the server can send at all; the UI uses it to explain itself. */
export function pushConfigured(): boolean {
	return vapidConfigured;
}

/**
 * Whether this user has any device a push could reach — a Remind [10a] only
 * says "Reminded" to someone who will actually hear it.
 */
export function hasDevice(userId: string): boolean {
	const owner = db
		.select({ email: user.email, emailVerified: user.emailVerified })
		.from(pushSubscriptions)
		.innerJoin(user, eq(user.id, pushSubscriptions.userId))
		.where(eq(pushSubscriptions.userId, userId))
		.limit(1)
		.get();
	return owner !== undefined && accountAllowed(owner);
}

/* ── Sending ──────────────────────────────────────────────────────────────── */

/**
 * Every device this user has registered. The test notification and (plan 08)
 * cook timers, which belong to the person cooking rather than to the household.
 *
 * @returns how many devices actually took it — 0 is a normal answer.
 */
export async function sendToUser(
	userId: string,
	payload: PayloadFor,
	options: SendOptions = {}
): Promise<number> {
	try {
		return await deliver([userId], payload, options);
	} catch (error) {
		// `deliver` catches everything it knows about; this is the belt that keeps
		// the "nothing here throws" contract true for both entry points, so a
		// `void sendToUser(…)` can never become an unhandled rejection.
		console.error('[push] send to user failed:', error);
		return 0;
	}
}

export type Outbox = { userId: string; payload: PayloadFor }[];

/**
 * What a sweep has collected, everybody at once. `sendToUser` never throws, so
 * one dead push service can't cost the others their notification.
 */
export async function sendAll(outbox: Outbox, options?: SendOptions): Promise<number> {
	const delivered = await Promise.all(
		outbox.map(({ userId, payload }) => sendToUser(userId, payload, options))
	);
	return delivered.reduce((total, devices) => total + devices, 0);
}

/**
 * Everyone in the household, minus `except`, minus anyone who switched `pref`
 * off: something happened that all of them should hear now. The sweeps pick
 * their readers one by one and use `sendAll`.
 */
export async function sendToMembers(
	householdId: string,
	payload: PayloadFor,
	options: MemberSendOptions = {}
): Promise<number> {
	try {
		const filters = [eq(members.householdId, householdId)];
		if (options.except) filters.push(ne(members.id, options.except));
		if (options.pref) filters.push(eq(members[options.pref], true));

		const userIds = db
			.select({ userId: members.userId })
			.from(members)
			.where(and(...filters))
			.all()
			.map((row) => row.userId);

		return await deliver(userIds, payload, options);
	} catch (error) {
		console.error('[push] could not resolve recipients:', error);
		return 0;
	}
}

async function deliver(
	userIds: string[],
	payload: PayloadFor,
	options: SendOptions
): Promise<number> {
	if (!vapidConfigured || userIds.length === 0) return 0;

	let devices: { subscription: PushSubscription; locale: Locale }[];
	try {
		// The member's explicit choice if they made one, else the language the
		// device was reading in when it subscribed (→ `db/schema.ts`). The join is
		// a LEFT one because a subscription outlives its membership by a moment
		// when somebody leaves the household. Somebody taken off the deploy's list is
		// signed out, and hears no more of it either (→ `allowed-emails.ts`).
		devices = db
			.select({
				subscription: pushSubscriptions,
				chosen: members.locale,
				email: user.email,
				emailVerified: user.emailVerified
			})
			.from(pushSubscriptions)
			.innerJoin(user, eq(user.id, pushSubscriptions.userId))
			.leftJoin(members, eq(members.userId, pushSubscriptions.userId))
			.where(inArray(pushSubscriptions.userId, userIds))
			.all()
			.filter(accountAllowed)
			.map(({ subscription, chosen }) => ({
				subscription,
				locale: isLocale(chosen)
					? chosen
					: isLocale(subscription.locale)
						? subscription.locale
						: DEFAULT_LOCALE
			}));
	} catch (error) {
		console.error('[push] could not read subscriptions:', error);
		return 0;
	}

	if (devices.length === 0) return 0;

	// One JSON encode per *language*, not per device: a two-person household
	// reading in two languages costs two encodes, and everyone else still costs
	// one.
	const bodies = new Map<Locale, string>();
	const encoded = (locale: Locale) => {
		let body = bodies.get(locale);
		if (body === undefined) {
			body = JSON.stringify(payload(catalog(locale)));
			bodies.set(locale, body);
		}
		return body;
	};

	const results = await Promise.all(
		devices.map(({ subscription, locale }) => deliverOne(subscription, encoded(locale), options))
	);

	return results.filter(Boolean).length;
}

async function deliverOne(
	subscription: PushSubscription,
	body: string,
	options: SendOptions
): Promise<boolean> {
	// Registered before the list of push services existed, or before a host left it.
	if (!isPushEndpoint(subscription.endpoint)) {
		console.warn(`[push] dropping a device: ${hostOf(subscription.endpoint)} is no push service`);
		prune(subscription);
		return false;
	}

	try {
		await webpush.sendNotification(
			{
				endpoint: subscription.endpoint,
				keys: { p256dh: subscription.p256dh, auth: subscription.auth }
			},
			body,
			{
				TTL: options.ttlSeconds ?? DEFAULT_TTL_SECONDS,
				urgency: options.urgency ?? 'normal',
				timeout: REQUEST_TIMEOUT_MS
			}
		);
		return true;
	} catch (error) {
		const status = statusOf(error);

		// 404/410: the endpoint is gone for good — the browser unsubscribed, the
		// PWA was uninstalled, the profile was wiped. Anything else (a 5xx, a
		// timeout) might work next time, so the row stays.
		if (status === 404 || status === 410) {
			prune(subscription);
		} else {
			console.error(
				`[push] send failed (${status ?? 'no status'}):`,
				error instanceof Error ? error.message : error
			);
		}

		return false;
	}
}

/** web-push throws `WebPushError`; duck-typed so a wrapped error still prunes. */
function statusOf(error: unknown): number | undefined {
	if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined;
	const { statusCode } = error as { statusCode: unknown };
	return typeof statusCode === 'number' ? statusCode : undefined;
}

function prune(subscription: PushSubscription): void {
	try {
		db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id)).run();
		console.log(`[push] pruned a subscription of user ${subscription.userId}`);
	} catch (error) {
		console.error('[push] could not prune a subscription:', error);
	}
}

/* ── Events ───────────────────────────────────────────────────────────────── */

export type ShoppingAddNotice = {
	householdId: string;
	/** Who added — skipped as a recipient, and the key the coalescing counts by. */
	actorMemberId: string;
	/** How many items this one action put on the list. */
	itemCount: number;
	/**
	 * How many rows it topped up instead of adding (→ `planAdds`). Only decides
	 * the copy when nothing was added at all — a mixed batch is announced by what
	 * is new, which is the part a housemate has to look for.
	 */
	toppedUpCount?: number;
};

/** "Max one per member per ~15 min" (→ SPEC §3.5). */
const SHOPPING_COALESCE_MS = 15 * 60 * 1000;

/**
 * When each member last set off a shopping notification, keyed
 * `{householdId}:{memberId}`.
 *
 * In memory, not in a column, and losing it on restart is fine: the worst case
 * is one extra notification after a deploy. Unpacking a week's shop one item at
 * a time is exactly the storm SPEC §3.5 forbids, and this is what stops it.
 */
const lastShoppingNotice = new Map<string, number>();

/**
 * "🛒 {member} added {n} items to the list" (→ SPEC §3.5), to every *other*
 * member with `notifyShoppingUpdates` on.
 *
 * Fire-and-forget: called from `services/shopping.ts` for every path that adds
 * — the quick field, the sheet, and the ingredient picker [3e] — and it returns
 * before anything leaves the machine.
 *
 * A pour-in that only *topped up* rows already on the list says so instead
 * (→ `toppedUp`): nothing new appeared, and a housemate standing in the shop
 * would look for a line that isn't there.
 */
export function notifyShoppingAdd(notice: ShoppingAddNotice): void {
	// Written the positive way round: `count < 1` lets NaN through, and the copy
	// would go out reading "added NaN items to the list".
	const toppedUp = notice.itemCount < 1 && (notice.toppedUpCount ?? 0) >= 1;
	const count = toppedUp ? (notice.toppedUpCount ?? 0) : notice.itemCount;
	if (!vapidConfigured || !(count >= 1)) return;

	try {
		const key = `${notice.householdId}:${notice.actorMemberId}`;
		const now = Date.now();
		const last = lastShoppingNotice.get(key);
		if (last !== undefined && now - last < SHOPPING_COALESCE_MS) return;

		// The copy names the member, so a member who has since left the household
		// (or a forged id) has nothing to announce.
		const actor = db
			.select({ displayName: members.displayName })
			.from(members)
			.where(and(eq(members.id, notice.actorMemberId), eq(members.householdId, notice.householdId)))
			.get();

		if (!actor) return;

		lastShoppingNotice.set(key, now);
		forgetStaleNotices(now);

		void sendToMembers(
			notice.householdId,
			(m) => ({
				title: toppedUp
					? m.push.shoppingToppedUp(actor.displayName, count)
					: m.push.shoppingAdd(actor.displayName, count),
				// One per member: a second add replaces the first on the lock screen
				// instead of stacking.
				tag: `shopping-add-${notice.actorMemberId}`,
				url: '/shopping'
			}),
			{ except: notice.actorMemberId, pref: 'notifyShoppingUpdates' }
		);
	} catch (error) {
		console.error('[push] shopping notification failed:', error);
	}
}

/** Entries outside the window can never suppress anything again. */
function forgetStaleNotices(now: number): void {
	for (const [key, at] of lastShoppingNotice) {
		if (now - at >= SHOPPING_COALESCE_MS) lastShoppingNotice.delete(key);
	}
}

/**
 * "Does this actually work?", answered on the device that asks (→ SPEC §6,
 * Settings → Notifications). The only notification in the app a member sends
 * to themselves.
 */
export async function sendTestNotification(userId: string): Promise<number> {
	return sendToUser(
		userId,
		(m) => ({
			title: m.push.testTitle,
			body: m.push.testBody,
			tag: 'push-test',
			url: '/settings',
			renotify: true
		}),
		// A test you asked for a minute ago is worthless an hour later.
		{ ttlSeconds: 60 }
	);
}
