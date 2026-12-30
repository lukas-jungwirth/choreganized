/**
 * All activity's filters [9f] (→ SPEC §11.12): what they are, the address that
 * carries them, which dates a time preset covers, and whether the list under it
 * is grouped by day or by month. Shared by the service that filters and the sheet
 * that says "November · grouped by day", so the two can't disagree.
 */
import { addDays, addInterval, daysBetween, startOfMonth, type CalendarDate } from './dates';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from './expenses';

/** In the order the Time sheet lists them; `custom` is "Pick dates…". */
export const HISTORY_RANGES = [
	'all',
	'thisMonth',
	'lastMonth',
	'last3Months',
	'thisYear',
	'custom'
] as const;

export type HistoryRange = (typeof HISTORY_RANGES)[number];

export function isHistoryRange(value: unknown): value is HistoryRange {
	return HISTORY_RANGES.includes(value as HistoryRange);
}

/** Settle-ups sit at the end of the category list, as if they were one. */
export const PAYMENTS_ONLY = 'payments';

/** What the category filter can hold: any of the categories, and settle-ups. */
export type HistoryCategory = ExpenseCategory | typeof PAYMENTS_ONLY;

/** In the order the Category sheet lists them. */
export const HISTORY_CATEGORIES: readonly HistoryCategory[] = [
	...EXPENSE_CATEGORIES,
	PAYMENTS_ONLY
];

/**
 * `?category=` as it arrives — repeated, in any order, with strays — as the
 * known ones in list order, once each.
 */
export function parseHistoryCategories(values: readonly string[]): HistoryCategory[] {
	return HISTORY_CATEGORIES.filter((key) => values.includes(key));
}

/** `categories` with one ticked or unticked, in the sheet's order. */
export function toggleHistoryCategory(
	categories: readonly HistoryCategory[],
	key: HistoryCategory
): HistoryCategory[] {
	const picked = new Set(categories);
	if (!picked.delete(key)) picked.add(key);
	return HISTORY_CATEGORIES.filter((each) => picked.has(each));
}

/** What All activity is narrowed to. */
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

/** Every filter but the search, off. */
export const NO_HISTORY_FILTERS: Omit<HistoryFilters, 'query'> = {
	range: 'all',
	start: null,
	end: null,
	payerId: null,
	categories: []
};

/** Whether anything narrows the list, the search included. */
export function isHistoryFiltered(filters: HistoryFilters): boolean {
	return (
		filters.query !== '' ||
		filters.range !== 'all' ||
		filters.payerId !== null ||
		filters.categories.length > 0
	);
}

/**
 * The query string these filters are, as the page's `load` reads it back: only
 * what is set, and `from` for the oldest month shown.
 */
export function historyHref(filters: HistoryFilters, from?: CalendarDate): string {
	const params = new URLSearchParams();
	if (filters.query) params.set('q', filters.query);
	if (filters.range !== 'all') params.set('time', filters.range);
	if (filters.range === 'custom' && filters.start) params.set('start', filters.start);
	if (filters.range === 'custom' && filters.end) params.set('end', filters.end);
	if (filters.payerId) params.set('payer', filters.payerId);
	for (const key of filters.categories) params.append('category', key);
	if (from) params.set('from', from);
	return `?${params}`;
}

export type HistoryPeriod = {
	/** Inclusive; null is open-ended. */
	from: CalendarDate | null;
	to: CalendarDate | null;
	/** A month or less reads best a day at a time; anything longer, a month at a time. */
	byDay: boolean;
};

/** Longest span still grouped by day: the longest month. */
const DAY_GROUPING_MAX_DAYS = 31;

function endOfMonth(date: CalendarDate): CalendarDate {
	return addDays(addInterval(startOfMonth(date), 1, 'month'), -1);
}

/**
 * The dates `range` covers on `today`. Calendar presets run to the end of their
 * month or year, so an expense logged with a date later this month still counts
 * as this month's. `custom` takes `start`/`end` in either order, and either may
 * be missing.
 */
export function historyPeriod(
	range: HistoryRange,
	today: CalendarDate,
	start: CalendarDate | null = null,
	end: CalendarDate | null = null
): HistoryPeriod {
	const month = startOfMonth(today);
	switch (range) {
		case 'all':
			return { from: null, to: null, byDay: false };
		case 'thisMonth':
			return { from: month, to: endOfMonth(month), byDay: true };
		case 'lastMonth': {
			const last = addInterval(month, -1, 'month');
			return { from: last, to: endOfMonth(last), byDay: true };
		}
		case 'last3Months':
			return { from: addInterval(month, -2, 'month'), to: endOfMonth(month), byDay: false };
		case 'thisYear':
			return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31`, byDay: false };
		case 'custom': {
			const [from, to] = start && end && start > end ? [end, start] : [start, end];
			const byDay = from !== null && to !== null && daysBetween(from, to) < DAY_GROUPING_MAX_DAYS;
			return { from, to, byDay };
		}
	}
}

/** The catalog's words for a month and a run of months (`m.date`). */
type MonthWords = {
	monthName: (date: CalendarDate, today: CalendarDate) => string;
	monthRange: (from: CalendarDate, to: CalendarDate) => string;
};

/** What a preset covers, in words: "November", "Sep – Nov", "2026"; null for the others. */
export function rangeInWords(
	range: HistoryRange,
	today: CalendarDate,
	words: MonthWords
): string | null {
	const { from, to } = historyPeriod(range, today);
	if (range === 'thisMonth' || range === 'lastMonth') return words.monthName(from!, today);
	if (range === 'last3Months') return words.monthRange(from!, to!);
	if (range === 'thisYear') return today.slice(0, 4);
	return null;
}
