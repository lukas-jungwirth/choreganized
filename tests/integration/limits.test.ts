/**
 * No household fills the shared server without end (→ server/limits.ts,
 * DECISIONS #420). Each add is refused with one row too many and works again
 * with one row less; a household already over a number keeps what it has.
 */
import assert from 'node:assert/strict';
import { isActionFailure } from '@sveltejs/kit';
import { and, count, eq } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { describe, it } from 'vitest';
import { catalog, LOCALES } from '$lib/i18n';
import { LIMITS, LimitError, type RowLimit } from '$lib/server/limits';
import { createExpense, createPayment, listPeople } from '$lib/server/services/expenses';
import { submitFeedback } from '$lib/server/services/feedback';
import { planMeal } from '$lib/server/services/meals';
import { listStaples, pinStaples, rememberStaples } from '$lib/server/services/pantry';
import {
	createRecipe,
	duplicateRecipe,
	getRecipe,
	listUntaggedRecipes
} from '$lib/server/services/recipes';
import {
	addIngredients,
	addItem,
	createStore,
	deleteItem,
	quickAddItem,
	setChecked,
	updateItem
} from '$lib/server/services/shopping';
import { completeTask, createTask, undoCompletion } from '$lib/server/services/tasks';
import { addUnit } from '$lib/server/services/units';
import { actions as cooking } from '../../src/routes/(app)/cooking/+page.server';
import { actions as expenses } from '../../src/routes/(app)/expenses/+page.server';
import { actions as lists } from '../../src/routes/(app)/shopping/+page.server';
import { actions as settings } from '../../src/routes/(app)/settings/+page.server';
import { actions as tasks } from '../../src/routes/(app)/tasks/+page.server';
import { db, makeHousehold, tables } from '../helpers/db';
import { outcomeOf, requestAs } from '../helpers/request';

const TODAY = '2026-12-16';
const full = (limit: RowLimit) => (error: unknown) =>
	error instanceof LimitError && error.limit === limit;

/** `rows` rows written straight to the table, as an older household would have them. */
function fill<Row>(table: SQLiteTable, rows: number, row: (n: number) => Row): void {
	for (let from = 0; from < rows; from += 500) {
		const some = Array.from({ length: Math.min(500, rows - from) }, (_, i) => row(from + i));
		db.insert(table)
			.values(some as Record<string, unknown>[])
			.run();
	}
}

const RECIPE = { timeMinutes: null, servings: null, ingredientLines: [], steps: [] };
const task = (name: string) => ({
	name,
	points: 10,
	recurUnit: 'none' as const,
	recurInterval: 1,
	dueDate: null,
	assigneeMemberId: null,
	rotate: false
});
const REPORT = {
	kind: 'bug' as const,
	body: 'Hi',
	locale: 'de' as const,
	theme: null,
	userAgent: null
};

describe('a full household', () => {
	it('gets no more items: typed, by the sheet, or poured in by a recipe', () => {
		const { householdId, owner } = makeHousehold();
		fill(tables.shoppingItems, LIMITS.items - 1, (n) => ({ householdId, name: `Item ${n}` }));

		// Two don't fit any more, and then neither of them goes on.
		assert.throws(
			() => addIngredients(householdId, owner.id, [{ name: 'Eggs' }, { name: 'Flour' }]),
			full('items')
		);
		const milk = addItem(householdId, owner.id, { name: 'Milk', storeId: null });
		assert.throws(() => addItem(householdId, owner.id, { name: 'Eggs' }), full('items'));
		assert.throws(() => quickAddItem(householdId, owner.id, { name: 'Eggs' }), full('items'));

		// What is there still changes: another amount, ticked, put back, topped up.
		updateItem(householdId, milk.id, { name: 'Oat milk', quantity: 1, unit: null, storeId: null });
		setChecked(householdId, milk.id, owner.id, true);
		const again = { name: 'Oat milk', storeId: null };
		assert.equal(quickAddItem(householdId, owner.id, again).effect, 'restored');
		deleteItem(householdId, milk.id);
		addItem(householdId, owner.id, { name: 'Eggs' });
	});

	it('gets no more lists, tasks or units', () => {
		const { householdId, owner } = makeHousehold();
		const there = db
			.select({ n: count() })
			.from(tables.stores)
			.where(eq(tables.stores.householdId, householdId))
			.get()!.n;
		fill(tables.stores, LIMITS.lists - there, (n) => ({
			householdId,
			name: `L${n}`,
			sortOrder: n
		}));
		assert.throws(() => createStore(householdId, 'One more'), full('lists'));

		fill(tables.tasks, LIMITS.tasks - 1, (n) => ({
			householdId,
			name: `T${n}`,
			points: 1,
			recurUnit: 'week',
			recurInterval: 1,
			dueDate: TODAY
		}));
		createTask(householdId, owner.id, task('Last'), TODAY);
		assert.throws(() => createTask(householdId, owner.id, task('Over'), TODAY), full('tasks'));

		fill(tables.householdUnits, LIMITS.units, (n) => ({
			householdId,
			word: `Wort${n}`,
			wordKey: `wort${n}`
		}));
		assert.throws(() => addUnit(householdId, owner.id, 'Ring'), full('units'));
	});

	it('can still undo a one-off that somebody’s new task has taken the place of', () => {
		const { householdId, owner } = makeHousehold();
		const id = createTask(householdId, owner.id, task('Fix lamp'), TODAY);
		const done = completeTask(householdId, id, owner.id, TODAY);
		assert.ok(done);
		fill(tables.tasks, LIMITS.tasks, (n) => ({
			householdId,
			name: `T${n}`,
			points: 1,
			recurUnit: 'none',
			recurInterval: 1
		}));
		assert.equal(undoCompletion(householdId, done.completionId, done.snapshot), true);
	});

	it('gets no more recipes, new or copied', () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, { ...RECIPE, name: 'Suppe' });
		fill(tables.recipes, LIMITS.recipes - 1, (n) => ({ householdId, name: `R${n}` }));
		assert.throws(
			() => createRecipe(householdId, owner.id, { ...RECIPE, name: 'Over' }),
			full('recipes')
		);
		assert.throws(() => duplicateRecipe(householdId, owner.id, id, '(copy)'), full('recipes'));
	});

	// SQLite takes 32,766 values in one statement; the ids used to be passed one by one.
	it('opens the sorting pass however many recipes it already had', () => {
		const { householdId } = makeHousehold();
		fill(tables.recipes, 33_000, (n) => ({ householdId, name: `R${n}` }));
		assert.equal(listUntaggedRecipes(householdId).length, 33_000);
	});

	it('gets no more dishes on that day; the ones there can move to it and change', () => {
		const { householdId, owner } = makeHousehold();
		const dish = (title: string, mealId: string | null = null, date = TODAY) => ({
			date,
			slot: 'dinner' as const,
			mealId,
			recipeId: null,
			title,
			cookMemberId: null,
			addIngredients: false
		});
		fill(tables.meals, LIMITS.mealsPerDay, (n) => ({
			householdId,
			date: TODAY,
			slot: 'dinner',
			title: `M${n}`
		}));
		assert.throws(() => planMeal(householdId, owner.id, dish('Over')), full('mealsPerDay'));
		assert.ok(planMeal(householdId, owner.id, dish('Soup', null, '2026-12-17')).planned);

		const soup = db
			.select()
			.from(tables.meals)
			.where(and(eq(tables.meals.householdId, householdId), eq(tables.meals.title, 'Soup')))
			.get()!;
		assert.ok(planMeal(householdId, owner.id, dish('Soup', soup.id)).planned);
	});

	it('gets no more staples by hand, and learns none, without the shopping noticing', () => {
		const { householdId } = makeHousehold();
		fill(tables.pantryStaples, LIMITS.staples - 1, (n) => ({
			householdId,
			name: `S${n}`,
			nameKey: `s${n}`,
			pinned: true
		}));
		assert.throws(() => pinStaples(householdId, 'Salz, Pfeffer'), full('staples'));
		// A name that is there already takes no room.
		assert.equal(pinStaples(householdId, 'S1, S2, Salz'), 3);
		assert.throws(() => pinStaples(householdId, 'Pfeffer'), full('staples'));

		rememberStaples(householdId, { bought: [], left: ['Pfeffer', 'S1'] });
		const names = db
			.select({ name: tables.pantryStaples.name })
			.from(tables.pantryStaples)
			.where(eq(tables.pantryStaples.householdId, householdId))
			.all()
			.map((row) => row.name);
		assert.equal(names.length, LIMITS.staples);
		assert.ok(!names.includes('Pfeffer'));
		assert.equal(listStaples(householdId).length, LIMITS.staples);
	});

	it('gets no more expenses or payments', () => {
		const { householdId, owner } = makeHousehold({ housemates: ['Mate'] });
		const [a, b] = listPeople(householdId).map((person) => person.id);
		fill(tables.expenses, LIMITS.expenses, () => ({
			householdId,
			kind: 'payment',
			amountMinor: 1,
			date: TODAY,
			paidById: a,
			splitMode: 'amounts'
		}));
		const input = {
			description: 'Billa',
			category: 'groceries' as const,
			amountMinor: 100,
			date: TODAY,
			paidById: a,
			splitMode: 'equal' as const,
			rows: [{ id: a, input: null }]
		};
		assert.throws(() => createExpense(householdId, owner.id, input, TODAY), full('expenses'));
		assert.throws(
			() =>
				createPayment(
					householdId,
					owner.id,
					{ fromId: a, toId: b, amountMinor: 1, date: TODAY },
					TODAY
				),
			full('expenses')
		);
	});

	it('is nobody else’s problem', () => {
		const { householdId } = makeHousehold();
		const next = makeHousehold();
		fill(tables.shoppingItems, LIMITS.items, (n) => ({ householdId, name: `Item ${n}` }));
		addItem(next.householdId, next.owner.id, { name: 'Milk' });
	});
});

describe('feedback', () => {
	it('is twenty reports a member and day, since each becomes a public issue', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Mate'] });
		const now = new Date('2026-12-16T12:00:00Z');
		for (let n = 0; n < LIMITS.feedbackPerDay; n += 1) {
			submitFeedback(householdId, owner.id, REPORT, now);
		}
		assert.throws(
			() => submitFeedback(householdId, owner.id, REPORT, new Date(now.getTime() + 3_600_000)),
			full('feedbackPerDay')
		);
		submitFeedback(householdId, members[1].id, REPORT, now);
		submitFeedback(householdId, owner.id, REPORT, new Date(now.getTime() + 86_400_001));
	});
});

describe('the answer', () => {
	it('is the one sentence, from every action that adds, under the field it belongs to', async () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, {
			...RECIPE,
			name: 'Suppe',
			ingredientLines: ['1 Karotte']
		});
		const [carrot] = getRecipe(householdId, id)!.ingredients;
		const [person] = listPeople(householdId);
		fill(tables.shoppingItems, LIMITS.items, (n) => ({ householdId, name: `Item ${n}` }));
		fill(tables.stores, LIMITS.lists, (n) => ({ householdId, name: `L${n}`, sortOrder: n }));
		fill(tables.pantryStaples, LIMITS.staples, (n) => ({
			householdId,
			name: `S${n}`,
			nameKey: `s${n}`
		}));
		fill(tables.householdUnits, LIMITS.units, (n) => ({
			householdId,
			word: `Wort${n}`,
			wordKey: `wort${n}`
		}));
		fill(tables.tasks, LIMITS.tasks, (n) => ({
			householdId,
			name: `T${n}`,
			points: 1,
			recurUnit: 'none',
			recurInterval: 1
		}));
		fill(tables.meals, LIMITS.mealsPerDay, (n) => ({
			householdId,
			date: TODAY,
			slot: 'dinner',
			title: `M${n}`
		}));
		fill(tables.expenses, LIMITS.expenses, () => ({
			householdId,
			kind: 'payment',
			amountMinor: 1,
			date: TODAY,
			paidById: person.id,
			splitMode: 'amounts'
		}));
		for (let n = 0; n < LIMITS.feedbackPerDay; n += 1) {
			submitFeedback(householdId, owner.id, REPORT);
		}

		const bill = {
			amount: '1',
			description: 'Billa',
			category: 'groceries',
			splitMode: 'equal',
			paidById: person.id,
			split: JSON.stringify([{ id: person.id, input: null }])
		};
		const pour = { recipeId: id, ingredientId: carrot.id, candidateId: carrot.id };
		const adds: [string, unknown, Record<string, string>, RowLimit, string?][] = [
			['the item sheet', lists.add, { name: 'Milk' }, 'items'],
			['the add field', lists.add, { name: 'Milk', quick: '1' }, 'items'],
			['a recipe', cooking.addToList, pour, 'items'],
			['a list', lists.createList, { name: 'Over' }, 'lists'],
			['a task', tasks.create, { name: 'Over' }, 'tasks'],
			['a dish', cooking.plan, { date: TODAY, title: 'Over' }, 'mealsPerDay'],
			['an expense', expenses.save, bill, 'expenses'],
			['a unit', settings.addUnit, { word: 'Ring' }, 'units', 'unitError'],
			['a staple', settings.addStaple, { name: 'Salz' }, 'staples', 'stapleError'],
			['feedback', settings.sendFeedback, { kind: 'bug', body: 'Hi' }, 'feedbackPerDay']
		];
		const caller = { userId: owner.userId, memberId: owner.id };
		for (const [what, action, form, limit, field = 'error'] of adds) {
			const event = requestAs(caller, { form });
			const outcome = await outcomeOf(() => (action as (e: unknown) => unknown)(event));
			assert.ok(outcome.kind === 'answer' && isActionFailure(outcome.value), what);
			assert.equal(outcome.value.status, 409, what);
			assert.deepEqual(
				outcome.value.data,
				{ [field]: catalog('en').errors.limitReached(LIMITS[limit]) },
				what
			);
		}
	});

	it('says the number in every language', () => {
		for (const locale of LOCALES) assert.match(catalog(locale).errors.limitReached(50), /50/);
	});
});
