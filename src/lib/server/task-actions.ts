/**
 * The task actions more than one screen posts (→ SPEC §5): Home's next-chore
 * card [8b] and the Tasks list tick off, undo and snooze the same way, and the
 * holiday pause is in Settings too. Spread into each route's `actions`, like
 * `shopping-actions.ts`: a chore ticked off here and one ticked off there are
 * the same event.
 *
 * Every action asks for the household's `today` itself rather than trusting one
 * from the browser: the due date a completion lands on is the household's
 * business, not the phone's.
 */
import { fail, type RequestEvent } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { todayIn } from '$lib/utils/dates';
import { formAction, readDate, readId, readIds, readJson } from './form';
import { requireHousehold, requireMember } from './guards';
import { setAway } from './services/away';
import {
	completeTask,
	parseSnapshot,
	setCompletionDoers,
	snoozeTask,
	undoCompletion,
	type TaskContext
} from './services/tasks';

/**
 * How far from today a task's date may be typed, in days: a year back, for a
 * chore that has been waiting, and ten years ahead (→ DECISIONS #387).
 */
export const TASK_DATES = { back: 366, ahead: 3660 };

/**
 * The household's clock, plus the reader's language. Actions can't reach the
 * layout's copy, so they ask again: one query, and "today" stays a household
 * concept while the words stay the reader's.
 */
export function clockOf(event: RequestEvent, householdId: string): TaskContext {
	const { timezone } = requireHousehold(event, householdId);
	return { today: todayIn(timezone), timezone, locale: event.locals.locale };
}

/** What Undo and the row of faces post back; null when no task could have had it. */
function readSnapshot(form: FormData) {
	return parseSnapshot(readJson(form, 'snapshot', { maxChars: 4_000 }));
}

export const taskActions = {
	/**
	 * Tick it off (→ SPEC §5.4). The response is what the celebration modal is
	 * made of: the points, where the task went next, the live standings, and the
	 * snapshot Undo posts back.
	 */
	complete: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const { today } = clockOf(event, householdId);

		// Who did it: the tapping member, unless the "who did it?" choice credited
		// someone else, ticking off a task that was assigned to them (→ SPEC §5.4).
		// Home never asks: its card only shows your own chores and Anyone's. An
		// unknown id makes `completeTask` return null, i.e. the 404 below.
		const creditMemberId = readId(form, 'creditMemberId') || member.id;

		const completion = completeTask(householdId, readId(form, 'id'), creditMemberId, today);
		// Somebody else finished it while this screen was open.
		if (!completion) return fail(404, { error: catalog(event.locals.locale).errors.tasks.gone });

		return { completed: { completion } };
	}),

	/**
	 * The celebration's row of faces (→ SPEC §5.4): who the completion is credited
	 * to, changed after the tick. Several faces share the points. The answer is a
	 * whole new celebration, so the modal redraws from it.
	 */
	doers: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const failed = catalog(event.locals.locale).tasks.done.whoFailed;

		const snapshot = readSnapshot(form);
		if (!snapshot) return fail(400, { error: failed });

		const completion = setCompletionDoers(
			householdId,
			readId(form, 'completionId'),
			readIds(form, 'memberId', { max: 50 }),
			snapshot
		);
		// Undone on another phone, too long ago, or nobody left to credit.
		if (!completion) return fail(404, { error: failed });

		return { completed: { completion } };
	}),

	undo: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		const snapshot = readSnapshot(form);
		if (!snapshot) {
			return fail(400, { error: catalog(event.locals.locale).tasks.done.undoFailed });
		}

		undoCompletion(householdId, readId(form, 'completionId'), snapshot);

		return { undone: true };
	}),

	snooze: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const { today } = clockOf(event, householdId);

		const dueDate = readDate(form, 'dueDate', { today, ...TASK_DATES });
		if (!dueDate) {
			return fail(400, { error: catalog(event.locals.locale).errors.tasks.snoozeDate });
		}

		snoozeTask(householdId, readId(form, 'id'), dueDate);

		return { snoozed: true };
	}),

	/**
	 * The holiday pause, always the signed-in member's own (→ SPEC §5.5). No date
	 * is the switch turned off; one that can't be read must not mean the same.
	 */
	away: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const { today } = clockOf(event, householdId);

		setAway(householdId, member.id, readDate(form, 'until', { today, back: 0, ahead: 366 }), today);

		return { away: true };
	})
};
