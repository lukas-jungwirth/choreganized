import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { isNotificationPref, notificationPrefs, notificationsFor } from './notifications';
import { TAB_KEYS } from './tabs';

const prefs = (tabs: Parameters<typeof notificationsFor>[0]) =>
	notificationsFor(tabs).map(({ pref }) => pref);

describe('which notifications a household is asked about (→ SPEC §1.5b, §14)', () => {
	it('lists all six with every tab on', () => {
		assert.deepEqual(prefs(TAB_KEYS), [
			'notifyTaskReminders',
			'notifyOverdueNudges',
			'notifyShoppingUpdates',
			'notifyShopClosures',
			'notifyExpenses',
			'notifyBirthdays'
		]);
	});

	it('leaves out the ones of a tab that is off', () => {
		assert.deepEqual(prefs(['shopping', 'cooking']), [
			'notifyShoppingUpdates',
			'notifyShopClosures',
			'notifyBirthdays'
		]);
	});

	it('always has birthdays, which belong to no tab', () => {
		assert.deepEqual(prefs(['cooking']), ['notifyBirthdays']);
	});
});

describe('a member’s answers', () => {
	it('knows its own columns and refuses any other', () => {
		assert.ok(isNotificationPref('notifyExpenses'));
		for (const other of ['role', 'displayName', '', null, undefined]) {
			assert.ok(!isNotificationPref(other), String(other));
		}
	});

	it('hands on the switches and nothing else of the row', () => {
		const answers = {
			notifyTaskReminders: true,
			notifyOverdueNudges: false,
			notifyShoppingUpdates: false,
			notifyShopClosures: true,
			notifyExpenses: true,
			notifyBirthdays: false
		};
		assert.deepEqual(notificationPrefs({ ...answers, id: 'm1' } as typeof answers), answers);
	});
});
