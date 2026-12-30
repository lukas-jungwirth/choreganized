/**
 * Signing out, the same from both screens that offer it (Settings, and the
 * start of onboarding). This device stops getting notifications with it
 * (→ `push-client.ts`, DECISIONS #374). Throws when the session is still there.
 */
import { signOut } from './auth-client';
import { withoutThisDevice } from './push-client';

export function endSession(): Promise<void> {
	return withoutThisDevice(async () => {
		const { error } = await signOut();
		if (error) throw new Error(error.message);
	});
}
