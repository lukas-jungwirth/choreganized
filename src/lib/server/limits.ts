/**
 * How many rows one household (or one member) may make (→ DECISIONS #385).
 *
 * The server is shared: its disk, its backups and the public repository the
 * feedback ends up in. The numbers are far past what any household reaches, so
 * nobody meets one by living with the app.
 *
 * Only adding asks. A household that is over a number keeps every row and can
 * still edit and delete. What the app writes itself doesn't ask either: the
 * demo rows, the next expense of a series, an undo.
 */
import { count, type SQL } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Messages } from '$lib/i18n';
import type { db } from './db';

export const LIMITS = {
	lists: 50,
	/** Bought ones included, until the nightly cleanup. */
	items: 1000,
	tasks: 500,
	recipes: 2000,
	mealsPerDay: 20,
	units: 100,
	/** The learned ones included, most of which Settings doesn't show yet. */
	staples: 2000,
	/** Payments and deleted ones included, until those are purged. */
	expenses: 20_000,
	/** Per member. */
	feedbackPerDay: 20,
	/** Per member; one more closes the oldest instead of being refused (→ `live.ts`). */
	liveStreams: 10
} as const;

/** The limits that refuse; `liveStreams` makes room instead. */
export type RowLimit = Exclude<keyof typeof LIMITS, 'liveStreams'>;

export class LimitError extends Error {
	constructor(readonly limit: RowLimit) {
		super(`limit reached: ${limit}`);
		this.name = 'LimitError';
	}
}

/** Whether `adding` rows still fit beside those of `table` that match `where`. */
export function hasRoom(
	tx: Pick<typeof db, 'select'>,
	limit: RowLimit,
	table: SQLiteTable,
	where: SQL | undefined,
	adding = 1
): boolean {
	if (adding === 0) return true;
	const there = tx.select({ rows: count() }).from(table).where(where).get()?.rows ?? 0;
	return there + adding <= LIMITS[limit];
}

/** `hasRoom` or a `LimitError`. Called right before the insert, in its transaction if it has one. */
export function checkRoom(...asked: Parameters<typeof hasRoom>): void {
	if (!hasRoom(...asked)) throw new LimitError(asked[1]);
}

/** The sentence for a refused add, thrown on if it isn't one. `formAction` asks for most of them. */
export function limitMessage(cause: unknown, m: Messages): string {
	if (!(cause instanceof LimitError)) throw cause;
	return m.errors.limitReached(LIMITS[cause.limit]);
}
