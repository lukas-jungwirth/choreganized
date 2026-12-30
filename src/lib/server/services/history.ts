/**
 * What the household has done (→ SPEC §5.8): the feed of completed chores, the
 * points, and how the recurring chores divide up.
 *
 * Nothing here is stored: it is all read from the `task_completions` rows, and
 * the split from the tasks themselves. The feed is grouped by the
 * household-local day a completion fell on, newest first, and pages by *month*: a
 * "load more" that hands you a fortnight of scrolling has no landmark to stop at,
 * whereas "Show June" is a page you can picture before you tap it. The window
 * lives in the URL (`?from=YYYY-MM-01`), so it survives a refresh, a share and a
 * back button, and works with no JavaScript at all.
 *
 * The `Podium` types below outlived the podium's place on screen: it's now a
 * design-kit component only (the points board took the History screen), and the
 * kit renders it from mock data — so no producer lives here any more.
 */
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { catalog } from '$lib/i18n';
import {
	formatTimeIn,
	isCalendarDate,
	startOfMonth,
	toCalendarDate,
	zonedStartOfDay,
	type CalendarDate
} from '$lib/utils/dates';
import { db } from '../db';
import { members, taskCompletions, tasks } from '../db/schema';
import type { TaskContext } from './tasks';

/* ── Podium ───────────────────────────────────────────────────────────────── */

export type PodiumEntry = {
	memberId: string;
	displayName: string;
	color: string;
	points: number;
	/** Competition rank, 1-based: equal scores share a rank and the next one skips. */
	rank: number;
	/** Where the column stands left-to-right — 1st in the middle [8a]. */
	position: number;
	/** The crown. Exactly one per podium, and none while nobody has scored. */
	crowned: boolean;
};

export type Podium = {
	/** Every member, best first. Order is the ranking; `position` is the layout. */
	entries: PodiumEntry[];
	/** "resets Aug 1" — the first of next month, when the count starts over. */
	resetsOn: CalendarDate;
	/**
	 * Nobody has scored this month yet — the 1st, or a quiet household. The
	 * podium still stands (the members and their zeroes are the honest answer),
	 * but there is no winner to crown and no ranking to imply.
	 */
	leaderless: boolean;
};

/* ── Completed feed ───────────────────────────────────────────────────────── */

export type FeedDoer = {
	/** The snapshot, so a departed housemate keeps their name in the feed. */
	name: string;
	/** From the *current* member row; null once that housemate has left. */
	color: string | null;
};

export type FeedEntry = {
	/** The completion's group, or the row's own id from before groups existed. */
	id: string;
	taskName: string;
	/** Who did it, in join order. More than one = done together (→ SPEC §5.4). */
	doers: FeedDoer[];
	/** What each doer got: the whole task alone, their share together. */
	points: number;
	/** Household-local clock time, e.g. "8:20". */
	time: string;
};

/** One `task_completions` row with its member, as both feeds read it. */
export type CompletionRow = {
	id: string;
	groupId: string | null;
	taskName: string;
	memberName: string;
	memberColor: string | null;
	memberJoinedAt: Date | null;
	points: number;
	completedAt: Date;
};

/** The columns of a `CompletionRow`, for a select joined to `members`. */
export const completionRowColumns = {
	id: taskCompletions.id,
	groupId: taskCompletions.groupId,
	taskName: taskCompletions.taskName,
	memberName: taskCompletions.memberName,
	memberColor: members.color,
	memberJoinedAt: members.joinedAt,
	points: taskCompletions.points,
	completedAt: taskCompletions.completedAt
};

/**
 * Rows → feed entries: every doer's row of one completion becomes a single
 * line (→ SPEC §5.8). Shared by the History feed and Home's activity card, so a
 * task done together reads the same in both. Order is the rows' own, by each
 * group's first row; inside a group the doers stand in join order, departed
 * housemates last.
 */
export function groupCompletions(
	rows: CompletionRow[]
): (Omit<FeedEntry, 'time'> & { completedAt: Date })[] {
	const groups = new Map<string, CompletionRow[]>();

	for (const row of rows) {
		const key = row.groupId ?? row.id;
		const group = groups.get(key);
		if (group) group.push(row);
		else groups.set(key, [row]);
	}

	return [...groups].map(([id, group]) => ({
		id,
		taskName: group[0].taskName,
		doers: group
			.toSorted(
				(a, b) =>
					(a.memberJoinedAt?.getTime() ?? Infinity) - (b.memberJoinedAt?.getTime() ?? Infinity) ||
					a.id.localeCompare(b.id)
			)
			.map((row) => ({ name: row.memberName, color: row.memberColor })),
		points: group[0].points,
		completedAt: group[0].completedAt
	}));
}

export type FeedDay = {
	date: CalendarDate;
	/** "Today" · "Yesterday" · "Mon 14 Jul". */
	label: string;
	entries: FeedEntry[];
};

export type CompletedFeed = {
	/** Newest day first; days with nothing in them simply aren't here. */
	days: FeedDay[];
	/** The month the window opens on, as its 1st — what `?from=` echoes back. */
	from: CalendarDate;
	/**
	 * The next month back that actually holds something, for "Show June".
	 * Null once the window reaches the household's first completion.
	 */
	older: { from: CalendarDate; label: string } | null;
};

/**
 * The completed feed from the start of `from`'s month up to now, grouped by the
 * household-local day each completion fell on (→ SPEC §5.8). Skips never appear
 * — they're bookkeeping, not something to look back on (→ SPEC §5.3).
 *
 * `from` is whatever arrived in the query string: anything that isn't a
 * calendar date this household could have completions in falls back to the
 * current month, so a hand-edited URL shows the default rather than an error.
 */
export function getCompletedFeed(
	householdId: string,
	context: TaskContext,
	from: unknown
): CompletedFeed {
	const thisMonth = startOfMonth(context.today);
	// A future month would be an empty window with no way back, so anything
	// ahead of this one is read as "no paging asked for".
	const requested = isCalendarDate(from) && from < thisMonth ? startOfMonth(from) : thisMonth;
	const windowStart = zonedStartOfDay(requested, context.timezone);

	const rows = db
		.select(completionRowColumns)
		.from(taskCompletions)
		.leftJoin(members, eq(taskCompletions.memberId, members.id))
		.where(
			and(
				eq(taskCompletions.householdId, householdId),
				eq(taskCompletions.action, 'done'),
				gte(taskCompletions.completedAt, windowStart)
			)
		)
		// `id` breaks ties for completions logged in the same millisecond.
		.orderBy(desc(taskCompletions.completedAt), desc(taskCompletions.id))
		.all();

	const days: FeedDay[] = [];
	let day: FeedDay | undefined;

	for (const { completedAt, ...entry } of groupCompletions(rows)) {
		const date = toCalendarDate(completedAt, context.timezone);

		// Rows arrive newest first, so the only group a completion can join is the
		// one being built — no lookup table, and the days come out in feed order.
		if (!day || day.date !== date) {
			day = {
				date,
				label: catalog(context.locale).date.dayLabel(date, context.today),
				entries: []
			};
			days.push(day);
		}

		day.entries.push({ ...entry, time: formatTimeIn(completedAt, context.timezone) });
	}

	return {
		days,
		from: requested,
		older: olderMonth(householdId, windowStart, context)
	};
}

/**
 * The most recent month *before* the window that has anything in it, so "load
 * more" always reveals something. Walking back a calendar month at a time would
 * make a household that went quiet over the summer take three taps to show one
 * June evening; asking the table where the next completion actually is takes
 * one (→ the index on `(householdId, completedAt)`).
 */
function olderMonth(
	householdId: string,
	windowStart: Date,
	context: TaskContext
): { from: CalendarDate; label: string } | null {
	const row = db
		.select({ at: sql<number | null>`max(${taskCompletions.completedAt})` })
		.from(taskCompletions)
		.where(
			and(
				eq(taskCompletions.householdId, householdId),
				eq(taskCompletions.action, 'done'),
				lt(taskCompletions.completedAt, windowStart)
			)
		)
		.get();

	// `max()` over no rows is a single NULL, not an empty result.
	if (row?.at == null) return null;

	const from = startOfMonth(toCalendarDate(new Date(row.at), context.timezone));

	return { from, label: catalog(context.locale).date.monthName(from, context.today) };
}

/* ── Points ───────────────────────────────────────────────────────────────── */

/**
 * Points scored per member since `since`, or over all time when it's null — the
 * History → Points board's totals for its timeframe toggle (→ SPEC §5.8). Skips
 * are worth nothing and aren't achievements (→ SPEC §5.3), so `done` only.
 *
 * Completions whose member has left keep their points in the table but not in
 * this map: the points stayed with the house, the row they'd sit on is gone.
 */
export function pointsByMemberSince(householdId: string, since: Date | null): Map<string, number> {
	const totals = db
		.select({
			memberId: taskCompletions.memberId,
			points: sql<number>`sum(${taskCompletions.points})`.mapWith(Number)
		})
		.from(taskCompletions)
		.where(
			and(
				eq(taskCompletions.householdId, householdId),
				eq(taskCompletions.action, 'done'),
				// `and` drops an undefined arm, so "all time" is simply no lower bound.
				since ? gte(taskCompletions.completedAt, since) : undefined
			)
		)
		.groupBy(taskCompletions.memberId)
		.all();

	return new Map(
		totals
			.filter((row): row is { memberId: string; points: number } => row.memberId !== null)
			.map((row) => [row.memberId, row.points])
	);
}

/**
 * Points scored this household-local calendar month, per member — Home's
 * standings strip [8b] and the members screen. The
 * month is derived from the completion timestamps: no reset job, and every past
 * month stays answerable (→ DECISIONS #9).
 */
export function monthPointsByMember(
	householdId: string,
	context: TaskContext
): Map<string, number> {
	return pointsByMemberSince(
		householdId,
		zonedStartOfDay(startOfMonth(context.today), context.timezone)
	);
}

/* ── Stats [8a] ─────────────────────────────────────────────────────────────── */

/** A completions count — the To do screen's "N done this week" summary line. */
export function countDoneSince(householdId: string, since: Date): number {
	const row = db
		// A task done together is one thing done, however many rows share it.
		.select({
			n: sql<number>`count(distinct coalesce(${taskCompletions.groupId}, ${taskCompletions.id}))`
		})
		.from(taskCompletions)
		.where(
			and(
				eq(taskCompletions.householdId, householdId),
				eq(taskCompletions.action, 'done'),
				gte(taskCompletions.completedAt, since)
			)
		)
		.get();

	return row?.n ?? 0;
}

/**
 * Whether the household has ever ticked anything off — gates the To do screen's
 * link across to History, so a house that has cleared its list still has a way in
 * (`limit(1)`, so it's an existence check, not a count).
 */
export function hasCompletions(householdId: string): boolean {
	const row = db
		.select({ id: taskCompletions.id })
		.from(taskCompletions)
		.where(and(eq(taskCompletions.householdId, householdId), eq(taskCompletions.action, 'done')))
		.limit(1)
		.get();

	return row !== undefined;
}

export type ChoreShare = {
	memberId: string;
	displayName: string;
	color: string;
	/** 0–1: this member's slice of the scheduled recurring load. */
	share: number;
};

/**
 * How the *recurring* plan divides up, by design (→ SPEC §5.8, DECISIONS #117).
 * Not history — this reads the current tasks and asks who's on the hook for what,
 * weighted by effort × how often it comes round, so a daily 5-pointer counts for
 * more than a monthly 40. A fixed assignee carries their task alone; a rotating
 * task and an "Anyone" task are shared equally across the household. One-offs
 * aren't part of the rota and a 0-point chore is no load, so both sit it out.
 */
export function choreSplit(
	householdId: string,
	roster: { id: string; displayName: string; color: string }[]
): ChoreShare[] {
	const rows = db
		.select({
			points: tasks.points,
			recurUnit: tasks.recurUnit,
			recurInterval: tasks.recurInterval,
			assigneeMemberId: tasks.assigneeMemberId,
			rotate: tasks.rotate
		})
		.from(tasks)
		.where(eq(tasks.householdId, householdId))
		.all();

	const load = new Map<string, number>(roster.map((member) => [member.id, 0]));

	for (const task of rows) {
		if (task.recurUnit === 'none') continue;

		// Effort per day: points ÷ (interval × days-per-unit). Any consistent unit
		// works — the shares are normalised at the end.
		const unitDays = task.recurUnit === 'day' ? 1 : task.recurUnit === 'week' ? 7 : 30;
		const weight = task.points / (task.recurInterval * unitDays);
		if (weight === 0) continue;

		const owner = task.assigneeMemberId;
		if (owner !== null && !task.rotate && load.has(owner)) {
			load.set(owner, load.get(owner)! + weight);
		} else {
			// Rotating, "Anyone", or an assignee who has since left: shared equally.
			const each = weight / roster.length;
			for (const member of roster) load.set(member.id, load.get(member.id)! + each);
		}
	}

	const total = [...load.values()].reduce((sum, value) => sum + value, 0);

	return roster.map((member) => ({
		memberId: member.id,
		displayName: member.displayName,
		color: member.color,
		share: total > 0 ? load.get(member.id)! / total : 0
	}));
}
