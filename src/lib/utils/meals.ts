/**
 * The meals of a day — the values, not their names (→ CLAUDE.md: `utils/` keeps
 * values with a key, the catalog keeps what they're called, so a slot is a word
 * in two languages and one string in the database).
 *
 * A day is four slots, not an unbounded list: it gives Home something to mean
 * by "tonight's dinner", and it makes a second meal on a day self-labelling
 * instead of an anonymous second line (→ SPEC §4.1, DECISIONS #126). A slot
 * holds as many dishes as are planned on it — a salad and a main (#358).
 */
export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

export type MealSlot = (typeof MEAL_SLOTS)[number];

/**
 * The one a household plans nine times out of ten, and what every meal planned
 * before slots existed is (→ the schema's column default).
 */
export const DEFAULT_MEAL_SLOT: MealSlot = 'dinner';

export function isMealSlot(value: unknown): value is MealSlot {
	return typeof value === 'string' && (MEAL_SLOTS as readonly string[]).includes(value);
}

/**
 * A slot off a form or a URL. Anything the app didn't put there — a hand-typed
 * "brunch", a stale bookmark — is dinner rather than an error, the same shape
 * `readServings` and `getPlan`'s `?week=` use for a value that arrived wrong.
 */
export function readMealSlot(value: unknown): MealSlot {
	return isMealSlot(value) ? value : DEFAULT_MEAL_SLOT;
}

/** Day order — how a day's meals are listed, and how the picker offers them. */
export function mealSlotOrder(slot: MealSlot): number {
	return MEAL_SLOTS.indexOf(slot);
}

/**
 * The slot a recipe planned from its own screen opens on: the meal it is
 * tagged for (dinner first, when it fits several), else dinner. Whatever the
 * day already holds doesn't matter — a new dish adds, it never replaces.
 */
export function slotForRecipe(tags: readonly string[]): MealSlot {
	return (
		(['dinner', 'lunch', 'breakfast', 'snack'] as const).find((slot) =>
			tags.includes(`meal:${slot}`)
		) ?? DEFAULT_MEAL_SLOT
	);
}
