/**
 * The notifications somebody can switch on and off, in the order they are
 * listed (→ SPEC §6, §1.5b). Settings and the onboarding step both draw this
 * list, so a notification added here turns up in both.
 *
 * Each `pref` is a column on `members` (what `push.ts` filters a send on), so
 * the answer belongs to the person and follows them between devices. `copy` is
 * its name in the catalog: `m.settings.prefs[copy]`, and `…Detail` under it.
 */
import type { TabKey } from './tabs';

type Entry = {
	pref: string;
	copy: string;
	/** The tab it is about; a household without that tab isn't asked (→ SPEC §14). */
	tab: TabKey | null;
};

export const NOTIFICATIONS = [
	{ pref: 'notifyTaskReminders', copy: 'taskReminders', tab: 'tasks' },
	{ pref: 'notifyOverdueNudges', copy: 'overdueNudges', tab: 'tasks' },
	{ pref: 'notifyShoppingUpdates', copy: 'shoppingUpdates', tab: 'shopping' },
	{ pref: 'notifyShopClosures', copy: 'shopClosures', tab: 'shopping' },
	{ pref: 'notifyExpenses', copy: 'expenses', tab: 'expenses' },
	{ pref: 'notifyBirthdays', copy: 'birthdays', tab: null }
] as const satisfies readonly Entry[];

export type NotificationPref = (typeof NOTIFICATIONS)[number]['pref'];
export type NotificationPrefs = Record<NotificationPref, boolean>;

export function isNotificationPref(value: unknown): value is NotificationPref {
	return NOTIFICATIONS.some(({ pref }) => pref === value);
}

/** The ones a household with these tabs can get. */
export function notificationsFor(tabs: readonly TabKey[]) {
	return NOTIFICATIONS.filter(({ tab }) => tab === null || tabs.includes(tab));
}

/** A member's answers, and nothing else of the row. */
export function notificationPrefs(member: NotificationPrefs): NotificationPrefs {
	return Object.fromEntries(
		NOTIFICATIONS.map(({ pref }) => [pref, member[pref]])
	) as NotificationPrefs;
}
