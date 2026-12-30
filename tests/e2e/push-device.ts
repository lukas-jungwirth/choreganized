/**
 * A browser that can get notifications (→ SPEC §1.5b). Playwright's headless
 * Chromium blocks them from the start and has no push service behind it, so a
 * test hands the page a stand-in for both: the permission dialog, answered the
 * way the test wants, and the subscription that follows. The rest is the app's
 * own, down to the row in `push_subscriptions`. The e2e server has a public key
 * but no private one, so nothing is ever sent.
 */
import type { Page } from '@playwright/test';

type Asked = Window & {
	pushAsked?: number;
	answerPush?: (answer: NotificationPermission) => void;
};

export async function canGetPush(
	page: Page,
	/** What the person does with the dialog: `default` closes it, `open` waits for `answerPush`. */
	answer: NotificationPermission | 'open' = 'granted'
): Promise<void> {
	await page.addInitScript((answer) => {
		let permission: NotificationPermission = 'default';
		Object.defineProperty(Notification, 'permission', { get: () => permission });
		Notification.requestPermission = async () => {
			(window as Asked).pushAsked = ((window as Asked).pushAsked ?? 0) + 1;
			if (answer !== 'open') return (permission = answer);
			return new Promise((resolve) => {
				(window as Asked).answerPush = (late) => resolve((permission = late));
			});
		};

		// Kept from page load to page load, as a browser does: a subscription is
		// the device's, whoever signs in on it.
		type Kept = { endpoint: string; key: number[] };
		const KEPT = 'e2e-push-subscription';
		const subscription = ({ endpoint, key }: Kept) =>
			({
				endpoint,
				options: { applicationServerKey: new Uint8Array(key).buffer },
				toJSON: () => ({ endpoint, keys: { p256dh: 'test', auth: 'test' } }),
				unsubscribe: async () => {
					localStorage.removeItem(KEPT);
					return true;
				}
			}) as unknown as PushSubscription;
		if (localStorage.getItem(KEPT)) permission = 'granted';

		PushManager.prototype.getSubscription = async () => {
			const kept = localStorage.getItem(KEPT);
			return kept ? subscription(JSON.parse(kept)) : null;
		};
		PushManager.prototype.subscribe = async (options) => {
			const kept: Kept = {
				endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`,
				key: [...(options!.applicationServerKey as Uint8Array)]
			};
			localStorage.setItem(KEPT, JSON.stringify(kept));
			return subscription(kept);
		};
	}, answer);
}

/** Answers a dialog that was left `open`. */
export const answerPush = (page: Page, answer: NotificationPermission) =>
	page.evaluate((answer) => (window as Asked).answerPush!(answer), answer);

/** How often this document opened the permission dialog. */
export const pushAsked = (page: Page) => page.evaluate(() => (window as Asked).pushAsked ?? 0);

/** What the browser holds, whatever the server thinks of it. */
export const pushEndpoint = (page: Page): Promise<string | null> =>
	page.evaluate(() => {
		const kept = localStorage.getItem('e2e-push-subscription');
		return kept ? JSON.parse(kept).endpoint : null;
	});
