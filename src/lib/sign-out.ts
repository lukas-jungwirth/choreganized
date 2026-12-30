/**
 * Signing out, the same from both screens that offer it (Settings, and the
 * start of onboarding). This device stops getting notifications with it
 * (→ `push-client.ts`, DECISIONS #382), and nothing of the household stays on it.
 *
 * Throws when the session is still there: `/login` would bounce whoever is
 * signed in straight back, so the screen says what happened instead.
 */
import { goto } from '$app/navigation';
import { signOut } from './auth-client';
import { cookTimers } from './cook-timer.svelte';
import { forgetCopies } from './offline-copies';
import { withoutThisDevice } from './push-client';

export async function endSession(): Promise<void> {
	await withoutThisDevice(async () => {
		const { error } = await signOut();
		if (error) throw new Error(error.message);
	});

	// The timers are a module singleton, so `invalidateAll` doesn't reach them:
	// left running, they would tick and beep on the login screen.
	cookTimers.reset();
	await forgetCopies();
	await goto('/login', { invalidateAll: true });
}
