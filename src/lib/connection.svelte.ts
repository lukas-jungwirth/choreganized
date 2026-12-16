/**
 * Whether the app can reach the household's server, and how old what is on
 * screen is when it can't (→ SPEC §8, DECISIONS #368).
 *
 * Offline the app is read only. Screens open from the copies the service worker
 * keeps (→ `service-worker.ts`), everything that would change something is
 * refused with a word of why (`refuseChanges`), and `OfflineBar` says how old
 * the screen is.
 *
 * `navigator.onLine` is only trusted when it says no. A phone on a Wi-Fi with no
 * internet behind it says yes, so "back" always means the server answered.
 *
 * A module singleton, like the timers, and for the same reason never written
 * during SSR: `start` is called from an effect.
 */
import { goto, invalidateAll } from '$app/navigation';
import { browser } from '$app/environment';
import { hasCopy, tellServerIsSlow } from './offline-copies';
import { releaseStopped } from './timer-client';
import { SAVED_AT_ATTRIBUTE } from './utils/offline';
import { untrack } from 'svelte';

/** How often to ask again while offline and looked at. */
const RETRY_MS = 10_000;
/** And the first time: a phone just unlocked may only need a moment to get a signal. */
const AGAIN_MS = 1500;
/** How long the server gets to answer before it counts as gone. */
const ANSWER_MS = 4000;
/** The same for a tap that is waiting on it. */
const TAP_ANSWER_MS = 800;
/** How long a tap waits before the copy steps in, as a page load does (→ `service-worker.ts`). */
const PATIENCE_MS = 3000;
const NOTICE_MS = 3000;

/** What was refused: a change, or a screen there is no copy of. */
export type OfflineNotice = 'change' | 'screen';

/** When the copy this document was opened from was made; null for a page from the server. */
function copyMadeAt(): number | null {
	if (!browser) return null;
	const stamp = Number(document.documentElement.getAttribute(SAVED_AT_ATTRIBUTE));
	return stamp > 0 ? stamp : null;
}

/** Whether the server answers. Checked by what it says: a hotel's sign-in page answers too. */
async function serverAnswers(within: number): Promise<boolean> {
	try {
		const response = await fetch('/api/health', {
			cache: 'no-store',
			signal: AbortSignal.timeout(within)
		});
		return response.ok && ((await response.json()) as { ok?: unknown }).ok === true;
	} catch {
		return false;
	}
}

class Connection {
	offline = $state(false);
	/** When what is on screen came from the server, in epoch ms. */
	asOf = $state<number | null>(null);
	/** What is on screen is a copy, its timers and all (→ `(app)/+layout.svelte`). */
	fromCopy = $state(copyMadeAt() !== null);
	notice = $state<OfflineNotice | null>(null);

	#noticeTimer: ReturnType<typeof setTimeout> | undefined;
	#checking: Promise<boolean> | null = null;
	/** How many loads are under way from a server that has just answered. */
	#reached = 0;

	/** Whether a link has to go through `open` now. */
	get holdsLinks(): boolean {
		return this.offline && this.#reached === 0;
	}

	/** Fresh data has just landed on the screen. */
	loaded(): void {
		if (!this.offline && !this.fromCopy) this.asOf = Date.now();
	}

	/**
	 * Refetch everything, if the server is there to ask. Asking first matters: a
	 * refetch that fails makes SvelteKit load the page again, which took the
	 * recipe you were cooking from off the screen (→ `refetch.ts`).
	 */
	refresh(): Promise<boolean> {
		this.#checking ??= this.#refresh().finally(() => (this.#checking = null));
		return this.#checking;
	}

	async #refresh(): Promise<boolean> {
		if (!(await serverAnswers(ANSWER_MS))) {
			if (!this.offline) setTimeout(() => this.#retry(), AGAIN_MS);
			this.offline = true;
			return false;
		}
		await this.#catchUp(invalidateAll);
		return true;
	}

	/**
	 * The server is there: load from it, and only then take the bar down. Links
	 * aren't held meanwhile, and that includes the load's own: a session that has
	 * ended answers with the way to the sign-in page.
	 */
	async #catchUp(load: () => Promise<void>): Promise<void> {
		this.#reached += 1;
		try {
			await releaseStopped();
			await load();
			this.#back();
		} finally {
			this.#reached -= 1;
		}
	}

	#retry(): void {
		if (this.offline && document.visibilityState === 'visible') void this.refresh();
	}

	#back(): void {
		document.documentElement.removeAttribute(SAVED_AT_ATTRIBUTE);
		this.offline = false;
		this.fromCopy = false;
		this.notice = null;
		this.loaded();
	}

	/** A tap on a link while offline: its copy, or a word about why not. */
	async open(url: URL): Promise<void> {
		if (navigator.onLine && (await serverAnswers(TAP_ANSWER_MS))) {
			return this.#catchUp(() => goto(url, { invalidateAll: true }));
		}
		// A document load, because a copy is a document. The worker serves it.
		if (await hasCopy(url)) location.href = url.href;
		else this.#say('screen');
	}

	/**
	 * A tap inside the app that the server is taking its time over: its copy, if
	 * there is one, instead of a screen that doesn't react. The copy then catches
	 * up by itself. Hand it to an `$effect` with the address being opened.
	 */
	impatient(url: URL): () => void {
		let arrived = false;
		const timer = setTimeout(async () => {
			if (!(await hasCopy(url))) return;
			await tellServerIsSlow();
			if (!arrived) location.href = url.href;
		}, PATIENCE_MS);
		return () => {
			arrived = true;
			clearTimeout(timer);
		};
	}

	/**
	 * For a change that isn't a form's submit button, which `refuseChanges`
	 * catches by itself: true when it can't be made now, having said so.
	 */
	refuses(): boolean {
		if (!this.offline) return false;
		this.#say('change');
		// Somebody wants to do something: find out now whether they can.
		if (navigator.onLine) void this.refresh();
		return true;
	}

	#say(notice: OfflineNotice): void {
		this.notice = notice;
		clearTimeout(this.#noticeTimer);
		this.#noticeTimer = setTimeout(() => (this.notice = null), NOTICE_MS);
	}

	/**
	 * Watch the connection while the app is on screen. Hand it to an `$effect`;
	 * untracked, because it reads what it writes: tracked, finding the server gone
	 * would start the watch again, which would take the browser's word for it.
	 */
	start(): () => void {
		return untrack(() => this.#watch());
	}

	#watch(): () => void {
		const savedAt = copyMadeAt();
		if (savedAt !== null) {
			this.asOf = savedAt;
			this.offline = true;
			// The copy may only have stepped in for a slow server.
			void this.refresh();
		} else {
			this.loaded();
			this.offline = !navigator.onLine;
			// Opened again with a connection: timers stopped without one are still
			// running on the server, and would ring.
			if (!this.offline) void releaseStopped();
		}

		const lost = () => (this.offline = true);
		const retry = () => this.#retry();
		window.addEventListener('offline', lost);
		window.addEventListener('online', retry);
		const timer = setInterval(retry, RETRY_MS);
		const stopRefusing = refuseChanges(() => this.refuses());

		return () => {
			window.removeEventListener('offline', lost);
			window.removeEventListener('online', retry);
			clearInterval(timer);
			stopRefusing();
		};
	}
}

/** Anything that would change something: a form that posts, or marked as such. */
const ONLINE_ONLY = '[data-online-only]';

function posts(form: HTMLFormElement | null): boolean {
	return form?.method === 'post';
}

/**
 * Stop every change before the screen hears of it, in one place rather than in
 * fifty forms. The click is caught as well as the submit: a tick is drawn, or a
 * "who did it?" opened, on the way from the one to the other. `app.css` fades
 * the same buttons, by the same two rules.
 */
function refuseChanges(refuses: () => boolean): () => void {
	const stop = (event: Event) => {
		event.preventDefault();
		event.stopImmediatePropagation();
	};
	const onclick = (event: Event) => {
		const target = event.target instanceof Element ? event.target : null;
		const button = target?.closest<HTMLButtonElement>('button');
		const changes =
			target?.closest(ONLINE_ONLY) || (button?.type === 'submit' && posts(button.form));
		if (changes && refuses()) stop(event);
	};
	const onsubmit = (event: Event) => {
		if (posts(event.target as HTMLFormElement) && refuses()) stop(event);
	};

	window.addEventListener('click', onclick, true);
	window.addEventListener('submit', onsubmit, true);
	return () => {
		window.removeEventListener('click', onclick, true);
		window.removeEventListener('submit', onsubmit, true);
	};
}

export const connection = new Connection();
