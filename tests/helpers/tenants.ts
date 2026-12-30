/**
 * Two full households for the tests that nobody reaches from one into the other
 * (→ tests/integration/tenancy-services.test.ts, tenancy-routes.test.ts): every table has rows of both, and
 * whatever belongs to a household is found through the schema itself, so a new
 * table is covered, or reported as empty, without anyone listing it here.
 */
import { eq, is } from 'drizzle-orm';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import { saveAiConnection } from '$lib/server/services/ai';
import { startTimer } from '$lib/server/services/cook-timers';
import { deleteExpense, setSplitDefault } from '$lib/server/services/expenses';
import { addGuest, guestShareToken } from '$lib/server/services/expense-guests';
import { submitFeedback } from '$lib/server/services/feedback';
import { joinHousehold } from '$lib/server/services/household';
import { addItem } from '$lib/server/services/shopping';
import { fillTabs } from '$lib/server/services/test-tools';
import { addUnit } from '$lib/server/services/units';
import { pinStaples } from '$lib/server/services/pantry';
import { createRecipe } from '$lib/server/services/recipes';
import { recordSighting } from '$lib/server/services/raccoons';
import { completeTask, createTask, type TaskSnapshot } from '$lib/server/services/tasks';
import { storeRecipePhoto } from '$lib/server/uploads';
import { MEMBER_COLORS } from '$lib/member-colors';
import type { Member } from '$lib/server/db/schema';
import { TAB_KEYS } from '$lib/utils/tabs';
import { addDays, todayIn } from '$lib/utils/dates';
import { db, insertUser, makeHousehold, memberRow, tables } from './db';
import { insertSession } from './request';

/* ── Whose row is it ──────────────────────────────────────────────────────── */

type Row = Record<string, unknown>;

const TABLES = Object.values(tables)
	.filter((value) => is(value, SQLiteTable))
	.map((table) => getTableConfig(table as SQLiteTable));

/** Tables that belong to no household and to nobody in one. */
const NOBODYS: Record<string, string> = {
	verification: 'sign-in codes and set-aside AI keys, looked up by their own identifier'
};

/**
 * The condition that makes a row a household's: its `household_id`, else a
 * foreign key to a row that is one. People reach theirs through `members`.
 */
function ownedBy(table: (typeof TABLES)[number], seen: string[] = []): string | null {
	if (table.name === 'households') return 'id = :household';
	if (table.name === 'user')
		return 'id IN (SELECT user_id FROM members WHERE household_id = :household)';
	if (table.columns.some((column) => column.name === 'household_id'))
		return 'household_id = :household';

	const through = table.foreignKeys.flatMap((key) => {
		const { columns, foreignColumns, foreignTable } = key.reference();
		const parent = getTableConfig(foreignTable);
		if (seen.includes(parent.name)) return [];
		const owned = ownedBy(parent, [...seen, table.name]);
		if (!owned) return [];
		return `${columns[0].name} IN (SELECT ${foreignColumns[0].name} FROM ${parent.name} WHERE ${owned})`;
	});
	return through.length > 0 ? through.join(' OR ') : null;
}

const OWNED = TABLES.filter(({ name }) => !(name in NOBODYS)).map((table) => {
	const where = ownedBy(table);
	if (!where) {
		throw new Error(
			`${table.name} hangs off no household: give it a household_id, or list it in NOBODYS (tests/helpers/tenants.ts) with the reason.`
		);
	}
	return { name: table.name, columns: table.columns.map((column) => column.name), where };
});

/** Every row that is this household's, by table, each as one line of text. */
export type Holdings = Map<string, string[]>;

export function holdingsOf(householdId: string): Holdings {
	return new Map(
		OWNED.map(({ name, where }) => [
			name,
			(
				db.$client
					.prepare(`SELECT * FROM "${name}" WHERE ${where}`)
					.all({ household: householdId }) as Row[]
			)
				.map((row) => JSON.stringify(row))
				.sort()
		])
	);
}

/** What is there now and wasn't before, or the other way round: `table: row`. */
export function changesIn(before: Holdings, after: Holdings): { gone: string[]; added: string[] } {
	const minus = (from: Holdings, other: Holdings) =>
		[...from].flatMap(([table, rows]) => {
			const known = new Set(other.get(table));
			return rows.filter((row) => !known.has(row)).map((row) => `${table}: ${row}`);
		});
	return { gone: minus(before, after), added: minus(after, before) };
}

/* ── A household with something of everything ─────────────────────────────── */

export type Tenant = {
	householdId: string;
	timezone: string;
	/** Whoever asks. The owner, so that no refusal is only about the role. */
	owner: Member;
	/** In every name and text this household has, and nowhere else. */
	mark: string;
	/** One of each thing a form or a service names by id. */
	ids: Record<
		| 'member'
		| 'user'
		| 'session'
		| 'task'
		| 'completion'
		| 'item'
		| 'store'
		| 'checklist'
		| 'unticked'
		| 'recipe'
		| 'ingredient'
		| 'untagged'
		| 'meal'
		| 'expense'
		| 'payment'
		| 'deleted'
		| 'series'
		| 'guest'
		| 'linkless'
		| 'person'
		| 'unit'
		| 'staple'
		| 'timer'
		| 'feedback',
		string
	>;
	imagePath: string;
	/** The push address of the owner's device. */
	endpoint: string;
	snapshot: TaskSnapshot;
};

/** A household on its first day: whatever it is told about anything is somebody else's. */
export function emptyHousehold(): Tenant {
	const { householdId, timezone, owner } = makeHousehold();
	const nothing = new Proxy({} as Tenant['ids'], { get: () => 'nothing' });
	return {
		householdId,
		timezone,
		owner,
		mark: 'Empty',
		imagePath: 'recipes/nothing.webp',
		endpoint: 'nothing',
		snapshot: null as never,
		ids: nothing
	};
}

export function fullHousehold(mark: string, mateColor: string = MEMBER_COLORS[1].value): Tenant {
	const { householdId, timezone, owner, inviteCode } = makeHousehold({ name: 'Household' });
	const userId = insertUser();
	const mate = joinHousehold(userId, inviteCode, {
		displayName: 'Mate',
		color: mateColor
	});
	const today = todayIn(timezone);

	fillTabs(householdId, owner.id, TAB_KEYS);
	const recipe = one('recipes', 'household_id = ?', householdId);
	const imagePath = storeRecipePhoto(Buffer.from('webp'));
	db.$client.prepare('UPDATE recipes SET image_path = ? WHERE id = ?').run(imagePath, recipe);

	deleteExpense(householdId, one('expenses', "household_id = ? AND kind = 'expense'", householdId));

	const guest = addGuest(householdId, 'Guest');
	guestShareToken(householdId, guest);
	const linkless = addGuest(householdId, 'Linkless');
	const untagged = createRecipe(householdId, owner.id, {
		name: 'Untagged',
		timeMinutes: null,
		servings: null,
		ingredientLines: ['1 onion'],
		steps: []
	});
	// On no list, where nothing but the household tells two households' rows apart.
	addItem(householdId, owner.id, { name: 'Glue', quantity: 1, storeId: null });
	addUnit(householdId, owner.id, 'Kübel');
	pinStaples(householdId, 'Olive oil');
	for (const slot of ['primary', 'backup'] as const) {
		saveAiConnection(householdId, owner.id, slot, {
			provider: 'anthropic',
			apiKey: `sk-test-${slot}-${householdId}`,
			model: 'model',
			vision: true
		});
	}
	recordSighting(householdId, owner.id, 'reading', today, `${today}#0`);
	const { id: timer } = startTimer(householdId, owner.userId, {
		label: 'Rice',
		seconds: 3600,
		recipeId: recipe,
		stepIndex: 0,
		replaces: null
	});
	submitFeedback(householdId, owner.id, {
		kind: 'bug',
		body: 'Broken',
		locale: 'en',
		theme: null,
		userAgent: null
	});
	const session = insertSession(owner.userId);
	db.insert(tables.account)
		.values({ id: `account-${householdId}`, accountId: 'google', providerId: 'google', userId })
		.run();
	const endpoint = `https://fcm.googleapis.com/fcm/send/${householdId}`;
	db.insert(tables.pushSubscriptions)
		.values([
			{ userId: owner.userId, endpoint, p256dh: 'key', auth: 'auth' },
			{ userId, endpoint: `${endpoint}-mate`, p256dh: 'key', auth: 'auth' }
		])
		.run();
	fillNotices(householdId, owner.id, mate.id);

	// Last, so that it is the newest completion and still inside its hour.
	const chore = createTask(
		householdId,
		owner.id,
		{
			name: 'Chore',
			points: 10,
			recurUnit: 'week',
			recurInterval: 1,
			dueDate: today,
			assigneeMemberId: mate.id,
			rotate: false
		},
		today
	);
	const done = completeTask(householdId, chore, owner.id, today)!;

	// Split by weight, and the mate back since yesterday from a trip nothing has settled yet.
	const person = one('ledger_people', 'member_id = ?', mate.id);
	setSplitDefault(householdId, 'shares', [{ personId: person, weight: 2 }]);
	db.update(tables.members)
		.set({ awaySince: addDays(today, -9), awayUntil: addDays(today, -1) })
		.where(eq(tables.members.id, mate.id))
		.run();

	markTexts(householdId, mark);
	const checklist = one('stores', "household_id = ? AND kind = 'checklist'", householdId);

	return {
		householdId,
		timezone,
		owner: memberRow(owner.id),
		mark,
		imagePath,
		endpoint,
		snapshot: { ...done.snapshot, name: 'Undone' },
		ids: {
			member: mate.id,
			user: userId,
			session,
			task: chore,
			completion: done.completionId,
			item: one('shopping_items', 'household_id = ? AND checked_at IS NULL', householdId),
			store: one('stores', "household_id = ? AND kind = 'buy'", householdId),
			checklist,
			unticked: one('shopping_items', 'store_id = ? AND checked_at IS NULL', checklist),
			recipe,
			ingredient: one('recipe_ingredients', 'recipe_id = ?', recipe),
			untagged,
			meal: one('meals', 'household_id = ?', householdId),
			expense: one(
				'expenses',
				"household_id = ? AND kind = 'expense' AND deleted_at IS NULL",
				householdId
			),
			deleted: one('expenses', 'household_id = ? AND deleted_at IS NOT NULL', householdId),
			payment: one('expenses', "household_id = ? AND kind = 'payment'", householdId),
			series: one('expense_recurrences', 'household_id = ?', householdId),
			guest,
			linkless,
			person,
			unit: one('household_units', 'household_id = ?', householdId),
			staple: one('pantry_staples', 'household_id = ?', householdId),
			timer,
			feedback: one('feedback', 'household_id = ?', householdId)
		}
	};
}

function one(table: string, where: string, value: string): string {
	const row = db.$client.prepare(`SELECT id FROM ${table} WHERE ${where} ORDER BY id`).get(value);
	if (!row) throw new Error(`the demo data has no ${table} where ${where}`);
	return (row as { id: string }).id;
}

/** What the nightly pushes leave behind; they need a real holiday to run. */
function fillNotices(householdId: string, memberId: string, celebrantId: string): void {
	db.insert(tables.holidayNotices)
		.values({ householdId, memberId, closureDate: '2030-12-25' })
		.run();
	db.insert(tables.birthdayNotices)
		.values({ householdId, memberId, celebrantId, birthdayDate: '2020-12-24' })
		.run();
}

/** Put the mark into everything somebody typed, so it is recognised where it turns up. */
function markTexts(household: string, mark: string): void {
	for (const { name, columns, where } of OWNED) {
		for (const column of columns.filter((one) =>
			/(^|_)(name|text|body|label|description)$/.test(one)
		)) {
			db.$client
				.prepare(`UPDATE "${name}" SET ${column} = ${column} || :mark WHERE ${where}`)
				.run({ mark: ` ${mark}`, household });
		}
	}
}
