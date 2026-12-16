/**
 * The page's half of the copies kept for offline (→ `$lib/utils/offline` for
 * which screens, `service-worker.ts` for the making and serving of them).
 *
 * The page says when, because it is what knows that something on screen is new:
 * a screen opened, an item added, a refetch on coming back to the app. The
 * worker does the fetching, so none of it holds up the page.
 */
import { copiesFor, copyKey, openableCopies, PAGES, type CopiesMessage } from './utils/offline';
import type { TabKey } from './utils/tabs';

/** Ten ticks in a row are one copy, not ten. */
const SETTLE_MS = 1000;

const waiting = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** Keep the screen just loaded, and the main tabs where theirs has aged. */
export function keepCopies(screen: URL, tabs: TabKey[]): void {
	for (const key of copiesFor(screen)) waiting.add(key);

	clearTimeout(timer);
	timer = setTimeout(() => {
		const now = [...waiting];
		waiting.clear();
		const soon = ['/home', ...tabs.map((tab) => `/${tab}`)];
		// The way from the meal plan to a recipe that was opened.
		if (tabs.includes('cooking')) soon.push('/cooking/recipes');
		void tell({ type: 'keep-copies', now, soon: soon.filter((key) => !now.includes(key)) });
	}, SETTLE_MS);
}

/**
 * Signed out: nothing of this household stays on the phone. Deleted from here
 * as well as by the worker, so it is done when this resolves.
 */
export async function forgetCopies(): Promise<void> {
	clearTimeout(timer);
	waiting.clear();
	void tell({ type: 'forget-copies' });

	try {
		for (const name of await caches.keys()) {
			if (name.startsWith(PAGES)) await caches.delete(name);
		}
	} catch {
		// No cache storage here (plain HTTP), so there were no copies either.
	}
}

/** Whether this screen can be opened without a connection. */
export async function hasCopy(url: URL): Promise<boolean> {
	const key = copyKey(url);
	if (key === null) return false;

	try {
		return (await openableCopies(key)).length > 0;
	} catch {
		return false;
	}
}

/** The language or the theme has changed, and every copy has the old one baked in. */
export function renewCopies(): Promise<void> {
	return tell({ type: 'renew-copies' });
}

export function tellServerIsSlow(): Promise<void> {
	return tell({ type: 'server-slow' });
}

async function tell(message: CopiesMessage): Promise<void> {
	// Not `.ready`, which never resolves where no worker is registered.
	const registration = await navigator.serviceWorker?.getRegistration();
	(registration?.active ?? registration?.waiting)?.postMessage(message);
}
