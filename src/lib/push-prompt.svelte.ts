/**
 * Whether Home may still offer notifications on this device (→ SPEC §1.5b,
 * DECISIONS #369). Asked in onboarding, offered again by a card on Home, and
 * switched for good in Settings: three places that must agree on one answer.
 */

/** Asked once per device and remembered, so Home stops offering it. */
const DISMISSED_KEY = 'choreganized.push-prompt-dismissed';

class PushPrompt {
	/** "Later" in the step: Home doesn't repeat the question in the same visit. */
	postponed = $state(false);

	/** They said no on this device. Settings → This device is the way back. */
	dismiss(): void {
		try {
			localStorage.setItem(DISMISSED_KEY, '1');
		} catch {
			// Storage can be switched off entirely (Safari private browsing, a locked
			// down profile). Losing the memory only means asking again next visit.
		}
	}

	/** Browser only: call it from an effect. */
	dismissed(): boolean {
		try {
			return localStorage.getItem(DISMISSED_KEY) === '1';
		} catch {
			return false;
		}
	}
}

export const pushPrompt = new PushPrompt();
