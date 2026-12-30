import { fail, redirect } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { readId } from '$lib/server/form';
import { requireUser } from '$lib/server/guards';
import { orSentence, readHouseholdName, readProfile } from '$lib/server/household-actions';
import { createHousehold, HouseholdError } from '$lib/server/services/household';
import { bringBackAiKeys } from '$lib/server/services/test-tools';
import { hasTestTools } from '$lib/server/stage';
import { INVITE_CODE_COOKIE } from '$lib/utils/invite-code';
import type { Actions, PageServerLoad } from './$types';

/** The browser's IANA zone, or the default when it's missing/nonsense: nobody typed it. */
function readTimezone(form: FormData): string {
	try {
		const zone = readId(form, 'timezone');
		new Intl.DateTimeFormat('en', { timeZone: zone });
		return zone;
	} catch {
		return 'Europe/Vienna';
	}
}

export const load: PageServerLoad = ({ locals }) => {
	if (locals.member) redirect(303, '/home');
};

export const actions: Actions = {
	default: async (event) => {
		const user = requireUser(event);
		const form = await event.request.formData();

		const m = catalog(event.locals.locale);
		const { displayName, color, errors: profile } = readProfile(form, m);
		const name = orSentence(m, () => readHouseholdName(form, 'householdName'));
		const errors = { householdName: name.error, ...profile };
		if (Object.values(errors).some(Boolean)) {
			return fail(400, { errors, values: { householdName: name.value, displayName, color } });
		}

		try {
			const stores = m.shopping.stores.defaults;

			const member = createHousehold(user.id, {
				householdName: name.value,
				displayName,
				color,
				timezone: readTimezone(form),
				// The first three rows of the household's own content, written in the
				// language the person creating it is reading — theirs to rename [7g].
				storeNames: [stores.grocery, stores.drugstore, stores.hardware]
			});
			// After "Start over" in Settings, the AI keys come along (→ SPEC §12).
			if (hasTestTools()) bringBackAiKeys(member.householdId, user.id);
		} catch (error) {
			// Double submit: the household from the first one already exists.
			if (error instanceof HouseholdError && error.code === 'already-member') {
				redirect(303, '/onboarding/tabs');
			}
			throw error;
		}

		// They started from an invite link but made their own home instead.
		event.cookies.delete(INVITE_CODE_COOKIE, { path: '/' });
		redirect(303, '/onboarding/tabs');
	}
};
