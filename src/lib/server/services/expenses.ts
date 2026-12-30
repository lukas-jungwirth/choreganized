/**
 * Expenses — who paid, who owes (→ SPEC §11, plan 29, DATA-MODEL "expenses").
 *
 * The ledger is three tables: `ledger_people` (anyone who can pay or share,
 * → DECISIONS #168), `expenses` (an expense or a payment, → #167) and
 * `expense_shares`. Every balance, suggestion and month total is derived from
 * those rows on read; nothing is cached and nothing resets.
 *
 * **The server computes every split.** A form posts what was typed per person
 * (an amount, a percentage, a number of shares) and `splitAmount` turns it into
 * shares here, in the same transaction that writes them — so `Σ shares =
 * amount` holds for every row no matter what a browser sent (→ #169).
 *
 * **The ledger is read whole.** A household logs a few hundred expenses a year;
 * reading them all once per load is cheaper than a second, filtered query path
 * that the balance — which needs every row anyway — couldn't share. History's
 * search and filters therefore run over that read rather than in SQL, which is
 * also what lets the search match "Billa" inside "Wocheneinkauf · Billa" with
 * the reader's own idea of upper and lower case (→ DECISIONS #172).
 */
import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, ne, or } from 'drizzle-orm';
import {
	addInterval,
	addRepeat,
	isCalendarDate,
	startOfMonth,
	type CalendarDate
} from '$lib/utils/dates';
import {
	historyPeriod,
	PAYMENTS_ONLY,
	type HistoryCategory,
	type HistoryRange
} from '$lib/utils/expense-history';
import {
	AMOUNT_MAX_MAJOR,
	EXPENSE_DESCRIPTION_MAX,
	GUESTS_MAX,
	isCurrency,
	isDefaultSplitMode,
	isExpenseCategory,
	isSplitMode,
	type DefaultSplitMode,
	type ExpenseCategory,
	type ExpenseKind,
	type Repeat,
	type SplitMode
} from '$lib/utils/expenses';
import {
	minorDigits,
	netBalances,
	settlePayments,
	splitAmount,
	type Payment,
	type SplitRow
} from '$lib/utils/money';
import { db } from '../db';
import {
	expenseRecurrenceShares,
	expenseRecurrences,
	expenseShares,
	expenses,
	households,
	ledgerPeople,
	members
} from '../db/schema';
import { notifyExpense, reminderNotices, sharesOf, type ReminderNotice } from './expense-notify';
import { leastUsedColor } from '$lib/member-colors';
import { DISPLAY_NAME_MAX } from '$lib/utils/household';
import { requireOwner, stopSeriesOf, type Transaction } from './household';

export type ExpenseErrorCode =
	/** Not a positive amount, or more than the app takes. */
	| 'amount'
	/** Empty, or longer than `EXPENSE_DESCRIPTION_MAX`. */
	| 'description'
	/** Not a date, or one in the future. */
	| 'date'
	/** A person id that isn't this household's. */
	| 'person'
	/** The split doesn't add up, or nobody is in it. */
	| 'split'
	/** Paying yourself. */
	| 'same-person'
	/** No such expense here (never was, or another household's). */
	| 'not-found'
	/** Not one of the currencies Settings offers. */
	| 'currency'
	/** The household already has expenses in its currency (→ DECISIONS #170). */
	| 'currency-locked'
	/** A series' next occurrence set before today (→ SPEC §11.9). */
	| 'next-date'
	/** Before `EXPENSE_DATE_MIN`: a typo in the year, not a real expense. */
	| 'date-too-old'
	/** A series that would start more than `SERIES_START_MAX_YEARS` back (→ SPEC §11.9). */
	| 'series-start'
	/** A former member in a series: they would be charged with nobody there to stop it. */
	| 'series-person'
	/** A guest's name: empty, or longer than a member's may be (→ SPEC §11.15). */
	| 'guest-name'
	/** Someone active in the household already goes by that name. */
	| 'guest-name-taken'
	/** `GUESTS_MAX` active guests already. */
	| 'guest-limit'
	/** Removing a guest who still owes or is owed. */
	| 'guest-balance';

/**
 * The earliest date the ledger takes. Nobody logs a shop from the last
 * century; "2002" for "2026" is a slip of the thumb, and with Repeats on it
 * would be twenty-four years of catching up (→ DECISIONS #203).
 */
export const EXPENSE_DATE_MIN = '2000-01-01';
/** How far back a series may start; the sweep catches up the rest (→ DECISIONS #203). */
export const SERIES_START_MAX_YEARS = 1;

/** Expected, user-facing failures — actions map these to inline messages. */
export class ExpenseError extends Error {
	constructor(readonly code: ExpenseErrorCode) {
		super(code);
		this.name = 'ExpenseError';
	}
}

/* ── People ───────────────────────────────────────────────────────────────── */

export type ExpensePerson = {
	id: string;
	/** The member's current name, the snapshot once they have left, or the guest's name. */
	name: string;
	color: string;
	/**
	 * Null once the membership has ended ("Former member"), and always for a
	 * guest, who never had one: `guest` tells the two apart.
	 */
	memberId: string | null;
	/** Someone outside the household who shares costs (→ SPEC §11.15). */
	guest: boolean;
	/** A guest removed once settled: in no picker, still named in history. */
	removed: boolean;
	/** An active guest whom new expenses start with, while the default is equal. */
	includeInNew: boolean;
	/** Their part of the default split, when it is `percent` / `shares`. Never a guest's. */
	defaultWeight: number | null;
};

/**
 * Everyone the ledger knows, current members first in join order (the order
 * avatars stack in), then active guests in the order they were added, then
 * former members and removed guests in the order they first appeared. While
 * someone is a member, their row in `members` is the truth for name and
 * colour; `ledger_people` only holds what was true when they left, or, for a
 * guest, what the household calls them.
 */
export function listPeople(householdId: string): ExpensePerson[] {
	const rows = db
		.select({
			id: ledgerPeople.id,
			kind: ledgerPeople.kind,
			snapshotName: ledgerPeople.name,
			snapshotColor: ledgerPeople.color,
			memberId: ledgerPeople.memberId,
			defaultWeight: ledgerPeople.defaultWeight,
			includeInNew: ledgerPeople.includeInNew,
			removedAt: ledgerPeople.removedAt,
			memberName: members.displayName,
			memberColor: members.color,
			joinedAt: members.joinedAt,
			createdAt: ledgerPeople.createdAt
		})
		.from(ledgerPeople)
		.leftJoin(members, eq(ledgerPeople.memberId, members.id))
		.where(eq(ledgerPeople.householdId, householdId))
		.orderBy(asc(ledgerPeople.createdAt), asc(ledgerPeople.id))
		.all();

	const current = rows
		.filter((row) => row.memberId !== null)
		.sort(
			(a, b) =>
				(a.joinedAt?.getTime() ?? 0) - (b.joinedAt?.getTime() ?? 0) ||
				(a.memberId ?? '').localeCompare(b.memberId ?? '')
		);
	const active = (row: (typeof rows)[number]) => row.kind === 'guest' && row.removedAt === null;
	const guests = rows.filter(active);
	const gone = rows.filter((row) => row.memberId === null && !active(row));

	return [...current, ...guests, ...gone].map((row) => ({
		id: row.id,
		name: row.memberName ?? row.snapshotName,
		color: row.memberColor ?? row.snapshotColor,
		memberId: row.memberId,
		guest: row.kind === 'guest',
		removed: row.removedAt !== null,
		includeInNew: active(row) && row.includeInNew,
		defaultWeight: row.defaultWeight
	}));
}

/** The ledger person a member is. Every membership has exactly one. */
export function personIdFor(householdId: string, memberId: string): string {
	const row = db
		.select({ id: ledgerPeople.id })
		.from(ledgerPeople)
		.where(and(eq(ledgerPeople.householdId, householdId), eq(ledgerPeople.memberId, memberId)))
		.get();
	if (!row) throw new Error(`member ${memberId} has no ledger person`);
	return row.id;
}

/**
 * Which of `ids` this household's ledger knows and a row may name. A removed
 * guest has left every picker, so they may not, except where they already are
 * (`keep`): editing an old expense they shared keeps them in it. And except
 * while they owe or are owed: an edit, delete or restore of an old row after
 * the removal can move their balance off zero again, and then the settle
 * sheet offers them (`pickablePeople`) so the debt can still be cleared, as
 * for a former member.
 */
function peopleIn(
	tx: Transaction,
	householdId: string,
	ids: string[],
	keep: ReadonlySet<string> = new Set()
): Set<string> {
	if (ids.length === 0) return new Set();
	return new Set(
		tx
			.select({ id: ledgerPeople.id, removedAt: ledgerPeople.removedAt })
			.from(ledgerPeople)
			.where(and(eq(ledgerPeople.householdId, householdId), inArray(ledgerPeople.id, ids)))
			.all()
			.filter(
				(row) =>
					row.removedAt === null || keep.has(row.id) || balanceOf(tx, householdId, row.id) !== 0
			)
			.map((row) => row.id)
	);
}

/** Who an existing row names: its payer and everyone with a share. */
function namedIn(tx: Transaction, row: { id: string; paidById: string }): Set<string> {
	return new Set([
		row.paidById,
		...tx
			.select({ personId: expenseShares.personId })
			.from(expenseShares)
			.where(eq(expenseShares.expenseId, row.id))
			.all()
			.map((share) => share.personId)
	]);
}

/* ── Reading the ledger ───────────────────────────────────────────────────── */

export type ExpenseShareRow = { personId: string; shareMinor: number; input: number | null };

export type ExpenseItem = {
	id: string;
	kind: ExpenseKind;
	/** Null for payments. */
	description: string | null;
	/** Null for payments. */
	category: ExpenseCategory | null;
	amountMinor: number;
	date: CalendarDate;
	paidById: string;
	splitMode: SplitMode;
	/** In the order of `listPeople`, so a split reads the same everywhere. */
	shares: ExpenseShareRow[];
	/** Display names of who logged it and who changed it last — null once they left. */
	createdBy: string | null;
	updatedBy: string | null;
	/** Changed since it was logged. */
	edited: boolean;
	/** Instants — a payment shows its time [9a], the detail who did what when [9e]. */
	createdAt: Date;
	updatedAt: Date;
	/** The series it came from, running or stopped (→ SPEC §11.9). */
	recurrenceId: string | null;
	/** How often that series repeats while it is running — the repeat badge [9e]; else null. */
	repeats: Repeat | null;
};

/**
 * Every live expense and payment, newest first (by date, then by when it was
 * logged). The one read the tab, the balance and History all start from.
 */
export function listLedger(
	householdId: string,
	/** The household's `listPeople`, when the caller has it already — it fixes the shares' order. */
	people: ExpensePerson[] = listPeople(householdId)
): ExpenseItem[] {
	const creator = db
		.select({ id: members.id, name: members.displayName })
		.from(members)
		.where(eq(members.householdId, householdId))
		.all();
	const nameOf = new Map(creator.map((member) => [member.id, member.name]));

	const rows = db
		.select()
		.from(expenses)
		.where(and(eq(expenses.householdId, householdId), isNull(expenses.deletedAt)))
		.orderBy(desc(expenses.date), desc(expenses.createdAt), desc(expenses.id))
		.all();
	if (rows.length === 0) return [];

	const order = new Map(people.map((person, index) => [person.id, index]));
	// Joined on the household rather than listing every id: one fixed query
	// however long the ledger gets.
	const shares = db
		.select({
			expenseId: expenseShares.expenseId,
			personId: expenseShares.personId,
			shareMinor: expenseShares.shareMinor,
			input: expenseShares.input
		})
		.from(expenseShares)
		.innerJoin(expenses, eq(expenseShares.expenseId, expenses.id))
		.where(and(eq(expenses.householdId, householdId), isNull(expenses.deletedAt)))
		.all();

	const sharesByExpense = new Map<string, ExpenseShareRow[]>();
	for (const share of shares) {
		const list = sharesByExpense.get(share.expenseId) ?? [];
		list.push({ personId: share.personId, shareMinor: share.shareMinor, input: share.input });
		sharesByExpense.set(share.expenseId, list);
	}

	const running = new Map(
		db
			.select({
				id: expenseRecurrences.id,
				unit: expenseRecurrences.unit,
				interval: expenseRecurrences.interval
			})
			.from(expenseRecurrences)
			.where(
				and(eq(expenseRecurrences.householdId, householdId), isNull(expenseRecurrences.stoppedAt))
			)
			.all()
			.map((row) => [row.id, { unit: row.unit, interval: row.interval }])
	);

	return rows.map((row) => ({
		id: row.id,
		kind: row.kind,
		description: row.description,
		category: row.category,
		amountMinor: row.amountMinor,
		date: row.date,
		paidById: row.paidById,
		splitMode: row.splitMode,
		shares: (sharesByExpense.get(row.id) ?? []).sort(
			(a, b) => (order.get(a.personId) ?? 0) - (order.get(b.personId) ?? 0)
		),
		createdBy: row.createdByMemberId ? (nameOf.get(row.createdByMemberId) ?? null) : null,
		updatedBy: row.updatedByMemberId ? (nameOf.get(row.updatedByMemberId) ?? null) : null,
		edited: row.updatedAt.getTime() - row.createdAt.getTime() > 1000,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
		recurrenceId: row.recurrenceId,
		repeats: row.recurrenceId ? (running.get(row.recurrenceId) ?? null) : null
	}));
}

export type Balances = {
	/** Person id → net balance in minor units; positive = owed. Every person, zeroes included. */
	byPerson: Record<string, number>;
	/** The simplified payments that settle the house (→ SPEC §11.6). */
	payments: Payment[];
};

export function balancesOf(people: ExpensePerson[], ledger: ExpenseItem[]): Balances {
	const balances = netBalances(
		people.map((person) => person.id),
		ledger
	);
	return {
		byPerson: Object.fromEntries(balances),
		payments: settlePayments(balances)
	};
}

/**
 * What the household spent in the month `today` falls in — expenses only, since
 * a settle-up moves money between people rather than spending it. The line under
 * the Expenses title [9a].
 */
export function spentThisMonth(ledger: ExpenseItem[], today: CalendarDate): number {
	const month = today.slice(0, 7);
	return ledger.reduce(
		(sum, item) =>
			sum + (item.kind === 'expense' && item.date.startsWith(month) ? item.amountMinor : 0),
		0
	);
}

/**
 * Each current member's balance, by member id — what leaving or removing them
 * would leave behind (→ SPEC §11.13). Zero for anyone square.
 */
export function balancesByMember(householdId: string): Record<string, number> {
	const people = listPeople(householdId);
	const { byPerson } = balancesOf(people, listLedger(householdId, people));
	return Object.fromEntries(
		people
			.filter((person) => person.memberId !== null)
			.map((person) => [person.memberId, byPerson[person.id] ?? 0])
	);
}

/**
 * Who a Remind from the balance card [10a] reaches, and what they read
 * (→ `reminderNotices`): the people who owe `actorMemberId` right now — counted
 * here, from the rows, not from the amount the card was showing when tapped.
 * `personId` narrows it to one of them; null reminds everyone who owes.
 */
export function reminders(
	householdId: string,
	actorMemberId: string,
	personId: string | null
): { owing: number; notices: ReminderNotice[] } {
	const people = listPeople(householdId);
	const { payments } = balancesOf(people, listLedger(householdId, people));
	return reminderNotices(householdId, actorMemberId, payments, personId);
}

/**
 * Home's one line (→ SPEC §11.13): the reader's balance and who it is with —
 * the other end of each simplified payment that involves them. Null when they
 * are square, which includes a household with no expenses at all.
 */
export function homeBalance(
	householdId: string,
	memberId: string
): { balanceMinor: number; currency: string; with: string[] } | null {
	const people = listPeople(householdId);
	const me = people.find((person) => person.memberId === memberId);
	if (!me) return null;

	const { byPerson, payments } = balancesOf(people, listLedger(householdId, people));
	const balanceMinor = byPerson[me.id] ?? 0;
	if (balanceMinor === 0) return null;

	const nameOf = new Map(people.map((person) => [person.id, person.name]));
	const other = payments
		.filter((payment) => payment.from === me.id || payment.to === me.id)
		.map((payment) => nameOf.get(payment.from === me.id ? payment.to : payment.from) ?? '');

	return {
		balanceMinor,
		currency: getExpenseSettings(householdId).currency,
		with: other
	};
}

/**
 * Past descriptions to complete "What for?" from [9b-suggest], each with the
 * category it was last logged under — newest use first, one row per wording
 * (case-insensitively), so "Billa" and "billa" don't both appear.
 */
export function descriptionSuggestions(
	ledger: ExpenseItem[]
): { description: string; category: ExpenseCategory }[] {
	const seen = new Set<string>();
	const suggestions: { description: string; category: ExpenseCategory }[] = [];

	for (const item of ledger) {
		if (item.kind !== 'expense' || !item.description || !item.category) continue;
		const key = item.description.toLocaleLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		suggestions.push({ description: item.description, category: item.category });
	}
	return suggestions;
}

/* ── History [9f] ─────────────────────────────────────────────────────────── */

export type HistoryFilters = {
	query: string;
	range: HistoryRange;
	/** "Pick dates…" — only read when `range` is `custom`. */
	start: CalendarDate | null;
	end: CalendarDate | null;
	/** Who paid: the person who paid for an expense, or who sent a settle-up. */
	payerId: string | null;
	/**
	 * Any of these categories, and settle-ups when `payments` is among them;
	 * empty shows everything (→ DECISIONS #191).
	 */
	categories: HistoryCategory[];
};

export type HistoryGroup = {
	/** The day, or the first of the month. */
	key: CalendarDate;
	spentMinor: number;
	items: ExpenseItem[];
};

/** Roughly how many rows a page of History shows before "Show more". */
export const HISTORY_PAGE = 50;

/**
 * What History shows for these filters. A month or less shows all of itself,
 * by day. Anything longer is grouped by month and paged by rows, not months:
 * whole months until at least `HISTORY_PAGE` rows are on screen, so fifteen
 * matches across a year all show at once and a busy month is never cut in
 * half (→ DECISIONS #192). `from` is the oldest month already shown; `older`
 * is where "Show more" would reach, `olderCount` how many rows that adds.
 * `count` and `spentMinor` cover every match, not just the page; settle-ups
 * never count as spending.
 */
export function filterHistory(
	ledger: ExpenseItem[],
	filters: HistoryFilters,
	today: CalendarDate,
	from: unknown
): {
	groups: HistoryGroup[];
	byDay: boolean;
	count: number;
	spentMinor: number;
	older: CalendarDate | null;
	olderCount: number;
} {
	const period = historyPeriod(filters.range, today, filters.start, filters.end);
	const query = filters.query.trim().toLocaleLowerCase();
	const categories = new Set<string>(filters.categories);

	const matching = ledger.filter((item) => {
		if (period.from && item.date < period.from) return false;
		if (period.to && item.date > period.to) return false;
		if (categories.size > 0) {
			const key = item.kind === 'payment' ? PAYMENTS_ONLY : item.category;
			if (!key || !categories.has(key)) return false;
		}
		if (filters.payerId && item.paidById !== filters.payerId) return false;
		if (query && !(item.description ?? '').toLocaleLowerCase().includes(query)) return false;
		return true;
	});

	const spent = (items: ExpenseItem[]) =>
		items.reduce((sum, item) => sum + (item.kind === 'expense' ? item.amountMinor : 0), 0);

	/** Where a page that starts at row `index` ends: a page's worth, then the rest of that month. */
	const pageEnd = (index: number) => {
		let end = Math.min(index + HISTORY_PAGE, matching.length);
		const month = end > 0 ? startOfMonth(matching[end - 1].date) : null;
		while (month && end < matching.length && matching[end].date >= month) end++;
		return end;
	};

	let shown = matching.length;
	if (!period.byDay) {
		shown = pageEnd(0);
		if (isCalendarDate(from)) {
			const month = startOfMonth(from);
			while (shown < matching.length && matching[shown].date >= month) shown++;
		}
	}

	const groups: HistoryGroup[] = [];
	for (const item of matching.slice(0, shown)) {
		const key = period.byDay ? item.date : startOfMonth(item.date);
		let group = groups.at(-1);
		if (!group || group.key !== key) {
			group = { key, spentMinor: 0, items: [] };
			groups.push(group);
		}
		group.items.push(item);
	}
	for (const group of groups) group.spentMinor = spent(group.items);

	const next = shown < matching.length ? pageEnd(shown) : shown;
	return {
		groups,
		byDay: period.byDay,
		count: matching.length,
		spentMinor: spent(matching),
		older: next > shown ? startOfMonth(matching[next - 1].date) : null,
		olderCount: next - shown
	};
}

/* ── Writing ──────────────────────────────────────────────────────────────── */

export type ExpenseInput = {
	description: string;
	category: ExpenseCategory;
	amountMinor: number;
	date: CalendarDate;
	paidById: string;
	splitMode: SplitMode;
	/** Everyone in the split, and what was typed for them. */
	rows: SplitRow[];
};

export type PaymentInput = {
	fromId: string;
	toId: string;
	amountMinor: number;
	date: CalendarDate;
};

function currencyOf(tx: Transaction, householdId: string): string {
	const row = tx
		.select({ currency: households.currency })
		.from(households)
		.where(eq(households.id, householdId))
		.get();
	if (!row) throw new ExpenseError('not-found');
	return row.currency;
}

function checkAmount(tx: Transaction, householdId: string, amountMinor: number): void {
	const max = AMOUNT_MAX_MAJOR * 10 ** minorDigits(currencyOf(tx, householdId));
	if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > max) {
		throw new ExpenseError('amount');
	}
}

function checkDate(date: string, today: CalendarDate): void {
	if (!isCalendarDate(date) || date > today) throw new ExpenseError('date');
	if (date < EXPENSE_DATE_MIN) throw new ExpenseError('date-too-old');
}

/**
 * Everyone a series charges must be able to stop it: leaving stops the series
 * a member is in (→ DECISIONS #180), so a former member — still pickable while
 * they have a balance — can't be put into a new one. An active guest can:
 * removing them stops their series the same way (→ SPEC §11.15).
 */
export function checkSeriesPeople(tx: Transaction, householdId: string, ids: string[]): void {
	const gone = tx
		.select({ id: ledgerPeople.id })
		.from(ledgerPeople)
		.where(
			and(
				eq(ledgerPeople.householdId, householdId),
				inArray(ledgerPeople.id, ids),
				isNull(ledgerPeople.memberId),
				or(eq(ledgerPeople.kind, 'member'), isNotNull(ledgerPeople.removedAt))
			)
		)
		.get();
	if (gone) throw new ExpenseError('series-person');
}

/** The expense row, if it is this household's and not deleted. */
function liveExpense(tx: Transaction, householdId: string, id: string) {
	const row = tx
		.select()
		.from(expenses)
		.where(
			and(eq(expenses.id, id), eq(expenses.householdId, householdId), isNull(expenses.deletedAt))
		)
		.get();
	if (!row) throw new ExpenseError('not-found');
	return row;
}

export function writeShares(
	tx: Transaction,
	expenseId: string,
	shares: { id: string; shareMinor: number; input: number | null }[]
): void {
	tx.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId)).run();
	tx.insert(expenseShares)
		.values(
			shares.map((share) => ({
				expenseId,
				personId: share.id,
				shareMinor: share.shareMinor,
				input: share.input
			}))
		)
		.run();
}

/**
 * Everything an expense and a series template have in common — what for, how
 * much, who paid, who is in it — checked, and the split worked out. Only the
 * date's rule differs between the two, so it is the caller's.
 */
export function validTemplate(
	tx: Transaction,
	householdId: string,
	input: Omit<ExpenseInput, 'date'>,
	/** People the row already names, who stay nameable after a guest's removal. */
	keep?: ReadonlySet<string>
) {
	const description = input.description.trim();
	if (!description || description.length > EXPENSE_DESCRIPTION_MAX) {
		throw new ExpenseError('description');
	}
	if (!isExpenseCategory(input.category) || !isSplitMode(input.splitMode)) {
		throw new ExpenseError('split');
	}
	checkAmount(tx, householdId, input.amountMinor);

	const ids = [input.paidById, ...input.rows.map((row) => row.id)];
	const known = peopleIn(tx, householdId, ids, keep);
	if (ids.some((id) => !known.has(id))) throw new ExpenseError('person');

	const split = splitAmount(input.amountMinor, input.splitMode, input.rows);
	if (!split.ok) throw new ExpenseError('split');

	return { description, shares: split.shares };
}

function validExpense(
	tx: Transaction,
	householdId: string,
	input: ExpenseInput,
	today: CalendarDate,
	keep?: ReadonlySet<string>
) {
	checkDate(input.date, today);
	return validTemplate(tx, householdId, input, keep);
}

/**
 * Turn a just-written expense into the first of a series (→ SPEC §11.9): the
 * template is the expense as saved, and the next one is due one `repeat` after
 * its date — which may already have passed, for an expense logged late; the
 * 06:00 sweep then catches up (→ `services/expense-recurrences.ts`).
 */
function startSeries(
	tx: Transaction,
	householdId: string,
	actorMemberId: string,
	expenseId: string,
	input: ExpenseInput,
	template: ReturnType<typeof validTemplate>,
	{ unit, interval }: Repeat,
	today: CalendarDate
): void {
	if (input.date < addInterval(today, -12 * SERIES_START_MAX_YEARS, 'month')) {
		throw new ExpenseError('series-start');
	}
	checkSeriesPeople(tx, householdId, [input.paidById, ...input.rows.map((row) => row.id)]);
	const anchorDay = unit === 'week' ? null : Number(input.date.slice(8, 10));
	const now = new Date();

	const { id } = tx
		.insert(expenseRecurrences)
		.values({
			householdId,
			description: template.description,
			category: input.category,
			amountMinor: input.amountMinor,
			paidById: input.paidById,
			splitMode: input.splitMode,
			unit,
			interval,
			anchorDay,
			nextDate: addRepeat(input.date, unit, anchorDay, interval),
			createdByMemberId: actorMemberId,
			createdAt: now,
			updatedAt: now
		})
		.returning({ id: expenseRecurrences.id })
		.get();

	tx.insert(expenseRecurrenceShares)
		.values(
			template.shares.map((share) => ({ recurrenceId: id, personId: share.id, input: share.input }))
		)
		.run();
	tx.update(expenses).set({ recurrenceId: id }).where(eq(expenses.id, expenseId)).run();
}

/** Whether this expense belongs to a series that is still running. */
function inRunningSeries(tx: Transaction, recurrenceId: string | null): boolean {
	if (!recurrenceId) return false;
	return Boolean(
		tx
			.select({ id: expenseRecurrences.id })
			.from(expenseRecurrences)
			.where(and(eq(expenseRecurrences.id, recurrenceId), isNull(expenseRecurrences.stoppedAt)))
			.get()
	);
}

/**
 * Log an expense (→ SPEC §11.3). Any member may log one for anyone, including
 * one they aren't part of: the household trusts itself, and the detail [9e]
 * says who did it. With `repeat`, it is also the first of a series (§11.9).
 * The people in it are told once it has committed (→ `expense-notify.ts`).
 */
export function createExpense(
	householdId: string,
	actorMemberId: string,
	input: ExpenseInput,
	today: CalendarDate,
	repeat: Repeat | null = null
): string {
	const created = db.transaction((tx) => {
		const template = validExpense(tx, householdId, input, today);
		const { description, shares } = template;
		const now = new Date();

		const { id } = tx
			.insert(expenses)
			.values({
				householdId,
				kind: 'expense',
				description,
				category: input.category,
				amountMinor: input.amountMinor,
				date: input.date,
				paidById: input.paidById,
				splitMode: input.splitMode,
				createdByMemberId: actorMemberId,
				updatedByMemberId: actorMemberId,
				createdAt: now,
				updatedAt: now
			})
			.returning({ id: expenses.id })
			.get();

		writeShares(tx, id, shares);
		if (repeat) startSeries(tx, householdId, actorMemberId, id, input, template, repeat, today);
		return id;
	});

	void notifyExpense(householdId, { kind: 'added', expenseId: created, actorMemberId });
	return created;
}

/**
 * Change one expense — only this one, even when it came from a series: the
 * series is edited on its own (→ SPEC §11.9). An expense that isn't part of a
 * running series can start one here with `repeat`. Whoever's share moved is
 * told (→ SPEC §11.11).
 */
export function updateExpense(
	householdId: string,
	actorMemberId: string,
	id: string,
	input: ExpenseInput,
	today: CalendarDate,
	repeat: Repeat | null = null
): void {
	const before = db.transaction((tx) => {
		const row = liveExpense(tx, householdId, id);
		if (row.kind !== 'expense') throw new ExpenseError('not-found');
		const template = validExpense(tx, householdId, input, today, namedIn(tx, row));
		const { description, shares } = template;
		const before = sharesOf(id);

		tx.update(expenses)
			.set({
				description,
				category: input.category,
				amountMinor: input.amountMinor,
				date: input.date,
				paidById: input.paidById,
				splitMode: input.splitMode,
				updatedByMemberId: actorMemberId,
				updatedAt: new Date()
			})
			.where(and(eq(expenses.id, id), eq(expenses.householdId, householdId)))
			.run();

		writeShares(tx, id, shares);
		if (repeat && !inRunningSeries(tx, row.recurrenceId)) {
			startSeries(tx, householdId, actorMemberId, id, input, template, repeat, today);
		}
		return before;
	});

	void notifyExpense(householdId, { kind: 'changed', expenseId: id, actorMemberId, before });
}

function validPayment(
	tx: Transaction,
	householdId: string,
	input: PaymentInput,
	today: CalendarDate,
	keep?: ReadonlySet<string>
): void {
	checkAmount(tx, householdId, input.amountMinor);
	checkDate(input.date, today);
	if (input.fromId === input.toId) throw new ExpenseError('same-person');
	const known = peopleIn(tx, householdId, [input.fromId, input.toId], keep);
	if (!known.has(input.fromId) || !known.has(input.toId)) throw new ExpenseError('person');
}

/**
 * Record that money changed hands outside the app [9d]: a row paid by `from`
 * whose one share is `to`'s (→ DECISIONS #167). The app moves no money; the
 * recipient is told it did (→ SPEC §11.11).
 */
export function createPayment(
	householdId: string,
	actorMemberId: string,
	input: PaymentInput,
	today: CalendarDate
): string {
	const created = db.transaction((tx) => {
		validPayment(tx, householdId, input, today);
		const now = new Date();

		const { id } = tx
			.insert(expenses)
			.values({
				householdId,
				kind: 'payment',
				amountMinor: input.amountMinor,
				date: input.date,
				paidById: input.fromId,
				splitMode: 'amounts',
				createdByMemberId: actorMemberId,
				updatedByMemberId: actorMemberId,
				createdAt: now,
				updatedAt: now
			})
			.returning({ id: expenses.id })
			.get();

		writeShares(tx, id, [{ id: input.toId, shareMinor: input.amountMinor, input: null }]);
		return id;
	});

	void notifyExpense(householdId, { kind: 'paid', expenseId: created, actorMemberId });
	return created;
}

export function updatePayment(
	householdId: string,
	actorMemberId: string,
	id: string,
	input: PaymentInput,
	today: CalendarDate
): void {
	const moved = db.transaction((tx) => {
		const row = liveExpense(tx, householdId, id);
		if (row.kind !== 'payment') throw new ExpenseError('not-found');
		validPayment(tx, householdId, input, today, namedIn(tx, row));
		const before = sharesOf(id);

		tx.update(expenses)
			.set({
				amountMinor: input.amountMinor,
				date: input.date,
				paidById: input.fromId,
				updatedByMemberId: actorMemberId,
				updatedAt: new Date()
			})
			.where(and(eq(expenses.id, id), eq(expenses.householdId, householdId)))
			.run();

		writeShares(tx, id, [{ id: input.toId, shareMinor: input.amountMinor, input: null }]);
		// News to the recipient only when the money changed: who paid, who got
		// it, or how much — not a corrected date (→ SPEC §11.11).
		return (
			row.paidById !== input.fromId ||
			row.amountMinor !== input.amountMinor ||
			before[input.toId] === undefined
		);
	});

	if (moved) void notifyExpense(householdId, { kind: 'paid', expenseId: id, actorMemberId });
}

/**
 * Delete at once, undo for a while (→ SPEC §11.3): the row is only marked, so
 * the undo bar's restore is exact — shares, who logged it, when — rather than a
 * re-creation from whatever the page still had.
 */
export function deleteExpense(householdId: string, id: string): boolean {
	return (
		db
			.update(expenses)
			.set({ deletedAt: new Date() })
			.where(
				and(eq(expenses.id, id), eq(expenses.householdId, householdId), isNull(expenses.deletedAt))
			)
			.run().changes > 0
	);
}

export function restoreExpense(householdId: string, id: string): boolean {
	return (
		db
			.update(expenses)
			.set({ deletedAt: null })
			.where(
				and(
					eq(expenses.id, id),
					eq(expenses.householdId, householdId),
					isNotNull(expenses.deletedAt)
				)
			)
			.run().changes > 0
	);
}

/**
 * What the tab's undo bar names after the detail screen deleted something
 * (→ SPEC §11.3): the row, only if it is this household's and still waiting
 * for its undo — so an old link or a back button can't raise an Undo that
 * would restore nothing.
 */
export function deletedExpense(
	householdId: string,
	id: string
): { id: string; description: string | null } | null {
	const row = db
		.select({ id: expenses.id, description: expenses.description })
		.from(expenses)
		.where(
			and(eq(expenses.id, id), eq(expenses.householdId, householdId), isNotNull(expenses.deletedAt))
		)
		.get();
	return row ?? null;
}

/** The 03:30 cleanup's part (→ `cron.ts`): deletions older than `before` are final. */
export function purgeDeletedExpenses(householdId: string, before: Date): number {
	return db
		.delete(expenses)
		.where(and(eq(expenses.householdId, householdId), lt(expenses.deletedAt, before)))
		.run().changes;
}

/* ── Settings [9c] · Settings → Expenses ──────────────────────────────────── */

export type SplitDefault = {
	mode: DefaultSplitMode;
	/** Person id → weight, only for those in a `percent` / `shares` default. */
	weights: Record<string, number>;
};

export type ExpenseSettings = {
	currency: string;
	splitDefault: SplitDefault;
	/** Once true, the currency can no longer change (→ DECISIONS #170). */
	hasExpenses: boolean;
};

export function getExpenseSettings(householdId: string): ExpenseSettings {
	const household = db
		.select({ currency: households.currency, mode: households.splitDefaultMode })
		.from(households)
		.where(eq(households.id, householdId))
		.get();
	if (!household) throw new ExpenseError('not-found');

	const weights = db
		.select({ id: ledgerPeople.id, weight: ledgerPeople.defaultWeight })
		.from(ledgerPeople)
		.where(
			and(
				eq(ledgerPeople.householdId, householdId),
				isNotNull(ledgerPeople.defaultWeight),
				// Someone who left is in none of the expenses to come.
				isNotNull(ledgerPeople.memberId)
			)
		)
		.all();

	const any = db
		.select({ id: expenses.id })
		.from(expenses)
		.where(eq(expenses.householdId, householdId))
		.limit(1)
		.get();

	return {
		currency: household.currency,
		splitDefault: {
			mode: household.mode,
			weights:
				household.mode === 'equal'
					? {}
					: Object.fromEntries(weights.map((row) => [row.id, row.weight ?? 0]))
		},
		hasExpenses: Boolean(any)
	};
}

/**
 * The split a new expense starts from (→ SPEC §11.5). Any member may set it —
 * from the split sheet's link as much as from Settings — because it only
 * pre-fills a form everyone can change.
 *
 * `percent` must add up to 100% and `shares` must be whole shares, checked by
 * splitting a nominal amount the same way an expense would be.
 */
export function setSplitDefault(
	householdId: string,
	mode: DefaultSplitMode,
	weights: { personId: string; weight: number }[]
): void {
	if (!isDefaultSplitMode(mode)) throw new ExpenseError('split');

	db.transaction((tx) => {
		if (mode !== 'equal') {
			// Current members only: a default is about the expenses to come, and
			// someone who has left won't be in any of them.
			const current = new Set(
				tx
					.select({ id: ledgerPeople.id })
					.from(ledgerPeople)
					.where(and(eq(ledgerPeople.householdId, householdId), isNotNull(ledgerPeople.memberId)))
					.all()
					.map((row) => row.id)
			);
			if (weights.some((row) => !current.has(row.personId))) throw new ExpenseError('person');
			const check = splitAmount(
				10_000,
				mode,
				weights.map((row) => ({ id: row.personId, input: row.weight }))
			);
			if (!check.ok) throw new ExpenseError('split');
		}

		tx.update(households)
			.set({ splitDefaultMode: mode })
			.where(eq(households.id, householdId))
			.run();
		tx.update(ledgerPeople)
			.set({ defaultWeight: null })
			.where(eq(ledgerPeople.householdId, householdId))
			.run();
		if (mode === 'equal') return;
		for (const { personId, weight } of weights) {
			tx.update(ledgerPeople)
				.set({ defaultWeight: weight })
				.where(and(eq(ledgerPeople.id, personId), eq(ledgerPeople.householdId, householdId)))
				.run();
		}
	});
}

/**
 * Owner-only (→ DECISIONS #10), and only while the household has no expenses
 * at all — deleted ones included, since the undo bar can bring one back
 * (→ DECISIONS #170).
 */
export function setCurrency(householdId: string, actorMemberId: string, currency: string): void {
	if (!isCurrency(currency)) throw new ExpenseError('currency');

	db.transaction((tx) => {
		requireOwner(tx, householdId, actorMemberId);
		const any = tx
			.select({ id: expenses.id })
			.from(expenses)
			.where(eq(expenses.householdId, householdId))
			.limit(1)
			.get();
		if (any) throw new ExpenseError('currency-locked');
		tx.update(households).set({ currency }).where(eq(households.id, householdId)).run();
	});
}

/* ── Guests (→ SPEC §11.15, plan 38) ──────────────────────────────────────── */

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

/** One person's balance from the live rows: what they paid minus their shares. */
function balanceOf(tx: Transaction, householdId: string, personId: string): number {
	const paid = tx
		.select({ amountMinor: expenses.amountMinor })
		.from(expenses)
		.where(
			and(
				eq(expenses.householdId, householdId),
				eq(expenses.paidById, personId),
				isNull(expenses.deletedAt)
			)
		)
		.all()
		.reduce((sum, row) => sum + row.amountMinor, 0);
	const owed = tx
		.select({ shareMinor: expenseShares.shareMinor })
		.from(expenseShares)
		.innerJoin(expenses, eq(expenseShares.expenseId, expenses.id))
		.where(
			and(
				eq(expenses.householdId, householdId),
				eq(expenseShares.personId, personId),
				isNull(expenses.deletedAt)
			)
		)
		.all()
		.reduce((sum, row) => sum + row.shareMinor, 0);
	return paid - owed;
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
