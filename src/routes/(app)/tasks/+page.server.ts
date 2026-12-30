/**
 * Tasks (→ SPEC §5): one service call per action, the lifecycle lives in
 * `services/tasks.ts`. Ticking off, undoing, snoozing and the holiday pause are
 * shared with Home (→ `lib/server/task-actions`); what is below only this
 * screen has.
 */
import {
	BadField,
	formAction,
	readDate,
	readId,
	readNumber,
	readOneOf,
	readText
} from '$lib/server/form';
import { requireMember } from '$lib/server/guards';
import { countDoneSince, hasCompletions } from '$lib/server/services/history';
import {
	createTask,
	deleteTask,
	dueDateOf,
	getTaskList,
	reassignTask,
	skipTask,
	updateTask,
	type TaskContext,
	type TaskInput
} from '$lib/server/services/tasks';
import { clockOf, TASK_DATES, taskActions } from '$lib/server/task-actions';
import { startOfWeek, zonedStartOfDay, type CalendarDate } from '$lib/utils/dates';
import {
	DEFAULT_POINTS,
	POINTS_MAX,
	RECUR_INTERVAL_MAX,
	RECUR_UNITS,
	SCHEDULE_BYS,
	TASK_NAME_MAX
} from '$lib/utils/tasks';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { householdId } = requireMember(event);
	// The clock, the roster and `today` all come from the layout, so the list,
	// the sections and the tab badge are answering the same question.
	const { household, today } = await event.parent();
	const context: TaskContext = { today, timezone: household.timezone, locale: event.locals.locale };

	// The summary link that replaced the recent-history preview [05]: how many the
	// household has ticked off since Monday, and whether there's any history at all
	// to reach for (→ SPEC §5.8). Anything done this week already proves history,
	// so only ask the DB again when the week is empty.
	const doneThisWeek = countDoneSince(
		householdId,
		zonedStartOfDay(startOfWeek(today), household.timezone)
	);

	return {
		list: getTaskList(householdId, context),
		doneThisWeek,
		hasHistory: doneThisWeek > 0 || hasCompletions(householdId)
	};
};

/**
 * Everything the new/edit sheet posts. `current` is the date the task being
 * edited has now, which may be further back than one can be typed.
 */
function readTaskInput(
	form: FormData,
	today: CalendarDate,
	current: CalendarDate | null = null
): TaskInput {
	const name = readText(form, 'name', { max: TASK_NAME_MAX });
	if (!name) throw new BadField('name', (m) => m.errors.tasks.name);

	return {
		name,
		points: readNumber(form, 'points', { min: 0, max: POINTS_MAX, whole: true }) ?? DEFAULT_POINTS,
		recurUnit: readOneOf(form, 'recurUnit', RECUR_UNITS) ?? 'none',
		recurInterval:
			readNumber(form, 'recurInterval', { min: 1, max: RECUR_INTERVAL_MAX, whole: true }) ?? 1,
		dueDate: readDate(form, 'dueDate', { today, ...TASK_DATES, keep: current }),
		// The service checks the id really is a housemate's; anything else
		// becomes "Anyone".
		assigneeMemberId: readId(form, 'assigneeMemberId') || null,
		rotate: form.has('rotate'),
		keepSchedule: form.has('keepSchedule'),
		scheduleBy: readOneOf(form, 'scheduleBy', SCHEDULE_BYS)
	};
}

export const actions: Actions = {
	...taskActions,

	/** The sheet's "Create task" and every one-tap starter on the empty state. */
	create: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const { today } = clockOf(event, householdId);

		createTask(householdId, member.id, readTaskInput(form, today), today);

		return { created: true };
	}),

	update: formAction(async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const { today } = clockOf(event, householdId);

		const id = readId(form, 'id');
		updateTask(householdId, id, readTaskInput(form, today, dueDateOf(householdId, id)), today);

		return { updated: true };
	}),

	delete: formAction(async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		deleteTask(householdId, readId(form, 'id'));

		return { deleted: true };
	}),

	/** No celebration: a skip is bookkeeping, not an achievement (→ SPEC §5.3). */
	skip: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		skipTask(householdId, readId(form, 'id'), member.id, clockOf(event, householdId).today);

		return { skipped: true };
	}),

	reassign: formAction(async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		reassignTask(householdId, readId(form, 'id'), readId(form, 'assigneeMemberId') || null);

		return { reassigned: true };
	})
};
