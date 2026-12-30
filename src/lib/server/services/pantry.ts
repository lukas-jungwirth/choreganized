/**
 * What the household keeps in the cupboard (→ SPEC §4.8).
 *
 * Nobody fills in a pantry inventory, so it's learned
 * from the one moment somebody is already thinking about it: the ingredient
 * picker [3e], where a recipe's salt, oil and pepper get left off the shopping
 * list because there's plenty at home. Leave a name off twice and the picker
 * opens with it unticked from then on; tick it once and the row is forgotten,
 * because a household that puts olive oil on the list has run out of olive oil.
 *
 * Two rather than one: the first skip is as likely to be "we bought that this
 * morning" as it is to be a cupboard staple, and pre-unticking something you do
 * need to buy is the one mistake this feature must not make often.
 *
 * Settings → Always at home shows what was learned and takes names by hand
 * (→ DECISIONS #371). Those are `pinned`: somebody said so, so buying olive oil
 * once doesn't forget it. Only taking it off the list there does.
 */
import { and, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { INGREDIENT_NAME_MAX } from '$lib/utils/recipes';
import { STAPLES_TYPED_MAX, suggestionKey } from '$lib/utils/shopping';
import { db } from '../db';
import { pantryStaples, recipeIngredients, recipes } from '../db/schema';
import { checkRoom, hasRoom } from '../limits';
import type { Transaction } from './household';

/** How many times something has to be left off before the picker assumes it. */
export const STAPLE_AFTER = 2;

export type Staple = {
	id: string;
	name: string;
	/** Entered by hand, so it stays; false was learned, and goes once it is bought. */
	pinned: boolean;
};

/** A household's rows that count: pinned, or left off often enough. */
const atHome = (householdId: string) =>
	and(
		eq(pantryStaples.householdId, householdId),
		or(eq(pantryStaples.pinned, true), gte(pantryStaples.skipCount, STAPLE_AFTER))
	);

/** What Settings → Always at home lists: everything the picker opens unticked, A to Z. */
export function listStaples(householdId: string): Staple[] {
	return db
		.select({ id: pantryStaples.id, name: pantryStaples.name, pinned: pantryStaples.pinned })
		.from(pantryStaples)
		.where(atHome(householdId))
		.all()
		.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The ingredient names in this household's recipes, most used first: what the
 * add field offers. A staple only works under the name the recipes use, so
 * "Öl" for a recipe that says "Olivenöl" would sit there doing nothing.
 */
export function recipeNames(householdId: string): string[] {
	const rows = db
		.select({ name: recipeIngredients.name })
		.from(recipeIngredients)
		.innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
		.where(eq(recipes.householdId, householdId))
		.all();

	const names = new Map<string, { name: string; uses: number }>();
	for (const row of rows) {
		const key = suggestionKey(row.name);
		// A comma separates two names in the field, so one with a comma can't be picked.
		if (!key || key.includes(',')) continue;
		const known = names.get(key);
		if (known) known.uses += 1;
		else names.set(key, { name: row.name.trim(), uses: 1 });
	}

	return [...names.values()].sort((a, b) => b.uses - a.uses).map((entry) => entry.name);
}

/**
 * Put names in the cupboard by hand, several at once: "Salz, Öl, Pfeffer". One
 * that was learned already is kept for good. Returns how many names there were;
 * none of a text longer than the field allows.
 */
export function pinStaples(householdId: string, typed: string): number {
	if (typed.length > STAPLES_TYPED_MAX) return 0;

	const names = new Map<string, string>();
	for (const part of typed.split(/[,\n]/)) {
		const name = part.replace(/\s+/g, ' ').trim().slice(0, INGREDIENT_NAME_MAX).trim();
		if (name) names.set(suggestionKey(name), name);
	}
	if (!names.size) return 0;

	db.transaction((tx) => {
		const ours = eq(pantryStaples.householdId, householdId);
		const adding = names.size - knownKeys(tx, householdId, [...names.keys()]);
		checkRoom(tx, 'staples', pantryStaples, ours, adding);
		for (const [nameKey, name] of names) {
			tx.insert(pantryStaples)
				.values({ householdId, name, nameKey, skipCount: 0, pinned: true })
				.onConflictDoUpdate({
					target: [pantryStaples.householdId, pantryStaples.nameKey],
					set: { name, pinned: true }
				})
				.run();
		}
	});
	return names.size;
}

/** How many of `keys` this household has a row for. */
function knownKeys(tx: Transaction, householdId: string, keys: string[]): number {
	return tx
		.select({ id: pantryStaples.id })
		.from(pantryStaples)
		.where(and(eq(pantryStaples.householdId, householdId), inArray(pantryStaples.nameKey, keys)))
		.all().length;
}

/** Take one off; the picker ticks it again. Another household's id does nothing. */
export function removeStaple(householdId: string, id: string): void {
	db.delete(pantryStaples)
		.where(and(eq(pantryStaples.householdId, householdId), eq(pantryStaples.id, id)))
		.run();
}

/**
 * The names this household is taken to have at home already, as `suggestionKey`
 * keys — what the picker opens unticked.
 */
export function listStapleKeys(householdId: string): Set<string> {
	const rows = db
		.select({ nameKey: pantryStaples.nameKey })
		.from(pantryStaples)
		.where(atHome(householdId))
		.all();

	return new Set(rows.map((row) => row.nameKey));
}

/**
 * What one pass of the picker taught us: `bought` went on the list, `left` was
 * offered and declined.
 *
 * Only names the sheet actually offered as ticked are passed as `left` — a row
 * that was already on the list is unticked because there is nothing to do, not
 * because the cupboard is full, and learning from it would be learning the
 * wrong thing (→ `services/recipe-shopping.ts`).
 */
export function rememberStaples(
	householdId: string,
	{ bought, left }: { bought: string[]; left: string[] }
): void {
	if (!bought.length && !left.length) return;

	db.transaction((tx) => {
		forget(tx, householdId, bought);
		for (const name of left) count(tx, householdId, name);
	});
}

/**
 * Bought ⇒ not in the cupboard. The row goes rather than counting down, unless
 * somebody entered it by hand: they have run out today, not for good.
 */
function forget(tx: Transaction, householdId: string, names: string[]): void {
	const keys = [...new Set(names.map(suggestionKey).filter(Boolean))];
	if (!keys.length) return;

	tx.delete(pantryStaples)
		.where(
			and(
				eq(pantryStaples.householdId, householdId),
				inArray(pantryStaples.nameKey, keys),
				eq(pantryStaples.pinned, false)
			)
		)
		.run();
}

/**
 * One more skip against a name. `name` is overwritten with the spelling last
 * seen for the same reason `shopping_suggestions` does it: it's the one the
 * household is writing today, and the row is only ever read back to a person.
 */
function count(tx: Transaction, householdId: string, name: string): void {
	const trimmed = name.trim();
	const nameKey = suggestionKey(trimmed);
	if (!nameKey) return;

	// A full cupboard learns nothing new; the shopping it learns from goes on.
	const ours = eq(pantryStaples.householdId, householdId);
	const known = knownKeys(tx, householdId, [nameKey]) > 0;
	if (!known && !hasRoom(tx, 'staples', pantryStaples, ours)) return;

	tx.insert(pantryStaples)
		.values({ householdId, name: trimmed, nameKey, skipCount: 1, lastSkippedAt: new Date() })
		.onConflictDoUpdate({
			target: [pantryStaples.householdId, pantryStaples.nameKey],
			set: {
				name: trimmed,
				// The existing row's count, not the 1 above: in an upsert's SET the
				// table name means the row that was already there (`excluded` is the
				// one we tried to write).
				skipCount: sql`${pantryStaples.skipCount} + 1`,
				lastSkippedAt: new Date()
			}
		})
		.run();
}
