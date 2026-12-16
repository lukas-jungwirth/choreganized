import { browser } from '$app/environment';
import { isStandalone } from '$lib/install.svelte';
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

/**
 * Inside the installed app there is nothing to ask. Only the browser knows, so
 * this runs there, before the step is drawn: the way on from the invite or from
 * joining then simply leads Home.
 */
export const load: PageLoad = () => {
	if (browser && isStandalone()) redirect(303, '/home');
};
