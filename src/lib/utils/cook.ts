/**
 * Cook mode's arithmetic that has nothing to do with the screen (→ plan 47,
 * SPEC §4.6): how big a step's text is, whether a recipe names its parts,
 * and which ticks on "Get ready" still belong to tonight's cook.
 *
 * Pure, no `$lib`, so the unit tests read it without Vite.
 */

/**
 * How big a step's text is drawn, by its length. A short step is read from a
 * metre away at the largest size; every other step gets the sketch's
 * ordinary size and scrolls when it is longer than the screen — the step owns
 * the screen now that its ingredients live on the Ingredients tab, so it never
 * shrinks to make room (→ DECISIONS #350, which replaced #346's 24 px floor).
 * The steps are the type scale's, so the reader's text size still moves each
 * of them (→ DECISIONS #201).
 */
export type StepTextSize = 'large' | 'medium';

/** Up to this many characters a step is `large`; anything longer is `medium`. */
export const LARGE_STEP_MAX = 100;

export function stepTextSize(text: string): StepTextSize {
	return [...text.trim()].length <= LARGE_STEP_MAX ? 'large' : 'medium';
}

/**
 * Whether a recipe's rows are in parts worth naming: two or more. A recipe
 * whose every row is in one part never says the word (→ plan 47), because a
 * heading over everything names nothing.
 */
export function showsParts(rows: readonly { section?: string | null }[]): boolean {
	const names = new Set(rows.map((row) => row.section ?? null));
	return names.size > 1;
}

/**
 * How long the ticks on "Get ready" are kept: one cook. A reload, a phone
 * that slept, Prev and Next all keep them; tomorrow's lasagne starts clean.
 */
export const TICKS_KEEP_MS = 12 * 60 * 60 * 1000;

/** The ticks as the device keeps them, per recipe. */
export type StoredTicks = { at: number; ids: string[] };

/**
 * The ticks still standing, out of whatever the device had kept: nothing for
 * anything unreadable, or for a cook that is over.
 */
export function readTicks(raw: string | null, now: number): string[] {
	if (!raw) return [];
	try {
		const stored = JSON.parse(raw) as Partial<StoredTicks> | null;
		if (!stored || typeof stored.at !== 'number' || !Array.isArray(stored.ids)) return [];
		if (now - stored.at > TICKS_KEEP_MS || stored.at > now + 60_000) return [];
		return stored.ids.filter((id): id is string => typeof id === 'string');
	} catch {
		return [];
	}
}

/**
 * What a tick is kept by: the row's part and name, not its id. Saving a
 * recipe writes its ingredient rows anew, so a housemate fixing a typo
 * mid-cook would otherwise clear every tick on the counter.
 */
export function tickKey(row: { name: string; section?: string | null }): string {
	return `${row.section ?? ''}\u0000${row.name.trim().toLocaleLowerCase()}`;
}

/** The device's key for one recipe's ticks. */
export const ticksKey = (recipeId: string) => `cook-ticks:${recipeId}`;
