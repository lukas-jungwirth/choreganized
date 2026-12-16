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

		let current: PushSubscription | null = null;
		PushManager.prototype.getSubscription = async () => current;
		PushManager.prototype.subscribe = async (options) => {
			const endpoint = `https://push.test/${crypto.randomUUID()}`;
			current = {
				endpoint,
				options: { applicationServerKey: (options!.applicationServerKey as Uint8Array).buffer },
				toJSON: () => ({ endpoint, keys: { p256dh: 'test', auth: 'test' } }),
				unsubscribe: async () => {
					current = null;
					return true;
				}
			} as unknown as PushSubscription;
			return current;
		};
	}, answer);
}

/** Answers a dialog that was left `open`. */
export const answerPush = (page: Page, answer: NotificationPermission) =>
	page.evaluate((answer) => (window as Asked).answerPush!(answer), answer);

/** How often this document opened the permission dialog. */
export const pushAsked = (page: Page) => page.evaluate(() => (window as Asked).pushAsked ?? 0);
