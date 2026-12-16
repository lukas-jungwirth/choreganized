/**
 * Recipes and the week through their services (→ services/recipes.ts,
 * services/meals.ts, SPEC §4.1–4.2, DECISIONS #126).
 *
 * A slot holds as many dishes as are planned on it — planning onto a taken
 * slot adds one, and only an edit (a `mealId`) rewrites a dish (→ #358). A
 * recipe from another household is not a recipe.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it, vi } from 'vitest';
import { getHomeSummary } from '$lib/server/services/home';
import { listMembers } from '$lib/server/services/household';
import { getPlan, planMeal, removeMeal } from '$lib/server/services/meals';
import { createRecipe, deleteRecipe, getRecipe, listRecipes } from '$lib/server/services/recipes';
import { startOfWeek } from '$lib/utils/dates';
import { makeHousehold } from '../helpers/db';

const TODAY = '2026-03-10';
const MONDAY = startOfWeek(TODAY);

const CURRY = {
	name: 'Lentil curry',
	timeMinutes: 35,
	servings: 4,
	ingredientLines: ['200 g red lentils', '400 ml coconut milk', '1 onion'],
	steps: [
		{ text: 'Fry the onion.', uses: [{ ingredient: 2, quantity: null }], timer: null },
		{ text: 'Add lentils and coconut milk, simmer 20 min.', uses: null, timer: null }
	]
};

function mealsOn(householdId: string, date: string) {
	return getPlan(householdId, TODAY, 'en')
		.weeks.flatMap((week) => week.days)
		.filter((day) => day.date === date)
		.flatMap((day) => day.meals)
		.map((meal) => [meal.slot, meal.name, meal.cook?.displayName ?? null]);
}

describe('recipes', () => {
	it('round-trips name, time, servings, ingredients and steps', () => {
		const { householdId, owner } = makeHousehold();

		const id = createRecipe(householdId, owner.id, CURRY);
		const recipe = getRecipe(householdId, id);

		assert.ok(recipe);
		assert.equal(recipe.name, 'Lentil curry');
		assert.equal(recipe.timeMinutes, 35);
		assert.equal(recipe.servings, 4);
		assert.equal(recipe.ingredients.length, 3);
		assert.deepEqual(
			recipe.steps.map((step) => step.text),
			CURRY.steps.map((step) => step.text)
		);
	});

	it('is invisible to and undeletable by another household', () => {
		const a = makeHousehold();
		const b = makeHousehold();
		const id = createRecipe(a.householdId, a.owner.id, CURRY);

		assert.equal(getRecipe(b.householdId, id), null);
		assert.equal(listRecipes(b.householdId).length, 0);
		assert.equal(deleteRecipe(b.householdId, id), false);
		assert.equal(listRecipes(a.householdId).length, 1);
	});
});

const BASE = {
	date: MONDAY,
	slot: 'dinner' as const,
	mealId: null,
	recipeId: null,
	title: null,
	cookMemberId: null,
	addIngredients: false
};

/** Planned a second apart, so "planned order" is the clock's and not the ids'. */
function planInOrder(householdId: string, memberId: string, titles: string[]) {
	vi.useFakeTimers({ toFake: ['Date'] });
	titles.forEach((title, index) => {
		vi.setSystemTime(new Date(Date.UTC(2026, 2, 9, 12, 0, index)));
		planMeal(householdId, memberId, { ...BASE, title });
	});
}

function dishes(householdId: string) {
	return getPlan(householdId, TODAY, 'en').weeks[0].days.flatMap((day) => day.meals);
}

afterEach(() => {
	vi.useRealTimers();
});

describe('planMeal', () => {
	it('puts a recipe on a day, under its live name, with the cook', () => {
		const { householdId, owner } = makeHousehold();
		const recipeId = createRecipe(householdId, owner.id, CURRY);

		const result = planMeal(householdId, owner.id, {
			date: MONDAY,
			slot: 'dinner',
			mealId: null,
			recipeId,
			title: null,
			cookMemberId: owner.id,
			addIngredients: false
		});

		assert.equal(result.planned, true);
		assert.deepEqual(mealsOn(householdId, MONDAY), [['dinner', 'Lentil curry', 'Owner']]);
	});

	it('planning onto a taken slot adds a dish beside the one there, in planned order', () => {
		const { householdId, owner } = makeHousehold();
		planInOrder(householdId, owner.id, ['Schnitzel', 'Salad']);

		assert.deepEqual(mealsOn(householdId, MONDAY), [
			['dinner', 'Schnitzel', null],
			['dinner', 'Salad', null]
		]);
	});

	it('an edit rewrites only the dish it was opened on, and moves it with its slot', () => {
		const { householdId, owner } = makeHousehold();
		planInOrder(householdId, owner.id, ['Schnitzel', 'Salad']);
		const salad = dishes(householdId).find((meal) => meal.name === 'Salad')!;

		planMeal(householdId, owner.id, { ...BASE, slot: 'lunch', mealId: salad.id, title: 'Soup' });

		assert.deepEqual(mealsOn(householdId, MONDAY), [
			['lunch', 'Soup', null],
			['dinner', 'Schnitzel', null]
		]);
	});

	it("another household's dish id adds a dish here and leaves theirs alone", () => {
		const a = makeHousehold();
		const b = makeHousehold();
		planMeal(b.householdId, b.owner.id, { ...BASE, title: 'Theirs' });
		const theirs = dishes(b.householdId)[0];

		planMeal(a.householdId, a.owner.id, { ...BASE, mealId: theirs.id, title: 'Ours' });

		assert.deepEqual(mealsOn(b.householdId, MONDAY), [['dinner', 'Theirs', null]]);
		assert.deepEqual(mealsOn(a.householdId, MONDAY), [['dinner', 'Ours', null]]);
	});

	it("Home's card names every dish of tonight's dinner and counts only other meals", () => {
		const { householdId, owner } = makeHousehold();
		planInOrder(householdId, owner.id, ['Schnitzel', 'Salad']);
		planMeal(householdId, owner.id, { ...BASE, slot: 'lunch', title: 'Soup' });

		const { dinner } = getHomeSummary(householdId, {
			member: owner,
			timezone: 'Europe/Vienna',
			today: MONDAY,
			members: listMembers(householdId),
			overdue: []
		});

		assert.equal(dinner?.name, 'Schnitzel');
		assert.deepEqual(dinner?.sides, ['Salad']);
		assert.equal(dinner?.others, 1);
	});

	it('a recipe id from another household plans nothing', () => {
		const a = makeHousehold();
		const b = makeHousehold();
		const foreignRecipe = createRecipe(b.householdId, b.owner.id, CURRY);

		const result = planMeal(a.householdId, a.owner.id, {
			date: MONDAY,
			slot: 'lunch',
			mealId: null,
			recipeId: foreignRecipe,
			title: null,
			cookMemberId: null,
			addIngredients: false
		});

		assert.equal(result.planned, false);
		assert.deepEqual(mealsOn(a.householdId, MONDAY), []);
	});

	it('a meal can only be removed by its own household', () => {
		const a = makeHousehold();
		const b = makeHousehold();
		planMeal(a.householdId, a.owner.id, {
			date: MONDAY,
			slot: 'breakfast',
			mealId: null,
			recipeId: null,
			title: 'Porridge',
			cookMemberId: null,
			addIngredients: false
		});
		const [meal] = getPlan(a.householdId, TODAY, 'en').weeks[0].days.flatMap((day) => day.meals);

		assert.equal(removeMeal(b.householdId, meal.id), false);
		assert.equal(removeMeal(a.householdId, meal.id), true);
		assert.deepEqual(mealsOn(a.householdId, MONDAY), []);
	});
});
