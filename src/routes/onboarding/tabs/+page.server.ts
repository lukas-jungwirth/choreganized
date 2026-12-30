import { fail, redirect } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { formAction, readIds } from '$lib/server/form';
import { requireMember } from '$lib/server/guards';
import { getHousehold, HouseholdError } from '$lib/server/services/household';
import { setTabs } from '$lib/server/services/tabs';
import { isTabKey, TAB_KEYS, visibleTabs } from '$lib/utils/tabs';
import type { Actions, PageServerLoad } from './$types';

/**
 * Step 2 of creating a household: which tabs it uses (→ SPEC §1.3a). The
 * household exists by now with everything on, so leaving here skips the
 * question. Only the owner may answer it; whoever joins gets what they chose.
 */
export const load: PageServerLoad = (event) => {
	const { householdId, member } = requireMember(event);
	if (member.role !== 'owner') redirect(303, '/home');

	return { tabs: visibleTabs(null, getHousehold(householdId)?.tabsOff ?? []) };
};

export const actions: Actions = {
	default: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		try {
			setTabs(
				householdId,
				member.id,
				readIds(form, 'tab', { max: TAB_KEYS.length }).filter(isTabKey)
			);
		} catch (cause) {
			// The switches keep the last one on; without JavaScript nothing does.
			if (cause instanceof HouseholdError && cause.code === 'last-tab') {
				return fail(409, {
					error: catalog(event.locals.locale).errors.household['last-tab']
				});
			}
			if (cause instanceof HouseholdError && cause.code === 'not-owner') redirect(303, '/home');
			throw cause;
		}

		redirect(303, '/onboarding/invite');
	})
};
