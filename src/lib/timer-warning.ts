/**
 * Whether this phone has been told when a cook timer may stay silent (→ SPEC
 * §4.6, DECISIONS #360, #363, `TimerWarningSheet`).
 */

/** On the device, not the account: each phone is used by somebody who may not have read it yet. */
const DISMISSED_KEY = 'choreganized.timer-warning-dismissed';

/** Storage can be switched off entirely. Then the warning simply comes back. */
export function timerWarningDismissed(): boolean {
	try {
		return localStorage.getItem(DISMISSED_KEY) === '1';
	} catch {
		return false;
	}
}

export function dismissTimerWarning(): void {
	try {
		localStorage.setItem(DISMISSED_KEY, '1');
	} catch {
		/* empty */
	}
}
