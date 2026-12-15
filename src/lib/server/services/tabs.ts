/**
 * Which tabs a household has, and the order each member keeps them in
 * (→ SPEC §14, `$lib/utils/tabs`).
 *
 * Turning a tab off deletes nothing and stops everything: its screens send you
 * Home (→ `guards.ts` `requireMember`), and the sweeps behind it stay quiet
 * (`isTabOff` in `reminders`, `holidays` and `expense-recurrences`). Turning it
 * back on picks up from today rather than replaying what was missed.
 */
import { and, count, eq, isNull } from 'drizzle-orm';
import { todayIn } from '$lib/utils/dates';
import { reorderTabs, TAB_KEYS, type TabKey } from '$lib/utils/tabs';
import { db } from '../db';
import { expenses, households, members, recipes, shoppingItems, tasks } from '../db/schema';
import { skipMissedOccurrences } from './expense-recurrences';
import { HouseholdError, requireOwner, type Transaction } from './household';
import { claimMissedNudges } from './reminders';

/** Owner-only: a tab goes, or comes back, for everyone at once. */
export function setTab(
	householdId: string,
	actorMemberId: string,
	tab: TabKey,
	on: boolean,
	now: Date = new Date()
): void {
	db.transaction((tx) => {
		changeTabs(tx, householdId, actorMemberId, now, (tabsOff) =>
			on ? tabsOff.filter((other) => other !== tab) : [...new Set([...tabsOff, tab])]
		);
	});
}

/** Owner-only: the whole choice at once, given as the tabs that are on (→ SPEC §1.3a). */
export function setTabs(
	householdId: string,
	actorMemberId: string,
	on: readonly TabKey[],
	now: Date = new Date()
): void {
	db.transaction((tx) => {
		changeTabs(tx, householdId, actorMemberId, now, () =>
			TAB_KEYS.filter((tab) => !on.includes(tab))
		);
	});
}

function changeTabs(
	tx: Transaction,
	householdId: string,
	actorMemberId: string,
	now: Date,
	change: (tabsOff: TabKey[]) => TabKey[]
): void {
	requireOwner(tx, householdId, actorMemberId);
	const household = tx.select().from(households).where(eq(households.id, householdId)).get();
	if (!household) throw new HouseholdError('not-member');

	const tabsOff = change(household.tabsOff);
	if (TAB_KEYS.every((key) => tabsOff.includes(key))) throw new HouseholdError('last-tab');

	tx.update(households).set({ tabsOff }).where(eq(households.id, householdId)).run();

	// Only a tab that was off has missed anything: a second tap, or the same
	// switch on another phone, skips nothing.
	const back = household.tabsOff.filter((tab) => !tabsOff.includes(tab));
	const today = todayIn(household.timezone, now);
	if (back.includes('expenses')) skipMissedOccurrences(tx, householdId, today);
	if (back.includes('tasks')) claimMissedNudges(tx, householdId, today, now);
}

/** A member's own order, given as the tabs they can see (→ `reorderTabs`). */
export function setTabOrder(householdId: string, memberId: string, order: TabKey[]): void {
	db.transaction((tx) => {
		const mine = and(eq(members.id, memberId), eq(members.householdId, householdId));
		const member = tx.select({ tabOrder: members.tabOrder }).from(members).where(mine).get();
		if (!member) throw new HouseholdError('not-member');

		tx.update(members)
			.set({ tabOrder: reorderTabs(member.tabOrder, order) })
			.where(mine)
			.run();
	});
}

/**
 * What sits behind each tab, for the confirm that turns one off: "48 recipes"
 * is what makes "nothing is deleted" worth saying. Zero asks no question.
 */
export function tabContents(householdId: string): Record<TabKey, number> {
	return {
		shopping: rowCount(
			shoppingItems,
			and(eq(shoppingItems.householdId, householdId), isNull(shoppingItems.checkedAt))
		),
		cooking: rowCount(recipes, eq(recipes.householdId, householdId)),
		tasks: rowCount(tasks, eq(tasks.householdId, householdId)),
		expenses: rowCount(
			expenses,
			and(eq(expenses.householdId, householdId), isNull(expenses.deletedAt))
		)
	};
}

function rowCount(
	table: typeof shoppingItems | typeof recipes | typeof tasks | typeof expenses,
	where: ReturnType<typeof and>
): number {
	return db.select({ n: count() }).from(table).where(where).get()?.n ?? 0;
}
