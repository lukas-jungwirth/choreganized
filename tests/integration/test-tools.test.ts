/**
 * Test data and starting over (→ services/test-tools.ts, SPEC §12): what goes,
 * what stays, and that the household next door never notices.
 */
import assert from 'node:assert/strict';
import { eq, getTableColumns, getTableName, is, like } from 'drizzle-orm';
import { SQLiteTable, type SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { describe, it } from 'vitest';
import { ID_MAX } from '$lib/server/form';
import { getAiConnections } from '$lib/server/services/ai';
import { createHousehold, removeMember } from '$lib/server/services/household';
import { bringBackAiKeys, emptyTabs, fillTabs, startOver } from '$lib/server/services/test-tools';
import { tabContents } from '$lib/server/services/tabs';
import { MEMBER_COLORS } from '$lib/member-colors';
import { TAB_KEYS } from '$lib/utils/tabs';
import { db, insertUser, makeHousehold, memberRow, tables, type Fixture } from '../helpers/db';

const LISTS = ['Grocery', 'Drugstore', 'Hardware store'];

/** Rows per table that belong to this household, for every table that names one. */
function rowCounts(householdId: string): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const table of Object.values(tables)) {
		if (!is(table, SQLiteTable)) continue;
		const column = (getTableColumns(table) as Record<string, SQLiteColumn>).householdId;
		if (!column) continue;
		counts[getTableName(table)] = db
			.select()
			.from(table)
			.where(eq(column, householdId))
			.all().length;
	}
	return counts;
}

/** Something of the household's own behind every tab, a guest and a split default included. */
function addOwnThings({ householdId, owner }: Fixture): void {
	db.insert(tables.shoppingItems).values({ householdId, name: 'My milk' }).run();
	db.insert(tables.recipes).values({ householdId, name: 'My soup', servings: 2 }).run();
	db.insert(tables.pantryStaples)
		.values({ householdId, name: 'My salt', nameKey: 'my salt' })
		.run();
	db.insert(tables.householdUnits).values({ householdId, word: 'Ring', wordKey: 'ring' }).run();
	db.insert(tables.cookTimers)
		.values({ householdId, userId: owner.userId, label: 'Soup', endsAt: new Date() })
		.run();
	db.insert(tables.tasks).values({ householdId, name: 'My chore', points: 5 }).run();
	const guest = db
		.insert(tables.ledgerPeople)
		.values({ householdId, kind: 'guest', name: 'Jonas', color: '#5C7FA3', defaultWeight: 50 })
		.returning()
		.get();
	db.update(tables.ledgerPeople)
		.set({ defaultWeight: 50 })
		.where(eq(tables.ledgerPeople.memberId, owner.id))
		.run();
	db.update(tables.households)
		.set({ splitDefaultMode: 'percent' })
		.where(eq(tables.households.id, householdId))
		.run();
	db.insert(tables.expenses)
		.values({
			householdId,
			kind: 'expense',
			description: 'My tickets',
			amountMinor: 1000,
			date: '2026-12-01',
			paidById: guest.id,
			splitMode: 'equal'
		})
		.run();
}

const names = (table: 'recipes' | 'tasks', householdId: string) =>
	db
		.select({ name: tables[table].name })
		.from(tables[table])
		.where(eq(tables[table].householdId, householdId))
		.all()
		.map(({ name }) => name);

describe('fillTabs', () => {
	it('replaces one tab and leaves the others as they were', () => {
		const house = makeHousehold({ housemates: ['Mia'] });
		addOwnThings(house);
		const before = tabContents(house.householdId);

		fillTabs(house.householdId, house.owner.id, ['cooking']);

		const recipes = names('recipes', house.householdId);
		assert.ok(recipes.includes('Lasagne'));
		assert.ok(!recipes.includes('My soup'), 'replaced, not added to');
		const after = tabContents(house.householdId);
		assert.deepEqual({ ...after, cooking: 0 }, { ...before, cooking: 0 });
	});

	it('works for each tab on its own, and twice in a row', () => {
		for (const tab of TAB_KEYS) {
			const house = makeHousehold({ housemates: ['Mia'] });
			fillTabs(house.householdId, house.owner.id, [tab]);
			const once = rowCounts(house.householdId);
			assert.ok(tabContents(house.householdId)[tab] > 0, tab);

			fillTabs(house.householdId, house.owner.id, [tab]);
			assert.deepEqual(rowCounts(house.householdId), once, tab);
			assert.equal(once.members, 2, 'Mia is housemate enough');
		}
	});

	it('gives every row an id a form can post back', () => {
		const house = makeHousehold({ housemates: ['Bee'] });
		fillTabs(house.householdId, house.owner.id, TAB_KEYS);
		for (const table of Object.values(tables)) {
			if (!is(table, SQLiteTable) || !('id' in getTableColumns(table))) continue;
			const { id } = getTableColumns(table) as { id: SQLiteColumn };
			for (const row of db.select({ id }).from(table).all()) {
				assert.ok(String(row.id).length <= ID_MAX, `${getTableName(table)} ${row.id}`);
			}
		}
	});

	it('gives someone living alone the demo housemate, in a colour of their own', () => {
		// The owner wears the second colour, the one the demo housemate usually has.
		const owner = createHousehold(insertUser('Solo'), {
			householdName: 'Solo',
			displayName: 'Solo',
			color: MEMBER_COLORS[1].value,
			timezone: 'Europe/Vienna',
			storeNames: LISTS
		});
		fillTabs(owner.householdId, owner.id, ['expenses']);

		const roster = () =>
			db
				.select()
				.from(tables.members)
				.where(eq(tables.members.householdId, owner.householdId))
				.all();
		assert.equal(roster().length, 2);
		assert.equal(new Set(roster().map(({ color }) => color)).size, 2);

		// Removed and filled again, they are back, with a person to split with.
		const stub = roster().find(({ id }) => id !== owner.id)!;
		removeMember(owner.householdId, owner.id, stub.id);
		fillTabs(owner.householdId, owner.id, ['shopping']);
		const people = db
			.select()
			.from(tables.ledgerPeople)
			.where(eq(tables.ledgerPeople.householdId, owner.householdId))
			.all();
		assert.deepEqual(
			people.map(({ memberId }) => memberId).sort(),
			roster()
				.map(({ id }) => id)
				.sort()
		);
	});
});

describe('emptyTabs', () => {
	it('all four leave the household as onboarding made it', () => {
		const house = makeHousehold({ housemates: ['Mia'], storeNames: LISTS });
		const fresh = rowCounts(house.householdId);
		fillTabs(house.householdId, house.owner.id, TAB_KEYS);
		addOwnThings(house);

		emptyTabs(house.householdId, TAB_KEYS, LISTS);

		assert.deepEqual(rowCounts(house.householdId), fresh);
		const household = db
			.select()
			.from(tables.households)
			.where(eq(tables.households.id, house.householdId))
			.get();
		assert.equal(household?.splitDefaultMode, 'equal');
		const weights = db
			.select({ weight: tables.ledgerPeople.defaultWeight })
			.from(tables.ledgerPeople)
			.where(eq(tables.ledgerPeople.householdId, house.householdId))
			.all();
		assert.ok(weights.every(({ weight }) => weight === null));
	});

	it('one tab empties only that one, in this household only', () => {
		const house = makeHousehold({ housemates: ['Mia'] });
		const neighbours = makeHousehold({ housemates: ['Tom'] });
		for (const { householdId, owner } of [house, neighbours]) {
			fillTabs(householdId, owner.id, TAB_KEYS);
		}
		const before = tabContents(house.householdId);
		const nextDoor = rowCounts(neighbours.householdId);

		emptyTabs(house.householdId, ['tasks'], LISTS);

		assert.deepEqual(tabContents(house.householdId), { ...before, tasks: 0 });
		assert.deepEqual(rowCounts(neighbours.householdId), nextDoor);
	});
});

describe('startOver', () => {
	const newHome = (userId: string) =>
		createHousehold(userId, {
			householdName: 'Again',
			displayName: 'Again',
			color: MEMBER_COLORS[0].value,
			timezone: 'Europe/Vienna',
			storeNames: LISTS
		});

	function addKeys(householdId: string): void {
		db.insert(tables.aiConnections)
			.values([
				{ householdId, slot: 'primary', provider: 'gemini', apiKey: 'key-one', model: 'flash' },
				{
					householdId,
					slot: 'backup',
					provider: 'anthropic',
					apiKey: 'key-two',
					model: 'haiku',
					vision: true
				}
			])
			.run();
	}

	it('deletes the household for everyone in it, and nobody’s account', () => {
		const house = makeHousehold({ housemates: ['Mia'] });
		const neighbours = makeHousehold();
		const nextDoor = rowCounts(neighbours.householdId);
		fillTabs(house.householdId, house.owner.id, TAB_KEYS);

		startOver(house.householdId, house.owner.userId);

		assert.ok(Object.values(rowCounts(house.householdId)).every((count) => count === 0));
		for (const { id, userId } of house.members) {
			assert.throws(() => memberRow(id));
			const account = db.select().from(tables.user).where(eq(tables.user.id, userId)).get();
			assert.ok(account, 'the account stays');
		}
		assert.deepEqual(rowCounts(neighbours.householdId), nextDoor);
		// …and both can begin again.
		assert.ok(newHome(house.owner.userId));
		assert.ok(newHome(house.members[1].userId));
	});

	it('takes the demo housemate’s account along: nobody can sign in to it', () => {
		const house = makeHousehold();
		fillTabs(house.householdId, house.owner.id, ['tasks']);
		const stubs = () =>
			db
				.select()
				.from(tables.user)
				.where(like(tables.user.id, `seed:${house.householdId}:%`))
				.all().length;
		assert.equal(stubs(), 1);
		startOver(house.householdId, house.owner.userId);
		assert.equal(stubs(), 0);
	});

	it('moves the AI keys to the next household that person creates, once', () => {
		const house = makeHousehold({ housemates: ['Mia'] });
		const [owner, mia] = house.members;
		addKeys(house.householdId);
		const keys = getAiConnections(house.householdId);

		startOver(house.householdId, owner.userId);

		// Mia didn't start over, so Mia's new household has none.
		const mias = newHome(mia.userId);
		bringBackAiKeys(mias.householdId, mia.userId);
		assert.deepEqual(getAiConnections(mias.householdId), []);

		const owners = newHome(owner.userId);
		bringBackAiKeys(owners.householdId, owner.userId);
		assert.deepEqual(getAiConnections(owners.householdId), keys);

		// Used up: no copy of a key waits anywhere, and asking again is harmless.
		assert.equal(db.select().from(tables.verification).all().length, 0);
		bringBackAiKeys(owners.householdId, owner.userId);
		assert.deepEqual(getAiConnections(owners.householdId), keys);
	});

	it('forgets keys that waited longer than they are kept', () => {
		const house = makeHousehold();
		addKeys(house.householdId);
		startOver(house.householdId, house.owner.userId);
		db.update(tables.verification)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.run();

		const next = newHome(house.owner.userId);
		bringBackAiKeys(next.householdId, house.owner.userId);
		assert.deepEqual(getAiConnections(next.householdId), []);
		assert.equal(db.select().from(tables.verification).all().length, 0);
	});
});
