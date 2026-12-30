import { redirect } from '@sveltejs/kit';
import { formAction, readIds } from '$lib/server/form';
import { requireMember } from '$lib/server/guards';
import { getHousehold, setNotificationPrefs } from '$lib/server/services/household';
import {
	isNotificationPref,
	NOTIFICATIONS,
	notificationPrefs,
	notificationsFor,
	type NotificationPrefs
} from '$lib/utils/notifications';
import { visibleTabs } from '$lib/utils/tabs';
import type { Actions, PageServerLoad } from './$types';

/**
 * What to be told about, and the permission for it (→ SPEC §1.5b). Comes before
 * installing the app for whoever creates a household and whoever joins one, and
 * from the card on Home (`?from=home`), which it leads back to.
 */
const nextAfter = (url: URL) =>
	url.searchParams.get('from') === 'home' ? '/home' : '/onboarding/install';

export const load: PageServerLoad = (event) => {
	const { householdId, member } = requireMember(event);

	return {
		next: nextAfter(event.url),
		tabs: visibleTabs(null, getHousehold(householdId)?.tabsOff ?? []),
		prefs: notificationPrefs(member)
	};
};

export const actions: Actions = {
	default: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		// A switch that is off posts nothing, so the form also says which ones it
		// showed: the others, of a tab that is off, keep the answer they have.
		const answers: Partial<NotificationPrefs> = {};
		for (const pref of readIds(form, 'shown', { max: NOTIFICATIONS.length }).filter(
			isNotificationPref
		)) {
			answers[pref] = form.has(pref);
		}
		setNotificationPrefs(householdId, member.id, answers);

		redirect(303, nextAfter(event.url));
	})
};
