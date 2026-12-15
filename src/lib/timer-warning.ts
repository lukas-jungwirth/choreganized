/**
 * When a cook timer can be trusted to ring, and whether this phone has been
 * told (→ SPEC §4.6, DECISIONS #360). No web page can set the phone's own
 * alarm, so the app says where its own one stops.
 */

/** One line of the warning. The catalog holds the words, under the same names. */
export type TimerCase = 'open' | 'locked' | 'otherApp' | 'video' | 'swiped';

/**
 * Which situations ring and which may stay silent. With a track playing (→
 * `alarm-track.ts`) a locked phone rings like an open one; without it, anything
 * but an open app gets the notification and nothing else.
 */
export function timerCases(hasTrack: boolean): { rings: TimerCase[]; silent: TimerCase[] } {
	return hasTrack
		? { rings: ['open', 'locked', 'otherApp'], silent: ['video', 'swiped'] }
		: { rings: ['open'], silent: ['locked', 'otherApp', 'swiped'] };
}

/** On the device, not the account: how far a timer can be trusted depends on the phone. */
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
