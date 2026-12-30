/**
 * The devices notifications go to: one `push_subscriptions` row per browser
 * (→ DATA-MODEL). A device belongs to a user, not to a household: the same
 * person keeps theirs when they move house. Sending is `../push.ts`.
 */
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Locale } from '$lib/i18n';
import { db } from '../db';
import { pushSubscriptions } from '../db/schema';

/** Devices one person may have registered; the oldest makes room. */
export const DEVICES_MAX = 20;

export type PushDevice = {
	endpoint: string;
	keys: { p256dh: string; auth: string };
	userAgent: string | null;
	/**
	 * The device's own language, so a nudge to a phone that never visited
	 * Settings still arrives in the language the phone is set to.
	 */
	locale: Locale;
};

/**
 * Upsert on `endpoint`, because that string *is* the device: re-subscribing
 * (new keys after a browser update) must update the row rather than collide
 * with its unique index, and a second person signing in on the same phone takes
 * the endpoint over — it can only ever deliver to whoever is signed in there.
 * The app posts it again on every start for that reason (→ `push-client.ts`
 * `claimDevice`).
 */
export function saveDevice(userId: string, device: PushDevice): void {
	const { endpoint, keys, userAgent, locale } = device;
	const values = { userId, p256dh: keys.p256dh, auth: keys.auth, userAgent, locale };

	db.transaction((tx) => {
		tx.insert(pushSubscriptions)
			.values({ endpoint, ...values })
			.onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values })
			.run();

		// One notification goes to every row, so an account can't pile them up.
		const surplus = tx
			.select({ id: pushSubscriptions.id })
			.from(pushSubscriptions)
			.where(and(eq(pushSubscriptions.userId, userId), ne(pushSubscriptions.endpoint, endpoint)))
			.orderBy(desc(pushSubscriptions.createdAt), desc(sql`rowid`))
			.all()
			.slice(DEVICES_MAX - 1)
			.map((row) => row.id);
		if (surplus.length > 0) {
			tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, surplus)).run();
		}
	});
}

/**
 * The device asked to stop. Only its own user's: one account can't unsubscribe
 * another's device by guessing an endpoint. A row left behind by a failed
 * delete prunes itself on the next send (410).
 */
export function removeDevice(userId: string, endpoint: string): boolean {
	const result = db
		.delete(pushSubscriptions)
		.where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)))
		.run();

	return result.changes > 0;
}
