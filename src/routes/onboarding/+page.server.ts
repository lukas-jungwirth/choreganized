import { redirect } from '@sveltejs/kit';
import { formAction, readOneOf } from '$lib/server/form';
import { requireUser } from '$lib/server/guards';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.member) redirect(303, '/home');
};

export const actions: Actions = {
	/** The chooser is a form so it works before JavaScript loads. */
	default: formAction(async (event) => {
		requireUser(event);
		const choice = readOneOf(await event.request.formData(), 'choice', ['create', 'join']);
		redirect(303, choice === 'join' ? '/onboarding/join' : '/onboarding/create');
	})
};
