/**
 * Test data and starting over (→ SPEC §12, DECISIONS #365): the buttons that
 * let one person see every screen empty, full, and from the very first step.
 *
 * Everything here throws data away, so nothing here may run on the household's
 * own deploy. The actions ask `requireTestTools`, which is a 404 there.
 */
import { and, eq, gt, isNull, like } from 'drizzle-orm';
import { isAiProvider, isAiSlot } from '$lib/ai';
import type { TabKey } from '$lib/utils/tabs';
import { db } from '../db';
import {
	aiConnections,
	cookTimers,
	expenseRecurrences,
	expenses,
	households,
	householdUnits,
	ledgerPeople,
	meals,
	pantryStaples,
	recipes,
	shoppingItems,
	shoppingSuggestions,
	stores,
	taskCompletions,
	tasks,
	user,
	verification
} from '../db/schema';
import { demoId, seedDemo } from '../demo/seed';
import { publish } from '../live';
import { insertFirstLists, type Transaction } from './household';

/**
 * Replace what is in these tabs with the demo data. Alone in the household,
 * you get the demo housemate too: splitting an expense takes two.
 */
export function fillTabs(householdId: string, memberId: string, tabs: readonly TabKey[]): void {
	db.transaction((tx) => {
		for (const tab of tabs) clearTab(tx, householdId, tab);
		seedDemo(tx, householdId, memberId, { tabs });
	});
	tellOpenLists(householdId, tabs);
}

/**
 * Take everything out of these tabs, down to how a new household finds them:
 * `firstLists` are the empty lists onboarding makes. Members, settings and the
 * AI keys stay.
 */
export function emptyTabs(
	householdId: string,
	tabs: readonly TabKey[],
	firstLists: string[]
): void {
	db.transaction((tx) => {
		for (const tab of tabs) clearTab(tx, householdId, tab);
		if (tabs.includes('shopping')) insertFirstLists(tx, householdId, firstLists);
	});
	tellOpenLists(householdId, tabs);
}

/** Every row behind a tab. What hangs off them (steps, shares) cascades. */
function clearTab(tx: Transaction, householdId: string, tab: TabKey): void {
	switch (tab) {
		case 'shopping':
			tx.delete(shoppingItems).where(eq(shoppingItems.householdId, householdId)).run();
			tx.delete(shoppingSuggestions).where(eq(shoppingSuggestions.householdId, householdId)).run();
			tx.delete(stores).where(eq(stores.householdId, householdId)).run();
			return;
		case 'cooking':
			tx.delete(cookTimers).where(eq(cookTimers.householdId, householdId)).run();
			tx.delete(meals).where(eq(meals.householdId, householdId)).run();
			tx.delete(recipes).where(eq(recipes.householdId, householdId)).run();
			tx.delete(pantryStaples).where(eq(pantryStaples.householdId, householdId)).run();
			tx.delete(householdUnits).where(eq(householdUnits.householdId, householdId)).run();
			return;
		case 'tasks':
			tx.delete(taskCompletions).where(eq(taskCompletions.householdId, householdId)).run();
			tx.delete(tasks).where(eq(tasks.householdId, householdId)).run();
			return;
		case 'expenses':
			tx.delete(expenses).where(eq(expenses.householdId, householdId)).run();
			tx.delete(expenseRecurrences).where(eq(expenseRecurrences.householdId, householdId)).run();
			// Guests and people who left are only here for the expenses just deleted.
			// The default split may have counted them, so it goes back to equal.
			tx.delete(ledgerPeople)
				.where(and(eq(ledgerPeople.householdId, householdId), isNull(ledgerPeople.memberId)))
				.run();
			tx.update(ledgerPeople)
				.set({ defaultWeight: null })
				.where(eq(ledgerPeople.householdId, householdId))
				.run();
			tx.update(households)
				.set({ splitDefaultMode: 'equal' })
				.where(eq(households.id, householdId))
				.run();
	}
}

/** A housemate with the list open sees it change, as with any other edit. */
function tellOpenLists(householdId: string, tabs: readonly TabKey[]): void {
	if (tabs.includes('shopping')) publish(householdId, { topic: 'shopping', kind: 'changed' });
}

/**
 * Delete the household for everyone in it, so the next thing each of them sees
 * is onboarding. Accounts and sign-ins stay; the demo housemates' accounts go,
 * since nobody can sign in to them. The AI keys are set aside for `userId`.
 */
export function startOver(householdId: string, userId: string): void {
	db.transaction((tx) => {
		setAiKeysAside(tx, householdId, userId);
		tx.delete(user)
			.where(like(user.id, `${demoId(householdId, 'user', '')}%`))
			.run();
		tx.delete(households).where(eq(households.id, householdId)).run();
	});
	// A housemate with the list open refetches, finds no household, and lands in
	// onboarding too. Everyone else gets there with their next tap.
	tellOpenLists(householdId, ['shopping']);
}

/* ── The AI keys, across a start over ────────────────────────────────────────
 * A key belongs to its household, and there is none between the reset and the
 * next "Create a household". So it waits in `verification`, the table for
 * things that are kept for one account and expire: no column or table that the
 * household's deploy would carry for nothing (→ DECISIONS #365).
 */

const ASIDE_MS = 30 * 24 * 60 * 60 * 1000;
const asideFor = (userId: string) => `test-tools-ai:${userId}`;

type KeyAside = Pick<
	typeof aiConnections.$inferSelect,
	'slot' | 'provider' | 'apiKey' | 'model' | 'vision'
>;

function setAiKeysAside(tx: Transaction, householdId: string, userId: string): void {
	const keys: KeyAside[] = tx
		.select({
			slot: aiConnections.slot,
			provider: aiConnections.provider,
			apiKey: aiConnections.apiKey,
			model: aiConnections.model,
			vision: aiConnections.vision
		})
		.from(aiConnections)
		.where(eq(aiConnections.householdId, householdId))
		.all();
	// Nothing to keep: leave what an earlier reset may have set aside.
	if (keys.length === 0) return;

	const identifier = asideFor(userId);
	tx.delete(verification).where(eq(verification.identifier, identifier)).run();
	tx.insert(verification)
		.values({
			id: crypto.randomUUID(),
			identifier,
			value: JSON.stringify(keys),
			expiresAt: new Date(Date.now() + ASIDE_MS)
		})
		.run();
}

/** Give the household `userId` just created the keys their last one had. */
export function bringBackAiKeys(householdId: string, userId: string): void {
	db.transaction((tx) => {
		const mine = eq(verification.identifier, asideFor(userId));
		const aside = tx
			.select({ value: verification.value })
			.from(verification)
			.where(and(mine, gt(verification.expiresAt, new Date())))
			.get();
		tx.delete(verification).where(mine).run();
		if (!aside) return;

		// A provider dropped since the reset would be a row nothing can use.
		const keys = (JSON.parse(aside.value) as KeyAside[]).filter(
			(key) => isAiSlot(key.slot) && isAiProvider(key.provider)
		);
		if (keys.length === 0) return;
		tx.insert(aiConnections)
			.values(keys.map((key) => ({ ...key, householdId })))
			.onConflictDoNothing()
			.run();
	});
}
