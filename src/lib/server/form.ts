/**
 * How an action reads a form (→ ARCHITECTURE "Server patterns", DECISIONS #386).
 * One reader per kind of field, so every action treats a wrong value the same:
 *
 *   - not posted, or empty → `null` ('' for an id), and the action's own default
 *   - readable             → the value, cleaned
 *   - posted, unreadable   → `BadField`, which `formAction` answers with a 400
 *
 * A wrong value is never swapped for another. The length is looked at before
 * anything else is done with it, because one process serves every household
 * (→ DECISIONS #373). Of a field sent twice the first counts; a file in a text
 * field is unreadable. Switches are `form.has(key)`: an unchecked box posts
 * nothing. `tests/conventions/form-readers.test.ts` keeps `form.get` in here.
 */
import { fail, type ActionFailure, type RequestEvent } from '@sveltejs/kit';
import { catalog, type Messages } from '$lib/i18n';
import { addDays, isCalendarDate, type CalendarDate } from '$lib/utils/dates';
import { cleanLine, cleanLines } from '$lib/utils/text';
import { limitMessage } from './limits';

/** A field that was posted and can't be read; `say` is the sentence for it. */
export class BadField extends Error {
	constructor(
		readonly field: string,
		readonly say: (m: Messages) => string = (m) => m.errors.unreadable
	) {
		super(`unreadable form field: ${field}`);
		this.name = 'BadField';
	}
}

/**
 * An action whose fields may be unreadable: a `BadField` out of `run` becomes a
 * 400 under `key`, the name its form reads its error by, and a row too many
 * (→ `limits.ts`) a 409 there. Anything else goes on up. `run` starts with its
 * guard, like every action, and only then reads the form.
 */
export function formAction<E extends RequestEvent, R, K extends string = 'error'>(
	run: (event: E) => R | Promise<R>,
	key = 'error' as K
) {
	return async (event: E): Promise<R | ActionFailure<Record<K, string>>> => {
		try {
			return await run(event);
		} catch (cause) {
			const m = catalog(event.locals.locale);
			if (cause instanceof BadField) {
				return fail(400, { [key]: cause.say(m) } as Record<K, string>);
			}
			return fail(409, { [key]: limitMessage(cause, m) } as Record<K, string>);
		}
	};
}

/** The field as posted, once it is a string of a size worth reading. */
function readRaw(form: FormData, key: string, max: number, tooLong?: BadField): string | null {
	const value = form.get(key);
	if (value === null) return null;
	if (typeof value !== 'string') throw new BadField(key);
	if (value.length > max) throw tooLong ?? new BadField(key);
	return value;
}

/**
 * Text a person typed: cleaned (→ `utils/text.ts`), at most `max` long, counted
 * the way the field's `maxlength` counts. One line, unless `lines`.
 */
export function readText(
	form: FormData,
	key: string,
	{ max, lines = false }: { max: number; lines?: boolean }
): string | null {
	const tooLong = new BadField(key, (m) => m.errors.keepUnder(max));
	// Room for what cleaning takes out: spaces around it, a break's second character.
	const raw = readRaw(form, key, max * 2 + 100, tooLong);
	const text = raw && (lines ? cleanLines(raw) : cleanLine(raw));
	if (text && text.length > max) throw tooLong;
	return text || null;
}

/** Longer than any id here: a UUID is 36, and the demo rows' ids hold two of them and a name. */
export const ID_MAX = 200;

/**
 * An id, or another short word the page posts back (a colour, a mode); '' when
 * there is none, which names nothing. The service decides whose it is.
 */
export function readId(form: FormData, key: string): string {
	return readRaw(form, key, ID_MAX)?.trim() ?? '';
}

/** Several ids or words, each once: a field per id, or one with commas between them. */
export function readIds(form: FormData, key: string, { max }: { max: number }): string[] {
	const posted = form.getAll(key);
	if (posted.length > max) throw new BadField(key);
	const ids = posted.flatMap((value) => {
		if (typeof value !== 'string' || value.length > max * (ID_MAX + 1)) throw new BadField(key);
		return value.split(',').map((id) => id.trim());
	});
	const unique = [...new Set(ids.filter(Boolean))];
	if (unique.length > max || unique.some((id) => id.length > ID_MAX)) throw new BadField(key);
	return unique;
}

/** Past what any one row of a form holds (a step and its links are under 15,000). */
const ROW_CHARS_MAX = 20_000;
const ROWS_MAX = 1_000;

/** One value per row of a form that lines its rows up by position: as posted, repeats and all. */
export function readRows(form: FormData, key: string): string[] {
	const rows = form.getAll(key);
	if (rows.length > ROWS_MAX) throw new BadField(key);
	return rows.map((row) => {
		if (typeof row !== 'string' || row.length > ROW_CHARS_MAX) throw new BadField(key);
		return row;
	});
}

/** A number from `min` to `max`, "1,5" and "1.5" alike; digits only, so no 0x10 and no 1e3. */
export function readNumber(
	form: FormData,
	key: string,
	{ min, max, whole = false }: { min: number; max: number; whole?: boolean }
): number | null {
	const bad = new BadField(key, (m) => m.errors.numberBetween(min, max, whole));
	const text = readRaw(form, key, 40, bad)?.trim();
	if (!text) return null;
	if (!/^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(text)) throw bad;
	const value = Number(text.replace(',', '.'));
	if (value < min || value > max || (whole && !Number.isInteger(value))) throw bad;
	// "-0" is a 0.
	return value + 0;
}

/**
 * A calendar date, from `back` days before `today` to `ahead` days after it.
 * `keep` is one that may stand although it is out of range: the task's own, or
 * a chore two years overdue couldn't be renamed.
 */
export function readDate(
	form: FormData,
	key: string,
	range: { today: CalendarDate; back: number; ahead: number; keep?: CalendarDate | null }
): CalendarDate | null {
	const from = addDays(range.today, -range.back);
	const to = addDays(range.today, range.ahead);
	const bad = new BadField(key, (m) =>
		m.errors.dateBetween(m.date.short(from, true), m.date.short(to, true))
	);
	const date = readRaw(form, key, ID_MAX, bad)?.trim();
	if (!date) return null;
	if (date === range.keep) return date;
	if (!isCalendarDate(date) || date < from || date > to) throw bad;
	return date;
}

/** One of `values`, as a select or a row of chips posts it. */
export function readOneOf<T extends string>(
	form: FormData,
	key: string,
	values: readonly T[]
): T | null {
	const value = readId(form, key);
	if (!value) return null;
	const known = values.find((one) => one === value);
	if (known === undefined) throw new BadField(key);
	return known;
}

/** What a page posts back as JSON; undefined when it isn't any, or is missing. Its shape is unchecked. */
export function readJson(form: FormData, key: string, { maxChars }: { maxChars: number }): unknown {
	const raw = form.get(key);
	if (typeof raw !== 'string' || raw.length > maxChars) return undefined;
	try {
		return JSON.parse(raw);
	} catch {
		return undefined;
	}
}
