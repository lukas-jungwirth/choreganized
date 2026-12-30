/**
 * What was waved away for good on this device, "Not now" and "Don't show
 * again", kept in this browser and nowhere else. On the device, not the account:
 * each phone is used by somebody who may not have read it yet.
 */

/**
 * The names they are stored under. Never change one: every card that was ever
 * dismissed would come back.
 */
const KEYS = {
	/** Home's offer to install the app. */
	install: 'choreganized.install-prompt-dismissed',
	/** Home's offer to turn on notifications (→ SPEC §1.5b, DECISIONS #369). */
	push: 'choreganized.push-prompt-dismissed',
	/** "This timer may stay silent" (→ SPEC §4.6, DECISIONS #360, #363). */
	timerWarning: 'choreganized.timer-warning-dismissed',
	/** The app's card on a guest's page. */
	guestApp: 'choreganized.guest-app-card-dismissed'
} as const;

export type Dismissible = keyof typeof KEYS;

/** Browser only: call it from an effect or a tap. */
export function isDismissed(what: Dismissible): boolean {
	try {
		return localStorage.getItem(KEYS[what]) === '1';
	} catch {
		return false;
	}
}

/**
 * Storage can be off entirely (private browsing, a locked-down profile). Losing
 * the memory only means it is offered again next visit.
 */
export function dismiss(what: Dismissible): void {
	try {
		localStorage.setItem(KEYS[what], '1');
	} catch {
		/* empty */
	}
}
