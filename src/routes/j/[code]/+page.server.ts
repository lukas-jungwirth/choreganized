import { redirect } from '@sveltejs/kit';
import { lookUpInvite } from '$lib/server/invite-limit';
import { legalLinks } from '$lib/server/legal';
import { INVITE_CODE_COOKIE } from '$lib/utils/invite-code';
import { inviteFrom } from '$lib/utils/legal';
import type { Actions, PageServerLoad } from './$types';

/** An invite link is only useful until it's used; an hour covers the sign-in. */
const COOKIE_MAX_AGE = 60 * 60;

/**
 * Public invite landing [5e]. Anyone with the link can see who invited them and
 * to which household — that's the whole point of the link — but joining still
 * needs a Google sign-in.
 */
export const load: PageServerLoad = (event) => {
	const { params, locals } = event;

	// Already in a household: the invite is moot (one household per user, v1).
	if (locals.member) redirect(303, '/home');

	const invite = lookUpInvite(event, params.code);
	const limited = invite === 'limited';
	const preview = limited ? null : invite;

	// Signed in and free to join — skip the landing, go straight to the form.
	if (preview && locals.user) redirect(303, `/onboarding/join?code=${preview.code}`);

	// The same Privacy · Imprint pair as sign-in (→ SPEC §13): back from them
	// returns to this invite, so it needs the code.
	return {
		preview,
		limited,
		legal: legalLinks(),
		legalFrom: preview ? inviteFrom(preview.code) : null
	};
};

export const actions: Actions = {
	/** Park the code so it survives the Google round-trip, then sign in. */
	default: async (event) => {
		const { params, cookies } = event;
		const preview = lookUpInvite(event, params.code);
		// Too many tries: the page they land back on says so.
		if (preview === 'limited') redirect(303, `/j/${encodeURIComponent(params.code)}`);
		if (preview) {
			cookies.set(INVITE_CODE_COOKIE, preview.code, {
				path: '/',
				httpOnly: true,
				sameSite: 'lax',
				maxAge: COOKIE_MAX_AGE
			});
		}
		redirect(303, '/login');
	}
};
