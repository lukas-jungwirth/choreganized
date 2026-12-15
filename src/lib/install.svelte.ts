/**
 * The browser's offer to install the app, caught once for the whole visit
 * (→ DECISIONS #365). Home's card, the last onboarding step and Settings all
 * read this one object.
 *
 * Chromium fires `beforeinstallprompt` once per *document*, whenever it has
 * made up its mind: on the login page, in the middle of onboarding, on any tab.
 * A listener that lives in a component misses it everywhere else and forgets it
 * on leaving, which is how Home's card used to come and go. So app.html catches
 * the event before any of our code has loaded, and the root layout hands it
 * over here, where it outlives every navigation.
 */
import { installWay, isIos, type InstallWay } from '$lib/utils/install';

/** Not in the standard DOM lib: a Chromium extension. */
type InstallOffer = Event & {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

declare global {
	interface Window {
		/** Set by the inline script in app.html, if the event beat us to it. */
		__installOffer?: Event;
	}
}

/** Running as the installed app right now? iOS Safari has its own flag for it. */
export function isStandalone(): boolean {
	return (
		window.matchMedia('(display-mode: standalone)').matches ||
		(navigator as { standalone?: boolean }).standalone === true
	);
}

class Install {
	#offer = $state.raw<InstallOffer | null>(null);
	#installed = $state(false);
	#ios = $state(false);
	/** False on the server and until the root layout has asked the browser. */
	#known = $state(false);

	/** The browser's dialog is open. */
	asking = $state(false);
	/** "Later" in onboarding: Home doesn't repeat the question in the same visit. */
	postponed = $state(false);

	/** Null until the browser could be asked, so nothing flashes before we know. */
	get way(): InstallWay | null {
		if (!this.#known) return null;
		return installWay({ installed: this.#installed, offered: !!this.#offer, ios: this.#ios });
	}

	/** Called once, by the root layout's `$effect`; returns the teardown. */
	listen(): () => void {
		const take = (event: Event) => {
			// Suppress Chrome's own bar; the app asks in its own words and places.
			event.preventDefault();
			window.__installOffer = undefined;
			this.#offer = event as InstallOffer;
			// Offered again in a browser that had it: the app was removed since.
			this.#installed = false;
		};
		const done = () => {
			this.#offer = null;
			this.#installed = true;
		};

		this.#ios = isIos(navigator.userAgent, navigator.maxTouchPoints);
		this.#installed = isStandalone();
		if (window.__installOffer) take(window.__installOffer);
		this.#known = true;

		window.addEventListener('beforeinstallprompt', take);
		window.addEventListener('appinstalled', done);
		return () => {
			window.removeEventListener('beforeinstallprompt', take);
			window.removeEventListener('appinstalled', done);
		};
	}

	/**
	 * Open the browser's dialog. Call it from a tap. An offer is good for one
	 * opening, whatever the answer; after a "no" Chrome may hand over a new one.
	 */
	async ask(): Promise<void> {
		const offer = this.#offer;
		if (!offer || this.asking) return;

		this.asking = true;
		try {
			await offer.prompt();
			const { outcome } = await offer.userChoice;
			if (outcome === 'accepted') this.#installed = true;
		} catch {
			// Already used, or the browser refused to show it. The steps take over.
		} finally {
			// Not the one that may have arrived while the dialog was closing.
			if (this.#offer === offer) this.#offer = null;
			this.asking = false;
		}
	}
}

export const install = new Install();
