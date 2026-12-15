/**
 * The four tabs a household can do without (→ SPEC §14, DATA-MODEL
 * `households.tabsOff` / `members.tabOrder`). Home is not one of them: the app
 * opens there and Settings hangs off it, so it is always on and always first.
 *
 * Two settings with two owners. Which tabs exist is the household's, set by its
 * owner: a feature nobody uses goes for everybody, and nobody can be party to
 * an expense on a tab they can't see. The order is each member's own.
 *
 * The keys are the routes' names (`/shopping`, though the tab reads "Lists"
 * since plan 36). What a tab is called is the catalog's business: `m.nav`.
 */
export const TAB_KEYS = ['shopping', 'cooking', 'tasks', 'expenses'] as const;

export type TabKey = (typeof TAB_KEYS)[number];

export function isTabKey(value: unknown): value is TabKey {
	return typeof value === 'string' && (TAB_KEYS as readonly string[]).includes(value);
}

/**
 * Every tab, in this member's order. `stored` is null until they have arranged
 * anything, and is never trusted to be complete: a tab added to the app after
 * they did joins at the end rather than going missing.
 */
export function fullTabOrder(stored: readonly unknown[] | null | undefined): TabKey[] {
	const known = [...new Set((stored ?? []).filter(isTabKey))];
	return [...known, ...TAB_KEYS.filter((tab) => !known.includes(tab))];
}

/** What the tab bar shows after Home: this member's order, minus what the household turned off. */
export function visibleTabs(
	stored: readonly unknown[] | null | undefined,
	off: readonly TabKey[]
): TabKey[] {
	return fullTabOrder(stored).filter((tab) => !off.includes(tab));
}

/**
 * A new order for the tabs that were on screen, written back into the whole
 * one. A tab that is off keeps its place, so turning it on again doesn't
 * rearrange anybody's bar.
 */
export function reorderTabs(
	stored: readonly unknown[] | null | undefined,
	moved: readonly TabKey[]
): TabKey[] {
	const next = [...moved];
	return fullTabOrder(stored).map((tab) => (moved.includes(tab) ? (next.shift() as TabKey) : tab));
}

/** The tab a route belongs to: `/(app)/expenses/[id]` → expenses. Null for Home and Settings. */
export function tabOfRoute(routeId: string | null | undefined): TabKey | null {
	const segment = routeId?.match(/^\/\(app\)\/([^/]+)/)?.[1];
	return isTabKey(segment) ? segment : null;
}
