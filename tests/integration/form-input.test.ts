/**
 * What a form field does with a value nobody meant (→ DECISIONS #386): a posted
 * value that can't be read is refused with a sentence, never swapped for
 * another, and a missing one is the default. Asked through the actions, since
 * that is where each used to have its own idea.
 */
import assert from 'node:assert/strict';
import { isActionFailure } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, it } from 'vitest';
import { listLedger, listPeople } from '$lib/server/services/expenses';
import { setAway } from '$lib/server/services/away';
import { createTask } from '$lib/server/services/tasks';
import { catalog } from '$lib/i18n';
import { addDays, todayIn } from '$lib/utils/dates';
import { actions as cooking } from '../../src/routes/(app)/cooking/+page.server';
import { actions as expenses } from '../../src/routes/(app)/expenses/+page.server';
import { actions as home } from '../../src/routes/(app)/home/+page.server';
import { actions as settings } from '../../src/routes/(app)/settings/+page.server';
import { actions as shopping } from '../../src/routes/(app)/shopping/+page.server';
import { actions as tasks } from '../../src/routes/(app)/tasks/+page.server';
import { db, makeHousehold, memberRow, tables, type Fixture } from '../helpers/db';
import { requestAs } from '../helpers/request';

const TODAY = todayIn('Europe/Vienna');
const m = catalog('en');

type Value = string | File;
type Actions = Record<string, ((event: never) => unknown) | undefined>;

let house: Fixture;
beforeEach(() => {
	house = makeHousehold({ housemates: ['Bee'] });
});

/** Post `fields`; the refusal's status and sentence, or null when it was taken. */
async function post(actions: Actions, name: string, fields: Record<string, Value>, headers = {}) {
	const event = requestAs({ userId: house.owner.userId, memberId: house.owner.id });
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.set(key, value);
	const request = new Request('http://localhost/', { method: 'POST', body, headers });
	const answer = await actions[name]!({ ...event, request } as never);
	if (!isActionFailure(answer)) return null;
	return { status: answer.status, error: (answer.data as { error?: string } | undefined)?.error };
}

const rowsOf = () =>
	db.select().from(tables.tasks).where(eq(tables.tasks.householdId, house.householdId)).all();
const TASK = {
	name: 'Bins',
	points: '10',
	recurUnit: 'week',
	recurInterval: '1',
	dueDate: TODAY
};
const task = (dueDate = TODAY) =>
	createTask(
		house.householdId,
		house.owner.id,
		{
			name: 'Bins',
			points: 10,
			recurUnit: 'week',
			recurInterval: 1,
			dueDate,
			assigneeMemberId: null,
			rotate: false
		},
		TODAY
	);

describe('a date nobody means', () => {
	it('never ends a holiday, on any of the three screens', async () => {
		const until = addDays(TODAY, 5);
		setAway(house.householdId, house.owner.id, until, TODAY);
		for (const screen of [home, tasks, settings]) {
			for (const typed of ['2027-02-31', 'soon', '9999-12-31', addDays(TODAY, -3)]) {
				assert.equal((await post(screen, 'away', { until: typed }))?.status, 400, typed);
				assert.equal(memberRow(house.owner.id).awayUntil, until);
			}
		}
		// No date is how the switch is turned off.
		assert.equal(await post(home, 'away', { until: '' }), null);
		assert.equal(memberRow(house.owner.id).awayUntil, null);
	});

	it('is not today: a task keeps to a real one, ten years ahead at most', async () => {
		for (const dueDate of ['2026-02-31', '9999-12-31', '1000-01-01', '202-01-01']) {
			const refused = await post(tasks, 'create', { ...TASK, dueDate });
			assert.equal(refused?.status, 400, dueDate);
			assert.match(refused?.error ?? '', /^Pick a date from \w+ \d+, \d{4} to /);
		}
		assert.deepEqual(rowsOf(), []);
		assert.equal(await post(tasks, 'create', { ...TASK, dueDate: addDays(TODAY, 3650) }), null);

		const id = task();
		assert.equal((await post(home, 'snooze', { id, dueDate: '9999-12-31' }))?.status, 400);
		assert.deepEqual(await post(home, 'snooze', { id }), {
			status: 400,
			error: m.errors.tasks.snoozeDate
		});
	});

	it('is fine when it is the task’s own: a chore years overdue can be renamed', async () => {
		const old = addDays(TODAY, -900);
		const id = task(old);
		assert.equal(await post(tasks, 'update', { ...TASK, id, name: 'New', dueDate: old }), null);
		assert.deepEqual(
			rowsOf().map(({ name, dueDate }) => [name, dueDate]),
			[['New', old]]
		);
		const other = addDays(old, 1);
		assert.equal((await post(tasks, 'update', { ...TASK, id, dueDate: other }))?.status, 400);
	});

	it('plans no meal years away', async () => {
		const meal = { date: '9999-12-31', slot: 'dinner', title: 'Pizza' };
		assert.equal((await post(cooking, 'plan', meal))?.status, 400);
		assert.equal(await post(cooking, 'plan', { ...meal, date: addDays(TODAY, 9) }), null);
	});
});

describe('a number that isn’t one', () => {
	it('is refused, not a default', async () => {
		for (const points of ['1,5', '0x10', '1e2', '-3', '1000', 'ten']) {
			assert.deepEqual(await post(tasks, 'create', { ...TASK, points }), {
				status: 400,
				error: m.errors.numberBetween(0, 999, true)
			});
		}
		assert.equal((await post(tasks, 'create', { ...TASK, recurInterval: '0' }))?.status, 400);
		assert.deepEqual(rowsOf(), []);

		const { points: _, ...rest } = TASK;
		assert.equal(await post(tasks, 'create', rest), null);
		assert.equal(rowsOf()[0].points, 10);
	});

	it('reads an amount as it is written, comma or point', async () => {
		for (const quantity of ['0x10', '1e2', '-3']) {
			assert.equal((await post(shopping, 'add', { name: 'Milk', quantity }))?.status, 400);
		}
		assert.equal(await post(shopping, 'add', { name: 'Milk', quantity: '1,5' }), null);
		const [row] = db
			.select()
			.from(tables.shoppingItems)
			.where(eq(tables.shoppingItems.householdId, house.householdId))
			.all();
		assert.equal(row.quantity, 1.5);
	});

	it('never drops the repeat from a repeating expense', async () => {
		const me = listPeople(house.householdId)[0].id;
		const expense = {
			description: 'Rent',
			category: 'groceries',
			amount: '10',
			paidById: me,
			splitMode: 'equal',
			split: JSON.stringify([{ id: me, input: null }]),
			date: TODAY
		};
		for (const interval of ['0', '1000000000', '1,5']) {
			const form = { ...expense, repeat: 'month', interval };
			assert.equal((await post(expenses, 'save', form))?.status, 400, interval);
		}
		assert.equal((await post(expenses, 'save', { ...expense, repeat: 'hourly' }))?.status, 400);
		assert.equal(listLedger(house.householdId).length, 0);
		assert.equal(await post(expenses, 'save', { ...expense, repeat: 'never' }), null);
	});
});

describe('a name', () => {
	const NAMES: [string, Actions, string, (name: Value) => Record<string, Value>][] = [
		['a task', tasks, 'create', (name) => ({ ...TASK, name })],
		['an item', shopping, 'add', (name) => ({ name })],
		['a list', shopping, 'createList', (name) => ({ name })],
		['a guest', expenses, 'addGuest', (name) => ({ name })],
		['the household', settings, 'renameHousehold', (name) => ({ name })],
		['a member', settings, 'profile', (displayName) => ({ displayName, color: house.owner.color })],
		['a meal', cooking, 'plan', (title) => ({ title, date: TODAY })]
	];

	it.each(NAMES)('of %s is something to see', async (_, actions, action, form) => {
		for (const name of ['\u200b\u200b', ' \u202e ', '\u0000', new File(['x'], 'x.txt')]) {
			assert.equal((await post(actions, action, form(name)))?.status, 400, JSON.stringify(name));
		}
		// Twenty of these are twenty characters to a person, and forty to every limit here.
		if (action === 'addGuest') {
			assert.equal((await post(actions, action, form('🦝'.repeat(20))))?.status, 400);
		}
		assert.equal(await post(actions, action, form('Wir 👩‍👩‍👧')), null);
	});

	it('is stored without what nobody can see', async () => {
		await post(tasks, 'create', { ...TASK, name: 'Ta\u200bke\u202e out\u0007' });
		assert.equal(rowsOf()[0].name, 'Take out');
	});
});

it('a report keeps its line breaks, and no more of the browser’s name than it needs', async () => {
	const report = { kind: 'bug', body: 'One\r\n\r\nTwo\u200b' };
	assert.equal(
		await post(settings, 'sendFeedback', report, { 'user-agent': 'x'.repeat(5000) }),
		null
	);
	const row = db.select().from(tables.feedback).get()!;
	assert.equal(row.body, 'One\n\nTwo');
	assert.equal(row.userAgent?.length, 512);
});
