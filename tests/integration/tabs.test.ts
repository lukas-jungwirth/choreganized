/**
 * Which tabs a household has, and who may change what (→ SPEC §14,
 * services/tabs.ts, guards.ts).
 *
 * The promise behind the owner's switch is that a tab which is off is off all
 * the way: its screens, its pushes and the expenses it would have logged by
 * itself. And that turning it back on starts from today, not from a backlog.
 */
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { describe, it } from 'vitest';
import { MEMBER_COLORS } from '$lib/member-colors';
import { requireMember, requireTab } from '$lib/server/guards';
import { materializeDue } from '$lib/server/services/expense-recurrences';
import { createExpense, listLedger, listPeople } from '$lib/server/services/expenses';
import { getHomeSummary } from '$lib/server/services/home';
import {
	getHousehold,
	HouseholdError,
	isTabOff,
	joinHousehold,
	listMembers,
	transferOwnership
} from '$lib/server/services/household';
import { sendTaskReminders } from '$lib/server/services/reminders';
import { setTab, setTabOrder, setTabs, tabContents } from '$lib/server/services/tabs';
import { visibleTabs } from '$lib/utils/tabs';
import { db, insertUser, makeHousehold, memberRow, tables } from '../helpers/db';

const refuses = (code: string) => (error: unknown) =>
	error instanceof HouseholdError && error.code === code;

const barOf = (householdId: string, memberId: string) =>
	visibleTabs(memberRow(memberId).tabOrder, getHousehold(householdId)!.tabsOff);

/** What a load or action hands the guard, as far as the guard reads it. */
function request(memberId: string, routeId: string) {
	const member = memberRow(memberId);
	return {
		route: { id: routeId },
		locals: { user: { id: member.userId }, member, locale: 'en' }
	} as unknown as Parameters<typeof requireMember>[0];
}

const toHome = (thrown: unknown) =>
	(thrown as { status?: number; location?: string }).location === '/home';

describe('turning a tab off and on', () => {
	it('is the owner’s, and changes the bar of everyone', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Elisabeth'] });
		assert.deepEqual(barOf(householdId, owner.id), ['shopping', 'cooking', 'tasks', 'expenses']);

		assert.throws(
			() => setTab(householdId, members[1].id, 'expenses', false),
			refuses('not-owner')
		);
		setTab(householdId, owner.id, 'expenses', false);

		for (const member of members) {
			assert.deepEqual(barOf(householdId, member.id), ['shopping', 'cooking', 'tasks']);
		}

		setTab(householdId, owner.id, 'expenses', true);
		assert.deepEqual(getHousehold(householdId)!.tabsOff, []);
	});

	it('goes with the ownership', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Elisabeth'] });
		transferOwnership(householdId, owner.id, members[1].id);

		assert.throws(() => setTab(householdId, owner.id, 'tasks', false), refuses('not-owner'));
		setTab(householdId, members[1].id, 'tasks', false);
		assert.equal(isTabOff(householdId, 'tasks'), true);
	});

	it('keeps the last one on', () => {
		const { householdId, owner } = makeHousehold();
		setTab(householdId, owner.id, 'shopping', false);
		setTab(householdId, owner.id, 'cooking', false);
		setTab(householdId, owner.id, 'expenses', false);

		assert.throws(() => setTab(householdId, owner.id, 'tasks', false), refuses('last-tab'));
		assert.deepEqual(barOf(householdId, owner.id), ['tasks']);
	});

	it('leaves the household next door alone', () => {
		const ours = makeHousehold();
		const theirs = makeHousehold();
		assert.throws(() => setTab(theirs.householdId, ours.owner.id, 'tasks', false));
		setTab(ours.householdId, ours.owner.id, 'tasks', false);
		assert.equal(isTabOff(theirs.householdId, 'tasks'), false);
	});
});

describe('choosing the tabs while creating the household', () => {
	it('stores what was left off, and whoever joins gets the same tabs', () => {
		const { householdId, owner } = makeHousehold();
		setTabs(householdId, owner.id, ['shopping', 'tasks']);
		assert.deepEqual(getHousehold(householdId)!.tabsOff, ['cooking', 'expenses']);

		const joined = joinHousehold(insertUser('Elisabeth'), getHousehold(householdId)!.inviteCode!, {
			displayName: 'Elisabeth',
			color: MEMBER_COLORS[1].value
		});
		assert.deepEqual(barOf(householdId, joined.id), ['shopping', 'tasks']);
	});

	it('can be answered again, all on included', () => {
		const { householdId, owner } = makeHousehold();
		setTabs(householdId, owner.id, ['tasks']);
		setTabs(householdId, owner.id, ['shopping', 'cooking', 'tasks', 'expenses']);
		assert.deepEqual(getHousehold(householdId)!.tabsOff, []);
	});

	it('keeps one on, and is the owner’s', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Elisabeth'] });
		assert.throws(() => setTabs(householdId, owner.id, []), refuses('last-tab'));
		assert.throws(() => setTabs(householdId, members[1].id, ['tasks']), refuses('not-owner'));
		assert.deepEqual(getHousehold(householdId)!.tabsOff, []);
	});
});

describe('a member’s own order', () => {
	it('moves nobody else’s bar, and a tab that is off keeps its place in it', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Elisabeth'] });
		setTab(householdId, owner.id, 'cooking', false);
		setTabOrder(householdId, members[1].id, ['expenses', 'shopping', 'tasks']);

		assert.deepEqual(barOf(householdId, members[1].id), ['expenses', 'shopping', 'tasks']);
		assert.deepEqual(barOf(householdId, owner.id), ['shopping', 'tasks', 'expenses']);

		setTab(householdId, owner.id, 'cooking', true);
		assert.deepEqual(barOf(householdId, members[1].id), [
			'expenses',
			'cooking',
			'shopping',
			'tasks'
		]);
	});
});

describe('while a tab is off', () => {
	it('its screens and actions send everyone Home, the others stay open', () => {
		const { householdId, owner } = makeHousehold();
		const open = () => requireMember(request(owner.id, '/(app)/expenses/[id]'));
		assert.equal(open().householdId, householdId);

		setTab(householdId, owner.id, 'expenses', false);
		assert.throws(open, toHome);
		assert.throws(() => requireTab(householdId, 'expenses'), toHome);
		for (const route of ['/(app)/home', '/(app)/settings', '/(app)/tasks/history']) {
			assert.equal(requireMember(request(owner.id, route)).householdId, householdId);
		}
	});

	it('a recurring expense is not logged, and the missed ones are skipped for good', () => {
		const { householdId, owner } = makeHousehold({ housemates: ['Elisabeth'] });
		const ids = listPeople(householdId).map((person) => person.id);
		createExpense(
			householdId,
			owner.id,
			{
				description: 'Rent',
				category: 'bills',
				amountMinor: 90000,
				date: '2026-09-01',
				paidById: ids[0],
				splitMode: 'equal',
				rows: ids.map((id) => ({ id, input: null }))
			},
			'2026-09-01',
			{ unit: 'month', interval: 1 }
		);
		const dates = () => listLedger(householdId).map((item) => item.date);

		setTab(householdId, owner.id, 'expenses', false);
		assert.deepEqual(materializeDue(householdId, '2026-11-24'), []);

		// Back on 1 December: that day's rent is due, October's and November's are not made up.
		setTab(householdId, owner.id, 'expenses', true, new Date('2026-12-01T08:00:00Z'));
		materializeDue(householdId, '2026-12-01');
		assert.deepEqual(dates(), ['2026-12-01', '2026-09-01']);
	});

	it('nobody is reminded of a task, nor of all of them at once afterwards', async () => {
		const { householdId, owner } = makeHousehold();
		const add = (name: string, dueDate: string) =>
			db
				.insert(tables.tasks)
				.values({ householdId, name, dueDate, points: 10, createdByMemberId: owner.id })
				.run();
		add('Bins', '2026-11-20');
		add('Plants', '2026-11-24');

		setTab(householdId, owner.id, 'tasks', false);
		assert.equal((await sendTaskReminders(householdId, '2026-11-24')).nudges, 0);

		setTab(householdId, owner.id, 'tasks', true, new Date('2026-11-24T08:00:00Z'));
		// Today's is still news; the one that slipped while the tab was off is not.
		assert.equal((await sendTaskReminders(householdId, '2026-11-24')).nudges, 1);
		const bins = db.select().from(tables.tasks).where(eq(tables.tasks.name, 'Bins')).get();
		assert.equal(bins?.dueDate, '2026-11-20', 'the task itself is untouched');
	});

	it('a chore on you leaves Home, and comes back with the tab', () => {
		const { householdId, owner, timezone } = makeHousehold();
		const today = '2026-11-24';
		db.insert(tables.tasks)
			.values({
				householdId,
				name: 'Bins',
				dueDate: today,
				points: 10,
				createdByMemberId: owner.id
			})
			.run();
		const chores = () =>
			getHomeSummary(householdId, {
				member: memberRow(owner.id),
				timezone,
				today,
				members: listMembers(householdId),
				overdue: []
			}).nextChores.map((chore) => chore.name);

		assert.deepEqual(chores(), ['Bins']);
		setTab(householdId, owner.id, 'tasks', false);
		assert.deepEqual(chores(), []);
		assert.equal(tabContents(householdId).tasks, 1, 'nothing is deleted');
		setTab(householdId, owner.id, 'tasks', true);
		assert.deepEqual(chores(), ['Bins']);
	});
});
