/**
 * The expense form actions, shared by every screen that posts them (→ SPEC §11):
 * the tab [9a] and the detail [9e] both save, pay and delete; the tab and
 * Settings both set the default split and the currency. One handler each, so
 * the two copies of a form can't drift into two rules.
 *
 * Thin, like every action here: guard, read the form, call the service, map its
 * `ExpenseError` (or a field that can't be read) to a sentence. The service
 * re-checks everything — a form field is a claim, not a fact.
 */
import { fail, type RequestEvent } from '@sveltejs/kit';
import { catalog, type Messages } from '$lib/i18n';
import {
	BadField,
	readDate,
	readId,
	readJson,
	readNumber,
	readOneOf,
	readText
} from '$lib/server/form';
import { requireMember } from '$lib/server/guards';
import { limitMessage } from '$lib/server/limits';
import {
	createExpense,
	createPayment,
	deleteExpense,
	ExpenseError,
	reminders,
	getExpenseSettings,
	restoreExpense,
	setCurrency,
	setSplitDefault,
	updateExpense,
	updatePayment,
	type ExpenseErrorCode
} from '$lib/server/services/expenses';
import {
	addGuest,
	removeGuest,
	guestShareToken,
	renewGuestShareToken,
	renameGuest,
	setGuestIncludeInNew
} from '$lib/server/services/expense-guests';
import { stopSeries, updateSeries } from '$lib/server/services/expense-recurrences';
import { sendNotices } from '$lib/server/services/expense-notify';
import { getHousehold, HouseholdError } from '$lib/server/services/household';
import { isCalendarDate, todayIn } from '$lib/utils/dates';
import { DISPLAY_NAME_MAX } from '$lib/utils/household';
import {
	EXPENSE_DESCRIPTION_MAX,
	GUESTS_MAX,
	isDefaultSplitMode,
	isExpenseCategory,
	isSplitMode,
	REPEAT_INTERVAL_MAX,
	REPEAT_UNITS,
	type Repeat
} from '$lib/utils/expenses';
import { parseAmount, type SplitRow } from '$lib/utils/money';

/** Far past eight members and ten guests, former ones included. */
const SPLIT_ROWS_MAX = 100;

type Errors = Messages['expenses']['errors'];
/** The messages that are plain text; the two with a limit in them are below. */
type PlainError = { [K in keyof Errors]: Errors[K] extends string ? K : never }[keyof Errors];

const MESSAGE: Record<Exclude<ExpenseErrorCode, 'guest-name' | 'guest-limit'>, PlainError> = {
	amount: 'amount',
	description: 'description',
	date: 'date',
	person: 'person',
	split: 'split',
	'same-person': 'samePerson',
	'not-found': 'notFound',
	currency: 'currency',
	'currency-locked': 'currencyLocked',
	'next-date': 'nextDate',
	'date-too-old': 'dateTooOld',
	'series-start': 'seriesStart',
	'series-person': 'seriesPerson',
	'guest-name-taken': 'guestNameTaken',
	'guest-balance': 'guestBalance'
};

function failWith(event: RequestEvent, error: unknown) {
	const m = catalog(event.locals.locale);
	if (error instanceof BadField) return fail(400, { error: error.say(m) });
	if (!(error instanceof ExpenseError)) return fail(409, { error: limitMessage(error, m) });
	const { errors } = m.expenses;
	return fail(400, {
		error:
			error.code === 'guest-name'
				? errors.guestName(DISPLAY_NAME_MAX)
				: error.code === 'guest-limit'
					? errors.guestLimit(GUESTS_MAX)
					: errors[MESSAGE[error.code]]
	});
}

function context(event: RequestEvent) {
	const { householdId, member } = requireMember(event);
	const household = getHousehold(householdId);
	if (!household) throw new ExpenseError('not-found');
	return {
		householdId,
		member,
		today: todayIn(household.timezone),
		currency: household.currency
	};
}

/**
 * `[{ "id": "…", "input": 3000 }, …]` — everyone in the split and what was typed
 * for them. Anything that isn't that shape, or holds more people than a
 * household and its guests ever are, is an empty split, which the service
 * refuses with the sentence for it.
 */
function readSplit(form: FormData): SplitRow[] {
	const parsed = readJson(form, 'split', { maxChars: 20_000 });
	if (!Array.isArray(parsed) || parsed.length > SPLIT_ROWS_MAX) return [];
	return parsed
		.filter(
			(row): row is { id: string; input: unknown } =>
				typeof row === 'object' && row !== null && typeof row.id === 'string'
		)
		.map((row) => ({
			id: row.id,
			input: typeof row.input === 'number' && Number.isFinite(row.input) ? row.input : null
		}));
}

function readAmount(form: FormData, currency: string): number {
	const amount = parseAmount(readText(form, 'amount', { max: 40 }) ?? '', currency);
	if (amount === null) throw new ExpenseError('amount');
	return amount;
}

/**
 * How often it repeats, "never" and a missing field both being null. A repeat
 * that can't be read is refused: saved without it, nobody would notice until
 * the rent is missing.
 */
function repeatFrom(form: FormData, key: string): Repeat | null {
	const unit = readOneOf(form, key, ['never', ...REPEAT_UNITS]);
	if (!unit || unit === 'never') return null;
	const interval = readNumber(form, 'interval', { min: 1, max: REPEAT_INTERVAL_MAX, whole: true });
	return { unit, interval: interval ?? 1 };
}

/** The day it was paid: any real one here, the service says which are too old or to come. */
function readDay(form: FormData): string | null {
	const day = readId(form, 'date');
	if (day && !isCalendarDate(day)) throw new BadField('date');
	return day || null;
}

/** What [9b] and the series sheet share: the expense minus its date. */
function readTemplate(form: FormData, currency: string) {
	const category = readId(form, 'category');
	const splitMode = readId(form, 'splitMode');
	if (!isExpenseCategory(category) || !isSplitMode(splitMode)) throw new ExpenseError('split');

	return {
		description: readText(form, 'description', { max: EXPENSE_DESCRIPTION_MAX }) ?? '',
		category,
		amountMinor: readAmount(form, currency),
		paidById: readId(form, 'paidById'),
		splitMode,
		rows: readSplit(form)
	};
}

/**
 * Create or update an expense [9b]; `id` decides which. `repeat` — `week`,
 * `month` or `year`, every `interval` of them — also starts a series from it
 * (→ SPEC §11.9); the Repeats row's "Never" starts none.
 */
export async function saveExpenseAction(event: RequestEvent) {
	try {
		const { householdId, member, today, currency } = context(event);
		const form = await event.request.formData();
		const input = {
			...readTemplate(form, currency),
			date: readDay(form) ?? today
		};
		const repeat = repeatFrom(form, 'repeat');

		const id = readId(form, 'id');
		if (id) {
			updateExpense(householdId, member.id, id, input, today, repeat);
			return { saved: id };
		}
		return { saved: createExpense(householdId, member.id, input, today, repeat) };
	} catch (error) {
		return failWith(event, error);
	}
}

/** "Edit series" [9h-stop] [9e]: the template and when the next one is due. */
export async function saveSeriesAction(event: RequestEvent) {
	try {
		const { householdId, today, currency } = context(event);
		const form = await event.request.formData();
		const repeat = repeatFrom(form, 'unit');
		if (!repeat) throw new ExpenseError('split');

		const id = readId(form, 'id');
		updateSeries(
			householdId,
			id,
			{
				...readTemplate(form, currency),
				...repeat,
				// "Every 99 years" is a repeat too; the service refuses one before today.
				nextDate: readDate(form, 'nextDate', { today, back: 366, ahead: 36_600 }) ?? ''
			},
			today
		);
		return { saved: id };
	} catch (error) {
		return failWith(event, error);
	}
}

/** "Stop repeating" [9h-stop]. */
export async function stopSeriesAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const id = readId(await event.request.formData(), 'id');
		return { stopped: stopSeries(householdId, id) ? id : null };
	} catch (error) {
		return failWith(event, error);
	}
}

/** Create or update a payment [9d]. */
export async function savePaymentAction(event: RequestEvent) {
	try {
		const { householdId, member, today, currency } = context(event);
		const form = await event.request.formData();
		const input = {
			fromId: readId(form, 'fromId'),
			toId: readId(form, 'toId'),
			amountMinor: readAmount(form, currency),
			date: readDay(form) ?? today
		};

		const id = readId(form, 'id');
		if (id) {
			updatePayment(householdId, member.id, id, input, today);
			return { saved: id };
		}
		return { saved: createPayment(householdId, member.id, input, today) };
	} catch (error) {
		return failWith(event, error);
	}
}

export async function deleteExpenseAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const id = readId(await event.request.formData(), 'id');
		return { deleted: deleteExpense(householdId, id) ? id : null };
	} catch (error) {
		return failWith(event, error);
	}
}

export async function restoreExpenseAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const id = readId(await event.request.formData(), 'id');
		return { restored: restoreExpense(householdId, id) };
	} catch (error) {
		return failWith(event, error);
	}
}

/**
 * Remind / Remind everyone on the balance card [10a]: a nudge to whoever owes
 * the reader, or just `personId`. Answers with the people it reached, so the
 * card says "Reminded" only to those who will actually hear it, and with
 * whether anybody still owes at all — the card may be older than the ledger.
 */
export async function remindAction(event: RequestEvent) {
	try {
		const { householdId, member } = requireMember(event);
		const personId = readId(await event.request.formData(), 'personId') || null;
		const { owing, notices } = reminders(householdId, member.id, personId);
		// Fire-and-forget like every push: a slow push service must not hold the tap.
		void sendNotices(notices).catch((error) => console.error('[push] reminder failed:', error));
		return { owing, reminded: notices.map((notice) => notice.personId) };
	} catch (error) {
		return failWith(event, error);
	}
}

/**
 * The household's default split [9c] / Settings → Expenses: a mode and, for
 * `percent` / `shares`, the same JSON rows an expense posts.
 */
export async function splitDefaultAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const mode = readId(form, 'mode');
		if (!isDefaultSplitMode(mode)) throw new ExpenseError('split');

		setSplitDefault(
			householdId,
			mode,
			readSplit(form).map((row) => ({ personId: row.id, weight: row.input ?? 0 }))
		);
		return { splitDefault: getExpenseSettings(householdId).splitDefault };
	} catch (error) {
		return failWith(event, error);
	}
}

/**
 * Add a guest [G2] (→ SPEC §11.15), from the split sheet, the payer picker or
 * Expense settings. Answers the new person's id: the sheet it came from ticks
 * them in or makes them the payer.
 */
export async function addGuestAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		return {
			guestId: addGuest(householdId, readText(form, 'name', { max: DISPLAY_NAME_MAX }) ?? '')
		};
	} catch (error) {
		return failWith(event, error);
	}
}

/** The guest sheet [G5]: a new name, and "Include in new expenses". */
export async function updateGuestAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const guestId = readId(form, 'guestId');
		// The sheet's two forms each post one of these.
		if (form.has('name')) {
			const name = readText(form, 'name', { max: DISPLAY_NAME_MAX }) ?? '';
			renameGuest(householdId, guestId, name);
		}
		const include = readOneOf(form, 'includeInNew', ['on', 'off']);
		if (include) setGuestIncludeInNew(householdId, guestId, include === 'on');
		return { guestSaved: guestId };
	} catch (error) {
		return failWith(event, error);
	}
}

/**
 * The guest's link [G5]: the token, asked for as the guest's sheet opens, made
 * the first time and the same one after that. The sheet builds the address from it.
 */
export async function guestLinkAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		return { token: guestShareToken(householdId, readId(form, 'guestId')) };
	} catch (error) {
		return failWith(event, error);
	}
}

/** "Make a new link" [G5], after its confirm: the old link stops working. */
export async function renewGuestLinkAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		return { token: renewGuestShareToken(householdId, readId(form, 'guestId')) };
	} catch (error) {
		return failWith(event, error);
	}
}

/** "Remove guest" [G5], once they are settled up. */
export async function removeGuestAction(event: RequestEvent) {
	try {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const guestId = readId(form, 'guestId');
		removeGuest(householdId, guestId);
		return { guestRemoved: guestId };
	} catch (error) {
		return failWith(event, error);
	}
}

/** Owner-only, and only before the first expense (→ DECISIONS #170). */
export async function currencyAction(event: RequestEvent) {
	try {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		setCurrency(householdId, member.id, readId(form, 'currency'));
		return { currency: true };
	} catch (error) {
		if (error instanceof HouseholdError && error.code === 'not-owner') {
			return fail(403, { error: catalog(event.locals.locale).expenses.settings.ownerOnly });
		}
		return failWith(event, error);
	}
}
