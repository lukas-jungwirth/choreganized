/**
 * What the household always has at home (→ SPEC §4.8, DECISIONS #371): learned
 * from what the ingredient picker leaves off, or entered in Settings. Both open
 * the picker unticked; they differ in what buying one does.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { listStaples, pinStaples, recipeNames, removeStaple } from '$lib/server/services/pantry';
import { addRecipeIngredients, buildIngredientPick } from '$lib/server/services/recipe-shopping';
import { createRecipe } from '$lib/server/services/recipes';
import { makeHousehold } from '../helpers/db';

function kitchen() {
	const { householdId, owner } = makeHousehold();
	const recipe = (name: string, ingredientLines: string[]) =>
		createRecipe(householdId, owner.id, {
			name,
			timeMinutes: null,
			servings: 2,
			ingredientLines,
			steps: []
		});
	const recipeId = recipe('Pasta', ['500 g Nudeln', 'Salz', 'Olivenöl']);

	const pick = () => buildIngredientPick(householdId, recipeId)!;
	const ticked = () =>
		pick()
			.rows.filter((row) => row.selected)
			.map((row) => row.name);
	/** The sheet submitted with exactly these names ticked. */
	const submit = (...names: string[]) => {
		const { rows } = pick();
		addRecipeIngredients(householdId, owner.id, {
			recipeId,
			chosen: rows.filter((row) => names.includes(row.name)).map((row) => row.id),
			offered: rows.filter((row) => row.selected).map((row) => row.id),
			cookingFor: null
		});
	};
	const staples = () => listStaples(householdId).map(({ name, pinned }) => ({ name, pinned }));
	return { householdId, recipe, ticked, submit, staples };
}

describe('always at home', () => {
	it('an entered name opens unticked at once, however it is capitalised', () => {
		const { householdId, ticked, staples } = kitchen();
		assert.equal(pinStaples(householdId, ' salz ,  Olivenöl,, '), 2);
		assert.deepEqual(ticked(), ['Nudeln']);
		assert.deepEqual(staples(), [
			{ name: 'Olivenöl', pinned: true },
			{ name: 'salz', pinned: true }
		]);
		assert.equal(pinStaples(householdId, ' , '), 0);
	});

	it('what is left off twice is listed as learned, and goes once it is ticked', () => {
		const { submit, staples, ticked } = kitchen();
		submit('Nudeln', 'Olivenöl');
		assert.deepEqual(staples(), [], 'once may be "we bought that this morning"');
		submit('Nudeln');
		assert.deepEqual(staples(), [{ name: 'Salz', pinned: false }]);
		assert.ok(!ticked().includes('Salz'));

		submit('Nudeln', 'Salz');
		assert.deepEqual(staples(), []);
	});

	it('an entered name stays when it is ticked, also one that was learned first', () => {
		const { householdId, submit, staples } = kitchen();
		submit('Nudeln', 'Olivenöl');
		submit('Nudeln');
		pinStaples(householdId, 'Salz');
		assert.deepEqual(staples(), [{ name: 'Salz', pinned: true }]);

		submit('Nudeln', 'Salz');
		assert.deepEqual(staples(), [{ name: 'Salz', pinned: true }]);
	});

	it('a removed name is ticked again, and only its own household can remove it', () => {
		const { householdId, ticked } = kitchen();
		const other = makeHousehold();
		pinStaples(householdId, 'Salz');
		const [salt] = listStaples(householdId);

		removeStaple(other.householdId, salt.id);
		assert.deepEqual(listStaples(other.householdId), []);
		assert.equal(listStaples(householdId).length, 1);

		removeStaple(householdId, salt.id);
		assert.deepEqual(listStaples(householdId), []);
		assert.ok(ticked().includes('Salz'));
	});

	it('offers the names in the household’s own recipes, most used first', () => {
		const { householdId, recipe } = kitchen();
		recipe('Salat', ['olivenöl', 'Essig']);
		const names = recipeNames(householdId);
		assert.equal(names[0].toLowerCase(), 'olivenöl');
		assert.deepEqual(names.map((name) => name.toLowerCase()).sort(), [
			'essig',
			'nudeln',
			'olivenöl',
			'salz'
		]);
		assert.deepEqual(recipeNames(makeHousehold().householdId), []);
	});
});
