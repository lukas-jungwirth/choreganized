import { redirect } from '@sveltejs/kit';
import { EMAIL_NOT_ALLOWED } from '$lib/server/allowed-emails';
import { legalLinks } from '$lib/server/legal';
import { mailEnabled, SIGN_IN_CODE_MINUTES } from '$lib/server/mail';
import { activeSendLimits } from '$lib/server/send-limit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	// Already signed in? `/` decides where they belong (home or onboarding).
	if (locals.user) redirect(303, '/');

	return {
		// Better Auth bounces failed OAuth round-trips back here with `?error=…`.
		signInFailed: url.searchParams.has('error'),
		// …with this one when the Google account isn't on the deploy's list.
		notAllowed: url.searchParams.get('error') === EMAIL_NOT_ALLOWED,
		// A deploy with no mail settings keeps the Google-only screen (plan 31).
		emailSignIn: mailEnabled(),
		codeMinutes: SIGN_IN_CODE_MINUTES,
		// How long "Send again" counts down — the server's own limit per address.
		codeCooldownSeconds: activeSendLimits().cooldownSeconds,
		// Privacy · Imprint under the footnote, each only if the deploy set it (→ SPEC §13).
		legal: legalLinks()
	};
};
