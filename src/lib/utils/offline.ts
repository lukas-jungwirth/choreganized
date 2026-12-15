/**
 * Which screens keep a copy on the phone for when there is no connection, and
 * under which name (→ SPEC §8, DECISIONS #367). Shared by the page, which asks
 * for copies, and the service worker, which makes and serves them.
 *
 * An allow-list on purpose. Settings, admin and everything that only exists to
 * change something (a new recipe, an import, the list editor) stay online only:
 * offline nothing can be changed, so a copy of them would be a dead end.
 */

/** On the request for a copy: a load that writes something must not do it for nobody. */
export const COPY_HEADER = 'x-offline-copy';

/** On every page the server sends: the build it came from, which its copy has to be opened with. */
export const BUILD_HEADER = 'x-app-build';

/** On `<html>` of a served copy: when it was made, in epoch ms. */
export const SAVED_AT_ATTRIBUTE = 'data-saved-at';

/** The build's files, one cache per build (→ `service-worker.ts`). */
export const ASSETS = 'haushaltsheld-';

/**
 * The copies, one cache per build as well: a copy is a document that loads its
 * own build's scripts. Named after the build that *rendered* it, which right
 * after a deploy is newer than the worker.
 */
export const PAGES = `${ASSETS}pages-`;

/** The page asks for copies of these addresses. */
export type KeepMessage = {
	type: 'keep-copies';
	/** The screen just loaded: saved whatever is there already. */
	now: string[];
	/** The main tabs: saved again only once their copy has aged. */
	soon: string[];
};

/** Signed out: every copy goes. */
export type ForgetMessage = { type: 'forget-copies' };

/** A tap got no answer in time: don't wait as long for the page that follows. */
export type SlowMessage = { type: 'server-slow' };

/** The language or the theme has changed: a copy has the old one baked in. */
export type RenewMessage = { type: 'renew-copies' };

export type CopiesMessage = KeepMessage | ForgetMessage | SlowMessage | RenewMessage;

const ID = '[^/]+';

const KEPT = [
	/^\/home$/,
	/^\/shopping$/,
	new RegExp(`^/shopping/(?!stores$)${ID}$`),
	/^\/cooking$/,
	/^\/cooking\/recipes$/,
	new RegExp(`^/cooking/recipes/(?!(?:new|import|sort)$)${ID}$`),
	new RegExp(`^/cooking/recipes/${ID}/cook$`),
	/^\/tasks$/,
	/^\/tasks\/history$/,
	/^\/tasks\/history\/all$/,
	/^\/expenses$/,
	/^\/expenses\/history$/,
	/^\/expenses\/recurring$/,
	new RegExp(`^/expenses/${ID}$`)
];

/**
 * Parameters the screen reads for itself, so one copy answers for all of them:
 * cook mode's step, the servings, an undo bar that is over by then.
 */
const SAME_SCREEN = ['step', 'serves', 'deleted', 'raccoon'];

/**
 * Those that make it another screen, with a copy of its own: the week. Anything
 * else is a search or a filter, and keeps none: every letter typed would be one
 * more, pushing out the recipes somebody opened.
 */
const OWN_COPY = ['week'];

/** The name a screen's copy is kept under, or null for a screen that keeps none. */
export function copyKey(url: URL): string | null {
	const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : url.pathname;
	if (!KEPT.some((pattern) => pattern.test(path))) return null;

	const params = new URLSearchParams(url.searchParams);
	for (const name of SAME_SCREEN) params.delete(name);
	if ([...params.keys()].some((name) => !OWN_COPY.includes(name))) return null;

	const search = params.toString();
	return search ? `${path}?${search}` : path;
}

/**
 * What to save when a screen has loaded: itself, and for a recipe its cook mode
 * too, since the connection may go between opening the one and the other.
 */
export function copiesFor(url: URL): string[] {
	const key = copyKey(url);
	if (key === null) return [];

	const recipe = key.match(/^(\/cooking\/recipes\/[^/?]+)(\/cook)?$/)?.[1];
	return recipe ? [recipe, `${recipe}/cook`] : [key];
}

/**
 * Every copy of a screen that can be opened, from whichever build. One whose
 * build's files aren't on this phone can't: right after a deploy copies come
 * from the new build while its worker is still being fetched, and opened then
 * one would be a page without a script or a style.
 */
export async function openableCopies(key: string): Promise<Response[]> {
	const copies: Response[] = [];
	for (const name of await caches.keys()) {
		if (!name.startsWith(PAGES)) continue;
		const copy = await (await caches.open(name)).match(key);
		if (!copy) continue;

		const assets = ASSETS + name.slice(PAGES.length);
		if (!(await caches.has(assets))) continue;
		// Filled in one go, so anything in it means everything is.
		if ((await (await caches.open(assets)).keys()).length > 0) copies.push(copy);
	}
	return copies;
}
