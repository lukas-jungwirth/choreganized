import { browser } from '$app/environment';
import { env } from '$env/dynamic/public';
import { readPushState } from '$lib/push-client';
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

/**
 * Nothing to ask where notifications are already on, blocked or impossible,
 * which includes an iPhone until the app is on its home screen. Only the browser
 * knows, so this runs there, before the step is drawn (like the install step).
 */
export const load: PageLoad = async ({ data }) => {
	if (browser) {
		const state = await readPushState(env.PUBLIC_VAPID_PUBLIC_KEY ?? '').catch(
			() => 'unsupported' as const
		);
		if (state !== 'prompt') redirect(303, data.next);
	}
	return data;
};
