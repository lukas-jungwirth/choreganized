/**
 * Which screens keep a copy on the phone for when there is no connection, and
 * under which name (→ SPEC §8, DECISIONS #365). Shared by the page, which asks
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

export type CopiesMessage = KeepMessage | ForgetMessage;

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
 * cook mode's step, the servings, an undo bar that is over by then. Any other
 * (a week, a filter, a search) changes what the server sends and is a copy of
 * its own.
 */
const SAME_SCREEN = ['step', 'serves', 'deleted', 'raccoon'];

/** The name a screen's copy is kept under, or null for a screen that keeps none. */
export function copyKey(url: URL): string | null {
	const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : url.pathname;
	if (!KEPT.some((pattern) => pattern.test(path))) return null;

	const params = new URLSearchParams(url.searchParams);
	for (const name of SAME_SCREEN) params.delete(name);
	params.sort();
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

/** A request SvelteKit makes for a screen's data, back to the screen's own address. */
export function screenOfData(url: URL): URL | null {
	const suffix = '/__data.json';
	if (!url.pathname.endsWith(suffix)) return null;

	const screen = new URL(url);
	screen.pathname = url.pathname.slice(0, -suffix.length) || '/';
	for (const name of [...screen.searchParams.keys()]) {
		if (name.startsWith('x-sveltekit-')) screen.searchParams.delete(name);
	}
	return screen;
}
