/**
 * The browser half of cook timers — three fetches, no state (that's
 * `cook-timer.svelte.ts`). Same split as `push-client.ts` ⟷ `EnablePush.svelte`.
 *
 * `TimerSnapshot` is the other half of `CookTimerView` in
 * `lib/server/services/cook-timers.ts`, the way the service worker's payload
 * type is the other half of `PushPayload`. Note what it does *not* carry: an
 * absolute end time. The server answers with how long is left, and the page
 * turns that into an instant on its own clock — a phone whose clock is a minute
 * off the server's would otherwise render a minute that isn't there.
 */
import { timerNotificationTag } from './utils/timer-parse';

export type TimerSnapshot = {
	id: string;
	label: string;
	recipeId: string | null;
	/** 0-based; the URL and the copy say `+ 1`. */
	stepIndex: number | null;
	totalSeconds: number;
	/** Negative once it is past zero. */
	remainingMs: number;
	/** Its alert has gone out, so this page must not ring it again. */
	rung: boolean;
};

export type StartTimerRequest = {
	seconds: number;
	label: string;
	/** Nullable: a timer whose recipe was deleted still resumes. */
	recipeId: string | null;
	stepIndex: number | null;
	/** The row this machine hands in, if it holds one (→ DECISIONS #15). */
	replaces: string | null;
};

const ENDPOINT = '/api/timers';

/** Thrown with the server's own sentence, which the screen shows as it is. */
export class TimerRequestError extends Error {}

export async function requestTimer(input: StartTimerRequest): Promise<TimerSnapshot> {
	const response = await fetch(ENDPOINT, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(input)
	});

	if (!response.ok) {
		const sentence = await messageFrom(response);
		// Without one it is a plain error, and the screen has its own words for that.
		throw sentence ? new TimerRequestError(sentence) : new Error(`timer: ${response.status}`);
	}

	return (await response.json()) as TimerSnapshot;
}

/**
 * Stop the server's alarm. Cancel, Pause and "+1:00" all start here — the last
 * two by creating a fresh timer straight afterwards (→ DECISIONS #15).
 */
export async function releaseTimer(id: string): Promise<void> {
	// Noted first and crossed off once the server has heard. Stopping a timer has
	// to work with no connection too, also when the app is closed right after: the
	// row is still listed then, and `stoppedOffline` is what keeps it from coming
	// back until `releaseStopped` gets through (→ DECISIONS #368).
	writeStopped([...new Set([...stoppedOffline(), id])]);
	try {
		const response = await fetch(`${ENDPOINT}/${encodeURIComponent(id)}`, { method: 'DELETE' });
		// Mid-deploy it is the proxy that answers, and nobody has stopped anything.
		if (response.status >= 500) return;
		writeStopped(stoppedOffline().filter((stopped) => stopped !== id));
	} catch {
		// Still noted.
	}
}

const STOPPED_KEY = 'haushaltsheld.timers-stopped';

/** Rows stopped here that the server doesn't know of yet. */
export function stoppedOffline(): string[] {
	try {
		const ids: unknown = JSON.parse(localStorage.getItem(STOPPED_KEY) ?? '[]');
		return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

function writeStopped(ids: string[]): void {
	try {
		if (ids.length) localStorage.setItem(STOPPED_KEY, JSON.stringify(ids));
		else localStorage.removeItem(STOPPED_KEY);
	} catch {
		// Storage is switched off: the timer comes back once, to be stopped again.
	}
}

/** Tell the server now. Each stays noted until it has heard. */
export async function releaseStopped(): Promise<void> {
	await Promise.all(stoppedOffline().map(releaseTimer));
}

/** Signed out: they were somebody's timers. */
export function forgetStopped(): void {
	writeStopped([]);
}

/**
 * "I'm awake, I'll ring this one myself." Claims the timer's single alert so no
 * push is sent to the phone already showing the countdown.
 *
 * A network failure answers `true`: if we can't reach the server, no push is
 * getting out either, and this page is the only alert there is.
 */
export async function claimTimerAlert(id: string): Promise<boolean> {
	try {
		const response = await fetch(`${ENDPOINT}/${encodeURIComponent(id)}/rang`, { method: 'POST' });
		if (!response.ok) return true;

		return ((await response.json()) as { owned?: boolean }).owned ?? true;
	} catch {
		return true;
	}
}

/**
 * Take a stopped timer's notification off the shade. It asks to stay until it is
 * dealt with (→ DECISIONS #134), and stopping the timer is dealing with it.
 * Best-effort, like everything a notification does: no worker, nothing to close.
 */
export async function closeTimerNotification(id: string): Promise<void> {
	try {
		const worker = await navigator.serviceWorker?.getRegistration();
		const open = await worker?.getNotifications({ tag: timerNotificationTag(id) });
		for (const notification of open ?? []) notification.close();
	} catch {
		// Blocked, or not supported here. The notification stays; nothing else does.
	}
}

/** SvelteKit's `error()` bodies are `{ message }`; null for anything else. */
async function messageFrom(response: Response): Promise<string | null> {
	try {
		const body = (await response.json()) as { message?: unknown };
		if (typeof body.message === 'string' && body.message) return body.message;
	} catch {
		// Not JSON — a proxy's error page, or nothing at all.
	}

	return null;
}
