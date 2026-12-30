/**
 * Guests: people outside the household who share costs (→ SPEC §11.15, plan 38),
 * and the page their link opens. A guest is a `ledger_people` row without a
 * member; what they pay and owe is in the same ledger as everybody's
 * (→ `expenses.ts`).
 */
import { randomBytes } from 'node:crypto';
import { and, asc, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { leastUsedColor } from '$lib/member-colors';
import type { CalendarDate } from '$lib/utils/dates';
import { GUESTS_MAX, type ExpenseCategory } from '$lib/utils/expenses';
import { DISPLAY_NAME_MAX } from '$lib/utils/household';
import { db } from '../db';
import { households, ledgerPeople, members } from '../db/schema';
import { balanceOf, balancesOf, ExpenseError, listLedger, listPeople } from './expenses';
import { stopSeriesOf, type Transaction } from './household';

/**
 * A live guest of this household. The id came off a form, so it is a claim
 * until this says otherwise; a removed guest is no longer anyone's to change.
 */
function liveGuest(tx: Transaction, householdId: string, guestId: string): void {
	const row = tx
		.select({ id: ledgerPeople.id })
		.from(ledgerPeople)
		.where(
			and(
				eq(ledgerPeople.id, guestId),
				eq(ledgerPeople.householdId, householdId),
				eq(ledgerPeople.kind, 'guest'),
				isNull(ledgerPeople.removedAt)
			)
		)
		.get();
	if (!row) throw new ExpenseError('not-found');
}

/**
 * A guest's name, checked: trimmed, the member name limit, and nobody active
 * in the household (member or guest, `except` aside) already called that,
 * whatever the case: two rows called "Jonas" can't be told apart in a picker.
 */
function guestName(tx: Transaction, householdId: string, raw: string, except?: string): string {
	const name = raw.trim();
	if (!name || [...name].length > DISPLAY_NAME_MAX) throw new ExpenseError('guest-name');

	const key = name.toLocaleLowerCase();
	const taken = [
		...tx
			.select({ name: members.displayName })
			.from(members)
			.where(eq(members.householdId, householdId))
			.all(),
		...tx
			.select({ name: ledgerPeople.name })
			.from(ledgerPeople)
			.where(
				and(
					eq(ledgerPeople.householdId, householdId),
					eq(ledgerPeople.kind, 'guest'),
					isNull(ledgerPeople.removedAt),
					except ? ne(ledgerPeople.id, except) : undefined
				)
			)
			.all()
	];
	if (taken.some((row) => row.name.trim().toLocaleLowerCase() === key)) {
		throw new ExpenseError('guest-name-taken');
	}
	return name;
}

/**
 * Add a guest [G2]: a name in the tally and nothing more (→ SPEC §11.15). Any
 * member may. The colour is the app's: the first one no active person wears,
 * else the least worn. Answers the new person's id, which the split sheet
 * ticks in or the payer picker picks.
 */
export function addGuest(householdId: string, rawName: string): string {
	return db.transaction((tx) => {
		const name = guestName(tx, householdId, rawName);

		const guests = tx
			.select({ color: ledgerPeople.color })
			.from(ledgerPeople)
			.where(
				and(
					eq(ledgerPeople.householdId, householdId),
					eq(ledgerPeople.kind, 'guest'),
					isNull(ledgerPeople.removedAt)
				)
			)
			.all();
		if (guests.length >= GUESTS_MAX) throw new ExpenseError('guest-limit');

		const memberColors = tx
			.select({ color: members.color })
			.from(members)
			.where(eq(members.householdId, householdId))
			.all();

		return tx
			.insert(ledgerPeople)
			.values({
				householdId,
				kind: 'guest',
				name,
				color: leastUsedColor([...memberColors, ...guests].map((row) => row.color))
			})
			.returning({ id: ledgerPeople.id })
			.get().id;
	});
}

export function renameGuest(householdId: string, guestId: string, rawName: string): void {
	db.transaction((tx) => {
		liveGuest(tx, householdId, guestId);
		const name = guestName(tx, householdId, rawName, guestId);
		tx.update(ledgerPeople).set({ name }).where(eq(ledgerPeople.id, guestId)).run();
	});
}

/**
 * "Include in new expenses" [G5]. Stored whatever the default split is, and
 * only read while it is equal (→ `split-draft` `draftFromDefault`): under a %
 * default a switch left on does nothing rather than invent a percentage.
 */
export function setGuestIncludeInNew(householdId: string, guestId: string, on: boolean): void {
	db.transaction((tx) => {
		liveGuest(tx, householdId, guestId);
		tx.update(ledgerPeople).set({ includeInNew: on }).where(eq(ledgerPeople.id, guestId)).run();
	});
}

/**
 * Remove a settled guest [G5] (→ SPEC §11.15): refused while they owe or are
 * owed anything. They leave every picker, their link stops working, and every
 * series they pay or share in stops, as when a member leaves (→ DECISIONS
 * #180); their name stays on every old expense. There is no way back: adding
 * the same name again makes a new person.
 */
export function removeGuest(householdId: string, guestId: string): void {
	db.transaction((tx) => {
		liveGuest(tx, householdId, guestId);
		if (balanceOf(tx, householdId, guestId) !== 0) throw new ExpenseError('guest-balance');
		tx.update(ledgerPeople)
			.set({ removedAt: new Date(), includeInNew: false, shareToken: null })
			.where(eq(ledgerPeople.id, guestId))
			.run();
		stopSeriesOf(tx, householdId, guestId);
	});
}

/* ── A guest's page, /g/<token> (→ SPEC §11.15, plan 38 step 2) ───────────── */

/** 32 random bytes, base64url: 43 characters, nothing to guess. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function newToken(): string {
	return randomBytes(32).toString('base64url');
}

/**
 * The guest's link token, made the first time their sheet is opened [G5].
 * Stored readable rather than hashed, so the link can be shown and copied
 * again by any member (→ DECISIONS #288). Only the sheet asks for it: it is the
 * key to the page, so it travels with no other screen (→ DECISIONS #381).
 */
export function guestShareToken(householdId: string, guestId: string): string {
	return db.transaction((tx) => {
		liveGuest(tx, householdId, guestId);
		const row = tx
			.select({ token: ledgerPeople.shareToken })
			.from(ledgerPeople)
			.where(eq(ledgerPeople.id, guestId))
			.get();
		if (row?.token) return row.token;
		const token = newToken();
		tx.update(ledgerPeople).set({ shareToken: token }).where(eq(ledgerPeople.id, guestId)).run();
		return token;
	});
}

/** The guests whose link works right now, by name: removing a member closes them (→ #381). */
export function guestsWithLink(householdId: string): string[] {
	return db
		.select({ name: ledgerPeople.name })
		.from(ledgerPeople)
		.where(
			and(
				eq(ledgerPeople.householdId, householdId),
				eq(ledgerPeople.kind, 'guest'),
				isNotNull(ledgerPeople.shareToken)
			)
		)
		.orderBy(asc(ledgerPeople.createdAt), asc(ledgerPeople.id))
		.all()
		.map((row) => row.name);
}

/** "Make a new link" [G5]: the old one stops working at once. */
export function renewGuestShareToken(householdId: string, guestId: string): string {
	return db.transaction((tx) => {
		liveGuest(tx, householdId, guestId);
		const token = newToken();
		tx.update(ledgerPeople).set({ shareToken: token }).where(eq(ledgerPeople.id, guestId)).run();
		return token;
	});
}

/** One row of the guest's list [G6], told from the guest's side. */
export type GuestPageItem =
	| {
			kind: 'expense';
			description: string;
			category: ExpenseCategory;
			date: CalendarDate;
			/** Who paid; null when it was the guest. */
			paidBy: string | null;
			amountMinor: number;
			/** The guest's own share, and nobody else's. */
			shareMinor: number;
	  }
	| {
			kind: 'payment';
			date: CalendarDate;
			/** Null on the guest's side of it. */
			from: string | null;
			to: string | null;
			amountMinor: number;
	  };

/**
 * Everything the page [G6] [G7] shows, and only that: the guest's name, the
 * members' names and colours, the guest's own payments to make or receive,
 * and the rows the guest is part of with their share alone. No ids, no
 * household name, no other share, no row the guest isn't in.
 */
export type GuestPage = {
	name: string;
	color: string;
	currency: string;
	/** The household's timezone, for "today" in the day labels. */
	timezone: string;
	members: { name: string; color: string }[];
	/** The simplified payments that involve the guest, largest first. */
	payments: { owe: boolean; name: string; amountMinor: number }[];
	items: GuestPageItem[];
	/** What the guest paid for expenses, and what their shares come to. */
	paidMinor: number;
	shareMinor: number;
};

/**
 * The page's read, the one that starts from a token instead of a household:
 * it looks the token up by its unique index, then reads through the same
 * `listPeople` · `listLedger` · `balancesOf` the tab does, so the page and the
 * app can never disagree. Null for an unknown, replaced or removed guest's
 * token: one answer for all three [G8].
 */
export function guestPage(token: string): GuestPage | null {
	if (!TOKEN.test(token)) return null;
	const guest = db
		.select({
			id: ledgerPeople.id,
			householdId: ledgerPeople.householdId,
			name: ledgerPeople.name,
			color: ledgerPeople.color
		})
		.from(ledgerPeople)
		.where(
			and(
				eq(ledgerPeople.shareToken, token),
				eq(ledgerPeople.kind, 'guest'),
				isNull(ledgerPeople.removedAt)
			)
		)
		.get();
	if (!guest) return null;

	const household = db
		.select({ currency: households.currency, timezone: households.timezone })
		.from(households)
		.where(eq(households.id, guest.householdId))
		.get();
	if (!household) return null;

	const people = listPeople(guest.householdId);
	const ledger = listLedger(guest.householdId, people);
	const { payments } = balancesOf(people, ledger);
	const nameOf = new Map(people.map((person) => [person.id, person.name]));
	const name = (id: string) => (id === guest.id ? null : (nameOf.get(id) ?? '?'));

	const items: GuestPageItem[] = [];
	let paidMinor = 0;
	let shareMinor = 0;
	for (const item of ledger) {
		const share = item.shares.find((row) => row.personId === guest.id);
		if (item.paidById !== guest.id && !share) continue;
		if (item.kind === 'payment') {
			items.push({
				kind: 'payment',
				date: item.date,
				from: name(item.paidById),
				to: name(item.shares[0]?.personId ?? ''),
				amountMinor: item.amountMinor
			});
			continue;
		}
		if (item.paidById === guest.id) paidMinor += item.amountMinor;
		shareMinor += share?.shareMinor ?? 0;
		items.push({
			kind: 'expense',
			description: item.description ?? '',
			category: item.category ?? 'other',
			date: item.date,
			paidBy: name(item.paidById),
			amountMinor: item.amountMinor,
			shareMinor: share?.shareMinor ?? 0
		});
	}

	return {
		name: guest.name,
		color: guest.color,
		currency: household.currency,
		timezone: household.timezone,
		members: people
			.filter((person) => person.memberId !== null)
			.map((person) => ({ name: person.name, color: person.color })),
		payments: payments
			.filter((payment) => payment.from === guest.id || payment.to === guest.id)
			.sort((a, b) => b.amountMinor - a.amountMinor)
			.map((payment) => ({
				owe: payment.from === guest.id,
				name: nameOf.get(payment.from === guest.id ? payment.to : payment.from) ?? '?',
				amountMinor: payment.amountMinor
			})),
		items,
		paidMinor,
		shareMinor
	};
}
