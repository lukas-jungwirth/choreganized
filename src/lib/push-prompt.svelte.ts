/**
 * Whether Home may still offer notifications on this device (→ SPEC §1.5b,
 * DECISIONS #369). Asked in onboarding, offered again by a card on Home, and
 * switched for good in Settings: three places that must agree on one answer.
 */
import { dismiss, isDismissed } from './remembered';

class PushPrompt {
	/** "Later" in the step: Home doesn't repeat the question in the same visit. */
	postponed = $state(false);

	/** They said no on this device. Settings → This device is the way back. */
	dismiss(): void {
		dismiss('push');
	}

	/** Browser only: call it from an effect. */
	dismissed(): boolean {
		return isDismissed('push');
	}
}

export const pushPrompt = new PushPrompt();
