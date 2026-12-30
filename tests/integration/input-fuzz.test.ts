/**
 * What happens when a form field gets something it doesn't expect (→ DECISIONS #386)?
 *
 * Finds every `actions` export with `import.meta.glob`, posts one good form to
 * each (from `GOOD` below), records which fields the action reads, then posts
 * the good form again with one field at a time swapped for each of `NASTY`.
 *
 * Fine: a redirect, a 4xx, a normal answer. A problem:
 *   - `crash`   something else was thrown, which SvelteKit answers with a 500
 *   - `slow`    the action held the (single) process for more than `SLOW_MS`
 *   - `leak`    a row of another household changed (their ids as values are
 *               `tenancy-routes.test.ts`'s job)
 *   - `screen`  the value was accepted and a load of this household now throws
 *
 * An action without an entry in `GOOD` fails the test, so a new one can't be
 * forgotten. About 12 seconds (→ docs/TESTING.md); `FUZZ_REPORT=1` with
 * `--silent=false --reporter=verbose` prints every distinct outcome per field.
 */
import { createHash } from 'node:crypto';
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { and, asc, eq, ne } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { MEMBER_COLORS } from '$lib/member-colors';
import { db, tables } from '$lib/server/db';
import { addGuest, guestShareToken } from '$lib/server/services/expense-guests';
import { createExpense, listPeople } from '$lib/server/services/expenses';
import { createRecipe } from '$lib/server/services/recipes';
import { addItem, createStore, listStores } from '$lib/server/services/shopping';
import { completeTask, createTask, skipTask } from '$lib/server/services/tasks';
import { planMeal } from '$lib/server/services/meals';
import { sendTaskReminders } from '$lib/server/services/reminders';
import { sendBirthdayReminders } from '$lib/server/services/birthdays';
import { materializeDue } from '$lib/server/services/expense-recurrences';
import { addUnit } from '$lib/server/services/units';
import { pinStaples } from '$lib/server/services/pantry';
import { addDays, isCalendarDate, todayIn } from '$lib/utils/dates';
import { insertUser, makeHousehold, memberRow, readInviteCode, type Fixture } from '../helpers/db';

// Nothing leaves the machine: no push, no mail, no provider, no page fetch.
vi.mock('$lib/server/push', async (original) => ({
	...(await original<object>()),
	sendToUser: async () => 0,
	sendToMembers: async () => 0,
	sendTestNotification: async () => 0,
	notifyShoppingAdd: () => {}
}));

const SLOW_MS = 200;
const REPORT = !!process.env.FUZZ_REPORT;

type Values = Record<string, unknown>;
type Load = (event: unknown) => unknown;
type Page = { load?: Load; actions?: Record<string, (event: unknown) => unknown> };

const pages = import.meta.glob<Page>('/src/routes/**/+page.server.ts');
const layout = import.meta.glob<{ load: Load }>('/src/routes/(app)/+layout.server.ts');

let home: Fixture;
let other: Fixture;
let theirs: Record<string, string>;
let guest: { id: string; token: string };
let stranger: string;

const today = todayIn('Europe/Vienna');

/* ── Good forms ────────────────────────────────────────────────────────────── */

const store = (f = home) => listStores(f.householdId)[0].id;
const item = (f = home) =>
	addItem(f.householdId, f.owner.id, { name: 'Milk', quantity: 1, unit: null, storeId: null }).id;
const task = (f = home, unit: 'none' | 'week' = 'week') =>
	createTask(
		f.householdId,
		f.owner.id,
		{
			name: 'Bins',
			points: 10,
			recurUnit: unit,
			recurInterval: 1,
			dueDate: today,
			assigneeMemberId: f.owner.id,
			rotate: false,
			keepSchedule: unit === 'week',
			scheduleBy: null
		},
		today
	);
const recipe = (f = home) =>
	createRecipe(
		f.householdId,
		f.owner.id,
		{
			name: 'Soup',
			timeMinutes: 20,
			servings: 2,
			ingredientLines: ['2 onions', '1 l water'],
			steps: [{ text: 'Boil it for 10 minutes.', uses: null, timer: null, section: null }]
		},
		null
	);
const people = (f = home) => listPeople(f.householdId);
const person = (f = home, at = 0) => people(f)[at].id;
const expense = (f = home, repeat: { unit: 'week'; interval: number } | null = null) =>
	createExpense(
		f.householdId,
		f.owner.id,
		{
			description: 'Shop',
			category: 'groceries',
			amountMinor: 1000,
			paidById: person(f),
			splitMode: 'equal',
			rows: [{ id: person(f), input: null }],
			date: today
		},
		today,
		repeat
	);
const series = (f = home) => {
	expense(f, { unit: 'week', interval: 1 });
	return db
		.select({ id: tables.expenseRecurrences.id })
		.from(tables.expenseRecurrences)
		.where(eq(tables.expenseRecurrences.householdId, f.householdId))
		.all()
		.at(-1)!.id;
};
const meal = (f = home) => {
	// One day holds only so many (→ `server/limits.ts`).
	db.delete(tables.meals).where(eq(tables.meals.householdId, f.householdId)).run();
	planMeal(f.householdId, f.owner.id, {
		date: today,
		slot: 'dinner',
		mealId: null,
		recipeId: null,
		title: 'Pizza',
		cookMemberId: null,
		addIngredients: false
	});
	return db
		.select({ id: tables.meals.id })
		.from(tables.meals)
		.where(eq(tables.meals.householdId, f.householdId))
		.all()
		.at(-1)!.id;
};
const done = () => {
	const completion = completeTask(home.householdId, task(home, 'none'), home.owner.id, today)!;
	return {
		completionId: completion.completionId,
		snapshot: JSON.stringify(completion.snapshot)
	};
};
const taskForm = (): Values => ({
	name: 'Bins',
	points: '10',
	recurUnit: 'month',
	recurInterval: '1',
	dueDate: today,
	assigneeMemberId: home.owner.id,
	rotate: 'on',
	keepSchedule: 'on',
	scheduleBy: 'weekday'
});
const splitOf = (input: number | null) => JSON.stringify(people().map(({ id }) => ({ id, input })));
const template = (): Values => ({
	description: 'Shop',
	category: 'groceries',
	amount: '12,50',
	paidById: person(),
	splitMode: 'shares',
	split: splitOf(1)
});
const expenseActions: Record<string, () => Values> = {
	save: () => ({ ...template(), id: expense(), date: today, repeat: 'month', interval: '1' }),
	pay: () => ({ fromId: person(home, 1), toId: person(), amount: '5', date: today, id: '' }),
	delete: () => ({ id: expense() }),
	restore: () => ({ id: expense() }),
	remind: () => ({ personId: person(home, 1) }),
	splitDefault: () => ({
		mode: 'shares',
		// Members only: a default is about the expenses to come.
		split: JSON.stringify([0, 1].map((at) => ({ id: person(home, at), input: 1 })))
	}),
	currency: () => ({ currency: 'EUR' }),
	addGuest: () => {
		// Ten guests at most, and no two of a name: only the fixture's stays.
		db.delete(tables.ledgerPeople)
			.where(
				and(
					eq(tables.ledgerPeople.householdId, home.householdId),
					eq(tables.ledgerPeople.kind, 'guest'),
					ne(tables.ledgerPeople.id, guest.id)
				)
			)
			.run();
		return { name: 'Fuzz guest' };
	},
	updateGuest: () => ({ guestId: guest.id, name: 'Gast', includeInNew: 'on' }),
	guestLink: () => ({ guestId: guest.id }),
	renewGuestLink: () => ({ guestId: guest.id }),
	removeGuest: () => ({ guestId: 'gone' }),
	saveSeries: () => ({
		...template(),
		id: series(),
		unit: 'month',
		interval: '1',
		nextDate: addDays(today, 7)
	}),
	stop: () => ({ id: series() })
};
const listActions: Record<string, () => Values> = {
	add: () => ({
		quick: '1',
		name: '2 l milk',
		quantity: '2',
		unit: 'l',
		storeId: store(),
		literal: '1'
	}),
	update: () => ({ id: item(), name: 'Milk', quantity: '2', unit: 'l', storeId: store() }),
	toggle: () => ({ id: item(), checked: 'true' }),
	delete: () => ({ id: item() }),
	reorder: () => ({ storeId: store(), ids: `${item()},${item()}` }),
	createList: () => ({ name: 'Garden', kind: 'buy', icon: 'cart' }),
	editList: () => ({ id: store(), name: 'Grocery', kind: 'buy', icon: 'cart' }),
	deleteList: () => ({
		id: createStore(home.householdId, 'Gone', null, 'buy').id
	}),
	resetList: () => ({ id: createStore(home.householdId, 'Packing', null, 'checklist').id }),
	undoReset: () => {
		const id = createStore(home.householdId, 'Packing', null, 'checklist').id;
		return { id, ticks: JSON.stringify([{ id: item(), checkedAt: Date.now(), by: null }]) };
	},
	holidayNotice: () => ({ closureDate: today, answer: 'dismiss' })
};
const mealActions: Record<string, () => Values> = {
	plan: () => ({
		date: today,
		slot: 'lunch',
		mealId: '',
		recipeId: '',
		title: 'Pizza',
		cookMemberId: home.owner.id,
		addIngredients: 'on'
	}),
	addToList: () => {
		const recipeId = recipe();
		const ids = db
			.select({ id: tables.recipeIngredients.id })
			.from(tables.recipeIngredients)
			.where(eq(tables.recipeIngredients.recipeId, recipeId))
			.all()
			.map(({ id }) => id);
		return { recipeId, ingredientId: ids, candidateId: ids, cookingFor: '4' };
	},
	remove: () => ({ mealId: meal() })
};
const recipeForm = (): Values => ({
	name: 'Soup',
	sourceUrl: 'https://example.test/soup',
	timeMinutes: '20',
	servings: '2',
	ingredientName: ['Onion', 'Water'],
	ingredientQuantity: ['2', '1,5'],
	ingredientUnit: ['', 'l'],
	ingredientNote: ['', ''],
	ingredientSection: ['', ''],
	step: ['Boil it.'],
	stepUses: ['[{"ingredient":0,"quantity":1,"phrase":null,"amountPhrase":null}]'],
	stepTimer: ['{"seconds":600,"label":"Soup"}'],
	stepSection: [''],
	tag: ['meal:dinner'],
	diet: 'vegan',
	removePhoto: '0',
	importedPhoto: ''
});
const typedRecipe = (): Values => {
	const { ingredientName, ingredientQuantity, ingredientUnit, ...rest } = recipeForm();
	void [ingredientName, ingredientQuantity, ingredientUnit];
	return { ...rest, ingredient: ['2 onions', '1 l water'] };
};
const doneActions: Record<string, () => Values> = {
	complete: () => ({ id: task(), creditMemberId: home.owner.id }),
	doers: () => ({ ...done(), memberId: home.members.map(({ id }) => id) }),
	undo: done,
	snooze: () => ({ id: task(), dueDate: addDays(today, 1) }),
	away: () => ({ until: addDays(today, 3) })
};

/** `null`: not fuzzed, with the reason. */
const GOOD: Record<string, (() => Values) | string> = {
	...entries('(app)/tasks', {
		...doneActions,
		create: taskForm,
		update: () => ({ ...taskForm(), id: task() }),
		delete: () => ({ id: task() }),
		skip: () => ({ id: task() }),
		reassign: () => ({ id: task(), assigneeMemberId: home.owner.id })
	}),
	...entries('(app)/home', {
		...doneActions,
		holidayNotice: listActions.holidayNotice,
		woke: () => ({})
	}),
	...entries('(app)/shopping', listActions),
	...entries('(app)/shopping/[listId]', listActions),
	...entries('(app)/shopping/stores', {
		...listActions,
		move: () => ({ id: store(), direction: 'up' })
	}),
	...entries('(app)/expenses', expenseActions),
	...entries('(app)/expenses/[id]', expenseActions),
	...entries('(app)/expenses/history', expenseActions),
	...entries('(app)/expenses/recurring', expenseActions),
	...entries('(app)/cooking', mealActions),
	...entries('(app)/cooking/recipes', mealActions),
	...entries('(app)/cooking/recipes/[id]', {
		...mealActions,
		favourite: () => ({ favourite: '1' }),
		duplicate: () => ({}),
		tidy: () => ({}),
		delete: 'has no fields'
	}),
	...entries('(app)/cooking/recipes/new', { default: recipeForm, save: recipeForm }),
	...entries('(app)/cooking/recipes/[id]/edit', { default: typedRecipe, save: typedRecipe }),
	...entries('(app)/cooking/recipes/[id]/tidy', { default: recipeForm, save: recipeForm }),
	...entries('(app)/cooking/recipes/import', {
		save: recipeForm,
		// A blocked address: refused before anything is fetched.
		fetch: () => ({ url: 'http://127.0.0.1/', instructions: 'tofu' }),
		extractText: () => ({ text: 'Soup', instructions: 'tofu' }),
		extractPhotos: () => ({ photos: 'x', instructions: 'tofu' })
	}),
	...entries('(app)/cooking/recipes/sort', {
		next: () => ({ recipeId: recipe(), total: '3', tag: ['meal:dinner'], diet: 'vegan' }),
		suggest: () => ({})
	}),
	...entries('(app)/settings', {
		...expenseActions,
		profile: () => ({
			displayName: 'Owner',
			color: MEMBER_COLORS[0].value,
			birthdayDay: '29',
			birthdayMonth: '2'
		}),
		notify: () => ({ pref: 'notifyTaskReminders', enabled: 'on' }),
		language: () => ({ locale: 'de' }),
		theme: () => ({ theme: 'dark' }),
		away: doneActions.away,
		feature: () => ({ tab: 'cooking', on: '1' }),
		tabOrder: () => ({ tab: ['tasks', 'shopping'] }),
		renameHousehold: () => ({ name: 'Home' }),
		saveAiConnection: () => ({
			slot: 'primary',
			provider: 'gemini',
			key: 'k'.repeat(30),
			model: 'gemini-flash',
			vision: '1'
		}),
		removeAiConnection: () => ({ slot: 'backup' }),
		addUnit: () => ({ word: 'Zwick' }),
		removeUnit: () => ({ id: 'gone' }),
		addStaple: () => ({ name: 'Salz, Öl' }),
		removeStaple: () => ({ id: 'gone' }),
		saveAiInstructions: () => ({ instructions: 'no meat' }),
		sendFeedback: () => ({ kind: 'bug', body: 'It broke.' }),
		testNotification: () => ({}),
		enterAdmin: () => ({}),
		leaveAdmin: () => ({}),
		aiModels: 'asks a provider',
		testAiConnection: 'asks a provider',
		leave: 'destroys the fixture; `mode` is compared with one word',
		fillTestData: 'behind requireTestTools',
		emptyTestData: 'behind requireTestTools',
		startOver: 'behind requireTestTools'
	}),
	...entries('(app)/settings/members', {
		makeOwner: () => ({ memberId: 'gone' }),
		remove: () => ({ memberId: 'gone' }),
		newInvite: () => ({}),
		revokeInvite: 'has no fields, and the invite is needed below'
	}),
	...entries('onboarding', { default: () => ({ choice: 'join' }) }),
	...entries('onboarding/create', {
		default: () => ({
			householdName: 'New',
			displayName: 'Me',
			color: MEMBER_COLORS[0].value,
			timezone: 'Europe/Vienna'
		})
	}),
	...entries('onboarding/join', {
		verify: () => ({ code: readInviteCode(home.householdId) }),
		join: () => ({
			code: readInviteCode(home.householdId),
			displayName: 'New',
			color: MEMBER_COLORS[7].value
		})
	}),
	...entries('onboarding/tabs', {
		default: () => ({ tab: ['shopping', 'cooking', 'tasks', 'expenses'] })
	}),
	...entries('onboarding/notifications', {
		default: () => ({ shown: ['notifyTaskReminders'], notifyTaskReminders: 'on' })
	}),
	...entries('j/[code]', { default: () => ({}) }),
	...entries('dev/kit', { away: 'a development page', notify: 'a development page' })
};

function entries(route: string, actions: Record<string, (() => Values) | string>) {
	return Object.fromEntries(
		Object.entries(actions).map(([name, form]) => [`${route}?${name}`, form])
	);
}

/* ── Nasty values ──────────────────────────────────────────────────────────── */

const ids = (n: number) => Array.from({ length: n }, () => crypto.randomUUID());

/** Built once per field: some name the other household's rows. */
function nasty(field: string, good: unknown): Record<string, unknown> {
	const first = Array.isArray(good) ? good[0] : good;
	const values: Record<string, unknown> = {
		missing: undefined,
		empty: '',
		blank: ' \t\u00a0 ',
		twice: [first ?? '', 'second'],
		file: new File(['x'], 'x.txt', { type: 'text/plain' }),
		nul: 'a\u0000b',
		control: 'a\u0007\u001b[2Jb',
		invisible: '\u200b\u200b',
		rtl: 'a\u202egnp.exe',
		'long 50k': `1${'a'.repeat(50_000)}1`,
		'spaces 50k': `1${' '.repeat(50_000)}x`,
		'digits 50k': '9'.repeat(50_000),
		'commas 50k': ','.repeat(50_000),
		'many names': ids(20_000).join(','),
		'100k values': Array.from({ length: 100_000 }, (_, i) => `v${i}`),
		NaN: 'NaN',
		Infinity: 'Infinity',
		'1e308': '1e308',
		negative: '-1',
		'minus zero': '-0',
		decimals: '0.12345678901234567890',
		comma: '1,5',
		point: '1.5',
		hex: '0x10',
		unsafe: '9007199254740993',
		proto: '__proto__',
		constructor: 'constructor',
		'31 Feb': '2026-02-31',
		'zero date': '0000-00-00',
		'year 1000': '1000-01-01',
		'year 9999': '9999-12-31',
		'year 99999': '99999-01-01',
		'unknown id': crypto.randomUUID(),
		'json null': 'null',
		'json object': '{}',
		'json [null]': '[null]',
		'json broken': '[{',
		'json deep': '['.repeat(100_000),
		'json 40k rows': JSON.stringify(
			ids(40_000).map((id) => ({ id, input: 1, checkedAt: 1, by: null }))
		),
		'json nested row': JSON.stringify([{ id: { a: 1 }, input: { b: 2 }, checkedAt: [] }]),
		'json same row twice': JSON.stringify([
			{ id: people()[0].id, input: 1 },
			{ id: people()[0].id, input: 1 }
		]),
		'json odd inputs': JSON.stringify(
			people().map(({ id }, i) => ({ id, input: [1e308, -1, 0, 0.5][i % 4] }))
		)
	};
	if (field === 'snapshot') Object.assign(values, nastySnapshots());
	return values;
}

function nastySnapshots(): Record<string, () => Values> {
	const change = (over: object) => () => {
		const form = done();
		return { ...form, snapshot: JSON.stringify({ ...JSON.parse(form.snapshot), ...over }) };
	};
	return {
		'snapshot created far': change({ createdAt: 1e20 }),
		'snapshot created NaN': change({ createdAt: null }),
		'snapshot reminded far': change({ dueReminderSentAt: 1e300 }),
		'snapshot id taken': change({ id: theirs.task }),
		'snapshot id empty': change({ id: '' }),
		'snapshot id long': change({ id: 'x'.repeat(100_000) }),
		'snapshot name blank': change({ name: '  ' }),
		'snapshot no date': change({ recurUnit: 'week', dueDate: null }),
		'snapshot points': change({ points: -1e300, recurInterval: 1e300 }),
		'snapshot surrogate': change({ name: 'a\ud800' })
	};
}

/* ── Running ───────────────────────────────────────────────────────────────── */

function formOf(values: Values): FormData {
	const form = new FormData();
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined) continue;
		for (const one of Array.isArray(value) ? value : [value]) form.append(key, one);
	}
	return form;
}

function eventFor(
	route: string,
	options: { form?: FormData; memberId?: string | null; url?: string; params?: object } = {}
) {
	const member = options.memberId === null ? null : memberRow(options.memberId ?? home.owner.id);
	const userId = member?.userId ?? stranger;
	const user = db.select().from(tables.user).where(eq(tables.user.id, userId)).get()!;
	const event = {
		locals: { user, member, locale: 'en', theme: null },
		route: { id: `/${route}` },
		params: options.params ?? {},
		url: new URL(options.url ?? `http://localhost/${route}`),
		request: {
			formData: async () => options.form,
			headers: new Headers(),
			signal: new AbortController().signal
		},
		cookies: { get: () => undefined, getAll: () => [], set() {}, delete() {} },
		depends() {},
		setHeaders() {},
		untrack: (fn: () => unknown) => fn(),
		// A new address each time, or wrong invite codes run into their limit.
		getClientAddress: () => `10.0.${(calls >> 8) & 255}.${calls++ & 255}`,
		parent: async () => (await layout['/src/routes/(app)/+layout.server.ts']()).load(event)
	};
	return event;
}

type Outcome = { kind: 'ok' | 'refused' | 'redirect' | 'crash'; text: string; ms: number };

async function attempt(run: () => unknown): Promise<Outcome> {
	const start = performance.now();
	try {
		const answer = (await run()) as { status?: number; data?: unknown } | undefined;
		const ms = performance.now() - start;
		if (typeof answer?.status === 'number' && 'data' in answer) {
			return { kind: 'refused', text: String(answer.status), ms };
		}
		return { kind: 'ok', text: 'ok', ms };
	} catch (cause) {
		const ms = performance.now() - start;
		if (isRedirect(cause)) return { kind: 'redirect', text: `${cause.status}`, ms };
		if (isHttpError(cause) && cause.status < 500) {
			return { kind: 'refused', text: String(cause.status), ms };
		}
		const error = cause as Error;
		return { kind: 'crash', text: `${error.name}: ${error.message}`.slice(0, 120), ms };
	}
}

/** Everything the other household owns, as one hash. */
function otherRows(): string {
	const id = other.householdId;
	const hash = createHash('sha1');
	for (const table of [
		tables.members,
		tables.stores,
		tables.shoppingItems,
		tables.recipes,
		tables.meals,
		tables.tasks,
		tables.taskCompletions,
		tables.expenses,
		tables.expenseRecurrences,
		tables.ledgerPeople
	]) {
		hash.update(
			JSON.stringify(
				db.select().from(table).where(eq(table.householdId, id)).orderBy(asc(table.id)).all()
			)
		);
	}
	return hash.digest('hex');
}

const SCREENS: [route: string, params: () => object][] = [
	['(app)/home', () => ({})],
	['(app)/tasks', () => ({})],
	['(app)/tasks/history', () => ({})],
	['(app)/tasks/history/all', () => ({})],
	['(app)/shopping', () => ({})],
	['(app)/shopping/stores', () => ({})],
	['(app)/cooking', () => ({})],
	['(app)/cooking/recipes', () => ({})],
	['(app)/expenses', () => ({})],
	['(app)/expenses/history', () => ({})],
	['(app)/expenses/recurring', () => ({})],
	['(app)/settings', () => ({})],
	['(app)/settings/members', () => ({})],
	['g/[token]', () => ({ token: guest.token })]
];

/** Slow every time, not once because the machine was busy. */
async function slow(first: Outcome, again: () => Promise<Outcome>): Promise<boolean> {
	return first.ms > SLOW_MS && (await again()).ms > SLOW_MS && (await again()).ms > SLOW_MS;
}

async function brokenScreens(): Promise<string[]> {
	const broken: string[] = [];
	for (const [route, params] of SCREENS) {
		const { load } = await pages[`/src/routes/${route}/+page.server.ts`]();
		const read = () => attempt(() => load!(eventFor(route, { params: params() })));
		const seen = await read();
		if (seen.kind === 'crash') broken.push(`${route}: ${seen.text}`);
		if (await slow(seen, read)) broken.push(`${route}: ${Math.round(seen.ms)} ms`);
	}
	broken.push(...(await moveOn()));
	return broken;
}

/** What the household does next: every task is skipped once, the sweeps run. */
async function moveOn(): Promise<string[]> {
	const broken: string[] = [];
	const dueDates = () =>
		db
			.select({ id: tables.tasks.id, dueDate: tables.tasks.dueDate })
			.from(tables.tasks)
			.where(eq(tables.tasks.householdId, home.householdId))
			.all();
	const steps: [string, () => unknown][] = [
		...dueDates().map(({ id }): [string, () => unknown] => [
			'skip a task',
			() => skipTask(home.householdId, id, home.owner.id, today)
		]),
		['task reminders', () => sendTaskReminders(home.householdId, today)],
		['birthdays', () => sendBirthdayReminders(home.householdId, home.timezone, today)],
		['recurring expenses', () => materializeDue(home.householdId, today)]
	];
	for (const [name, step] of steps) {
		const seen = await attempt(step);
		if (seen.kind === 'crash') broken.push(`${name}: ${seen.text}`);
		if (await slow(seen, () => attempt(step))) broken.push(`${name}: ${Math.round(seen.ms)} ms`);
	}
	for (const { dueDate } of dueDates()) {
		if (dueDate !== null && !isCalendarDate(dueDate)) broken.push(`a task is due ${dueDate}`);
	}
	return broken;
}

/** Put the household back, so one accepted value doesn't colour the next. */
function reset() {
	for (const table of [
		tables.shoppingItems,
		tables.shoppingSuggestions,
		tables.pantryStaples,
		tables.householdUnits,
		tables.recipes,
		tables.meals,
		tables.taskCompletions,
		tables.tasks,
		tables.expenses,
		tables.expenseRecurrences,
		tables.feedback
	]) {
		db.delete(table).where(eq(table.householdId, home.householdId)).run();
	}
	for (const extra of listStores(home.householdId).slice(3)) {
		db.delete(tables.stores).where(eq(tables.stores.id, extra.id)).run();
	}
	db.update(tables.members)
		.set({ awayUntil: null, displayName: 'Owner' })
		.where(eq(tables.members.id, home.owner.id))
		.run();
	db.update(tables.households)
		.set({ tabsOff: [], splitDefaultMode: 'equal' })
		.where(eq(tables.households.id, home.householdId))
		.run();
}

const report: string[] = [];
let calls = 0;

/** Actions whose good form is still turned away here: no provider, no admin, nobody to remove. */
const REFUSES = new Set([
	'fetch',
	'extractText',
	'extractPhotos',
	'suggest',
	'tidy',
	'enterAdmin',
	'makeOwner',
	'remove',
	'removeGuest'
]);

beforeAll(() => {
	home = makeHousehold({ housemates: ['Bee'] });
	other = makeHousehold({ name: 'Next door', housemates: ['Cat'] });
	stranger = insertUser('Stranger');
	const id = addGuest(home.householdId, 'Gast');
	guest = { id, token: guestShareToken(home.householdId, id) };
	addUnit(other.householdId, null, 'Schupfer');
	pinStaples(other.householdId, 'Salz');
	theirs = {
		member: other.owner.id,
		store: store(other),
		item: item(other),
		task: task(other),
		recipe: recipe(other),
		meal: meal(other),
		person: person(other),
		expense: expense(other),
		series: series(other)
	};
});

afterAll(() => {
	if (REPORT) console.log(report.join('\n'));
});

/** Actions already fuzzed: several screens mount the same handler. */
const seenActions = new Set<unknown>();

const byRoute = Object.entries(pages).map(
	([path, load]) =>
		[path.replace('/src/routes/', '').replace(/\/?\+page\.server\.ts$/, ''), load] as const
);

it.each(byRoute)('%s', { timeout: 120_000 }, async (route, load) => {
	const { actions } = await load();
	const found: string[] = [];

	for (const [name, action] of Object.entries(actions ?? {})) {
		const key = `${route}?${name}`;
		const good = GOOD[key];
		if (good === undefined) {
			found.push(`${key}: no entry in GOOD`);
			continue;
		}
		if (typeof good === 'string' || seenActions.has(action)) continue;
		seenActions.add(action);

		const joining = route.startsWith('onboarding/create') || route.startsWith('onboarding/join');
		const call = (values: Values) => {
			const params = route.includes('/[id]')
				? { id: route.includes('recipes') ? recipe() : expense() }
				: route.includes('[code]')
					? { code: readInviteCode(home.householdId) }
					: {};
			const memberId = joining ? null : undefined;
			return attempt(() => action(eventFor(route, { form: formOf(values), params, memberId })));
		};
		const leaveAgain = () => {
			if (joining) db.delete(tables.members).where(eq(tables.members.userId, stranger)).run();
		};

		const usual = await call(good());
		leaveAgain();
		if (usual.kind === 'crash') found.push(`${key}: the good form crashed: ${usual.text}`);
		if (usual.kind === 'refused' && !REFUSES.has(name)) {
			found.push(`${key}: the good form was refused with ${usual.text}, so \`GOOD\` needs a look`);
		}
		if (REPORT) report.push(`${key} good → ${usual.kind} ${usual.text}`);

		for (const field of Object.keys(good())) {
			const outcomes = new Map<string, string[]>();
			const before = otherRows();
			const accepted: [label: string, values: () => Values][] = [];
			for (const [label, value] of Object.entries(nasty(field, good()[field]))) {
				const values = () =>
					typeof value === 'function' ? (value as () => Values)() : { ...good(), [field]: value };
				const seen = await call(values());
				const where = `${key} ${field}=${label}`;
				if (seen.kind === 'crash') found.push(`crash  ${where}: ${seen.text}`);
				if (await slow(seen, () => call(values())))
					found.push(`slow   ${where}: ${Math.round(seen.ms)} ms`);
				if (seen.kind === 'ok' || seen.kind === 'redirect') accepted.push([label, values]);
				const outcome = `${seen.kind} ${seen.text}`.slice(0, 40);
				outcomes.set(outcome, [...(outcomes.get(outcome) ?? []), label]);
				leaveAgain();
			}
			if (otherRows() !== before) found.push(`leak   ${key} ${field}`);
			// The screens are read once for all of a field's accepted values; only when
			// something broke is each value tried alone, to name it.
			const broken = accepted.length > 0 && (await brokenScreens()).length > 0;
			reset();
			for (const [label, values] of broken ? accepted : []) {
				await call(values());
				leaveAgain();
				for (const screen of await brokenScreens()) {
					found.push(`screen ${key} ${field}=${label} → ${screen}`);
				}
				reset();
			}
			if (REPORT) {
				report.push(`${key} ${field}`);
				for (const [outcome, labels] of outcomes)
					report.push(`    ${outcome}: ${labels.join(' · ')}`);
			}
		}
	}

	expect(found).toEqual([]);
});
