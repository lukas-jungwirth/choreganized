import { fail, redirect } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { MAX_MEMBERS } from '$lib/member-colors';
import { formAction, readId } from '$lib/server/form';
import { requireUser } from '$lib/server/guards';
import { readProfile } from '$lib/server/household-actions';
import { lookUpInvite } from '$lib/server/invite-limit';
import { HouseholdError, joinHousehold } from '$lib/server/services/household';
import { INVITE_CODE_COOKIE, normalizeInviteCode } from '$lib/utils/invite-code';
import type { Actions, PageServerLoad } from './$types';

/**
 * One route, two steps: enter the code, then set up your profile. The resolved
 * code lives in the URL so a refresh (or a back-navigation) keeps its place.
 */
export const load: PageServerLoad = (event) => {
	const { locals, url, cookies } = event;
	if (locals.member) redirect(303, '/home');

	const requested = url.searchParams.get('code') ?? cookies.get(INVITE_CODE_COOKIE) ?? '';
	if (!requested) return { preview: null, code: '', error: null };

	const invite = lookUpInvite(event, requested);
	const m = catalog(locals.locale).onboarding.join;
	const code = normalizeInviteCode(requested);
	if (invite === 'limited') return { preview: null, code, error: m.tooManyTries };
	return { preview: invite, code, error: invite ? null : m.badCode };
};

export const actions: Actions = {
	/** Step 1 → step 2: resolve the code, then show the household it belongs to. */
	verify: formAction(async (event) => {
		requireUser(event);
		const form = await event.request.formData();
		const code = normalizeInviteCode(readId(form, 'code'));
		const invite = lookUpInvite(event, code);
		const m = catalog(event.locals.locale).onboarding.join;

		if (invite === 'limited') return fail(429, { error: m.tooManyTries, code });
		if (!invite) return fail(400, { error: m.badCode, code });
		redirect(303, `/onboarding/join?code=${invite.code}`);
	}),

	/** Step 2: create the membership. */
	join: formAction(async (event) => {
		const user = requireUser(event);
		const form = await event.request.formData();

		const code = normalizeInviteCode(readId(form, 'code'));
		const m = catalog(event.locals.locale);

		const { displayName, color, errors } = readProfile(form, m);
		const wrong = errors.displayName ?? errors.color;
		if (wrong) return fail(400, { error: wrong, code });

		const invite = lookUpInvite(event, code);
		if (invite === 'limited') return fail(429, { error: m.onboarding.join.tooManyTries, code });

		try {
			joinHousehold(user.id, code, { displayName, color });
		} catch (error) {
			if (error instanceof HouseholdError) {
				if (error.code === 'already-member') redirect(303, '/home');
				return fail(400, {
					error:
						error.code === 'color-taken'
							? m.errors.colourTakenJoin
							: error.code === 'household-full'
								? m.onboarding.join.full(MAX_MEMBERS)
								: m.onboarding.join.badCode,
					code
				});
			}
			throw error;
		}

		event.cookies.delete(INVITE_CODE_COOKIE, { path: '/' });
		redirect(303, '/onboarding/notifications');
	})
};
