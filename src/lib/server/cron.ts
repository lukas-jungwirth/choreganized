/**
 * In-process scheduler (node-cron), started once from the server `init` hook.
 *
 * **One minute tick, jobs that gate themselves.** A household's timezone is
 * data, so "03:30" can't live in a cron expression — every job runs each minute
 * and asks each household what time it is there (→ docs/ARCHITECTURE.md
 * "Notifications", docs/DATA-MODEL.md "Reminder time-sweep").
 *
 * Two jobs don't ask, and say so where they're defined: the cook-timer sweep,
 * whose `endsAt` is an instant rather than a time of day, and the feedback
 * mirror, because "GitHub was down" isn't one either. Both run household-blind.
 */
import { schedule, shutdown } from 'node-cron';
import { clockIn, todayIn, type CalendarDate } from '$lib/utils/dates';
import { backUpDatabase, serverDay } from './backup';
import { sendBirthdayReminders } from './services/birthdays';
import { sweepCookTimers } from './services/cook-timers';
import { materializeDue } from './services/expense-recurrences';
import { sweepFeedback } from './services/feedback';
import { sendClosureReminders } from './services/holidays';
import { listHouseholdClocks } from './services/household';
import { allReferencedImagePaths } from './services/recipes';
import { sendTaskReminders } from './services/reminders';
import { purgeDeletedExpenses } from './services/expenses';
import { purgeCheckedItems } from './services/shopping';
import { sweepUnreferencedRecipePhotos } from './uploads';

/** Checked items survive the shopping trip and the evening (→ DECISIONS #13). */
const CHECKED_ITEM_TTL_MS = 12 * 60 * 60 * 1000;

/** A deleted expense can be undone for a day; after that it is gone (→ SPEC §11.3). */
const DELETED_EXPENSE_TTL_MS = 24 * 60 * 60 * 1000;

/** 03:30 household-local — late enough that nobody is mid-trip. */
const CLEANUP_MINUTE_OF_DAY = 3 * 60 + 30;

/** 06:00 household-local — a recurring expense is logged "on its day, at 06:00" (→ SPEC §11.9). */
const RECURRING_EXPENSE_MINUTE_OF_DAY = 6 * 60;

/** 08:00 household-local — "the morning it's due" (→ SPEC §5.6). */
const REMINDER_MINUTE_OF_DAY = 8 * 60;

/**
 * 03:00 server-local — the nightly database backup (→ backup.ts, plan 11).
 *
 * Server-local, not household-local: there is one database, not one per
 * household, so it has no household clock to consult (like the cook-timer sweep,
 * for the same reason).
 */
const BACKUP_MINUTE_OF_DAY = 3 * 60;

/**
 * 04:00 server-local — collect the temp photos abandoned recipe imports leave
 * (→ plan 12, `uploads.ts`). Server-local and household-blind for the same reason
 * as the backup: one uploads directory, not one per household. Staggered an hour
 * after the backup so the two nightly disk passes don't land on the same minute
 * (the backup snapshots only the database, never the uploads dir).
 */
const IMPORT_SWEEP_MINUTE_OF_DAY = 4 * 60;

/**
 * How stale an unreferenced recipe photo must be before the sweep takes it — a
 * day, comfortably longer than any import-editor session, so a photo a still-open
 * editor is about to attach is never pulled out from under it (→ plan 12).
 */
const IMPORT_PHOTO_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * The household-local date each household was last cleaned on — the "has this
 * already run today?" half of the gate.
 *
 * In memory rather than in a column, because losing it is harmless: the job
 * only ever deletes items checked more than 12 h ago, so running it late (a
 * tick was missed) or unusually early (the process restarted at noon and swept
 * on its first tick) removes exactly the rows a 03:30 run would have removed,
 * never more. What the ledger buys is that it doesn't then run *again* every
 * minute for the rest of the day. Gating on "at or after 03:30" rather than
 * "== 03:30" is the same idea: a missed minute, or a timezone that springs its
 * clock straight past 03:30, must not cost a household its cleanup.
 */
const lastCleanup = new Map<string, CalendarDate>();

/**
 * The server-local day the database was last backed up on — the "already ran
 * today?" half of the backup gate. One value, not a Map: unlike the per-household
 * cleanup, there is a single database. In memory for the same reason as the
 * cleanup ledger — losing it re-runs a backup that only overwrites the day's file
 * (→ backup.ts), which costs nothing.
 */
let lastBackup: string | null = null;

/** The server-local day the orphan-photo sweep last ran — same shape, same reason. */
let lastImportSweep: string | null = null;

/**
 * Dev only registers jobs once: Vite reloads `hooks.server.ts` on every change,
 * which would otherwise stack a new set of timers on each edit. A `Symbol.for`
 * key survives module re-evaluation because it lives in the global registry.
 */
const REGISTERED: unique symbol = Symbol.for('haushaltsheld.cron.registered');

type CronGlobal = typeof globalThis & { [REGISTERED]?: true };

export function registerCronJobs(): void {
	const scope = globalThis as CronGlobal;
	if (scope[REGISTERED]) return;
	scope[REGISTERED] = true;

	// The registry. The sweeps that send push are async, which is what
	// `guard` and `noOverlap` below are shaped for.
	const jobs: Job[] = [
		['shopping-cleanup', cleanUpCheckedShoppingItems],
		['task-reminders', sweepTaskReminders],
		['shop-closures', sweepShopClosures],
		['birthdays', sweepBirthdays],
		['recurring-expenses', logRecurringExpenses],
		['cook-timers', catchUpCookTimers],
		['feedback-sync', catchUpFeedback],
		['db-backup', runNightlyBackup],
		['import-photo-cleanup', sweepAbandonedImportPhotos]
	];

	for (const [name, job] of jobs) {
		schedule('* * * * *', () => guard(name, job), {
			name,
			// A slow sweep must never end up with two copies of itself working on
			// the same rows — one setting an idempotency flag while the other is
			// still reading it is the classic double-send.
			noOverlap: true
		});
	}

	console.log(`[cron] registered ${jobs.length} job(s) on a one-minute tick`);
}

/**
 * Stop the tick on shutdown (→ hooks.server.ts). A sweep that is mid-run gets `graceMs`
 * to finish. The jobs are idempotent, so one cut short by the deadline just runs on the
 * next boot. Until this runs, the schedule's timers keep Node alive after SIGTERM.
 */
export async function stopCronJobs(graceMs = 2000): Promise<void> {
	await shutdown(graceMs);
	delete (globalThis as CronGlobal)[REGISTERED];
}

type Job = [name: string, run: () => void | Promise<void>];

/**
 * A job that throws must not take the scheduler — or, for an async job in Node,
 * the whole process — with it. Used twice per sweep: once around the job, once
 * per household, so one household's bad data can't stop the next household's.
 *
 * An async job's promise is handed back so node-cron's `noOverlap` waits for
 * the real end of the run rather than for its first `await`.
 */
function guard(name: string, job: () => void | Promise<void>): void | Promise<void> {
	try {
		const running = job();
		if (running instanceof Promise) {
			return running.catch((error: unknown) => report(name, error));
		}
	} catch (error) {
		report(name, error);
	}
}

function report(name: string, error: unknown): void {
	console.error(`[cron] ${name} failed:`, error);
}

/**
 * Delete shopping items checked off more than 12 h ago, once a night per
 * household (→ SPEC §3.1). The list keeps its "2 of 9 done" context for the
 * whole trip and the evening after it, and is clean again by morning. The same
 * pass makes expense deletions older than a day final (→ SPEC §11.3).
 */
function cleanUpCheckedShoppingItems(now: Date = new Date()): void {
	const households = listHouseholdClocks();

	for (const household of households) {
		// Guarded per household from the first line, clock read included: the next
		// household's sweep must not be collateral damage of this one's failure,
		// and reading the clock is itself a way to fail (an unusable timezone).
		guard(`shopping-cleanup ${household.id}`, () => {
			const today = todayIn(household.timezone, now);
			if (lastCleanup.get(household.id) === today) return;

			const { hour, minute } = clockIn(household.timezone, now);
			if (hour * 60 + minute < CLEANUP_MINUTE_OF_DAY) return;

			// Claimed before the delete, not after: a household whose sweep throws
			// shouldn't be retried every minute for the rest of the day.
			lastCleanup.set(household.id, today);

			const removed = purgeCheckedItems(
				household.id,
				new Date(now.getTime() - CHECKED_ITEM_TTL_MS)
			);
			if (removed > 0) {
				console.log(
					`[cron] cleared ${removed} checked shopping item(s) in household ${household.id}`
				);
			}

			const purged = purgeDeletedExpenses(
				household.id,
				new Date(now.getTime() - DELETED_EXPENSE_TTL_MS)
			);
			if (purged > 0) {
				console.log(`[cron] purged ${purged} deleted expense(s) in household ${household.id}`);
			}
		});
	}

	// A deleted household would otherwise keep its entry until the next deploy.
	const live = new Set(households.map((household) => household.id));
	for (const id of lastCleanup.keys()) if (!live.has(id)) lastCleanup.delete(id);
}

/**
 * The two task nudges, from 08:00 on the household's own clock (→ SPEC §5.6,
 * `services/reminders.ts`).
 *
 * No ledger here, unlike the cleanup above: what has already gone out is written
 * on the task rows themselves, so this can run every minute from 08:00 to
 * midnight and still send each nudge exactly once — and a server that was down
 * all morning catches up on its first tick instead of skipping the day.
 */
async function sweepTaskReminders(now: Date = new Date()): Promise<void> {
	for (const household of listHouseholdClocks()) {
		// Guarded from the first line, clock read included: a household with an
		// unusable timezone must not cost the next household its morning.
		await guard(`task-reminders ${household.id}`, async () => {
			const { hour, minute } = clockIn(household.timezone, now);
			if (hour * 60 + minute < REMINDER_MINUTE_OF_DAY) return;

			const sent = await sendTaskReminders(household.id, todayIn(household.timezone, now), now);
			if (sent.nudges > 0) {
				console.log(
					`[cron] ${sent.nudges} task reminder(s) in household ${household.id} → ${sent.devices} device(s)`
				);
			}
		});
	}
}

/**
 * The heads-up before a holiday shuts the shops (→ SPEC §3.6,
 * `services/holidays.ts`).
 *
 * Same 08:00 gate and same flag-on-the-row idempotency as the task nudges above
 * — the row is in `holiday_notices` rather than on a task, because a closure is
 * a fact about the calendar and has no row of its own. On the ~330 days a year
 * with no closure in view the service answers from pure arithmetic without
 * touching the database.
 */
async function sweepShopClosures(now: Date = new Date()): Promise<void> {
	for (const household of listHouseholdClocks()) {
		await guard(`shop-closures ${household.id}`, async () => {
			const { hour, minute } = clockIn(household.timezone, now);
			if (hour * 60 + minute < REMINDER_MINUTE_OF_DAY) return;

			const sent = await sendClosureReminders(
				household.id,
				household.timezone,
				todayIn(household.timezone, now),
				now
			);
			if (sent.notices > 0) {
				console.log(
					`[cron] told ${sent.notices} member(s) in household ${household.id} the shops are closing → ${sent.devices} device(s)`
				);
			}
		});
	}
}

/**
 * The heads-up before a housemate's birthday (→ SPEC §15,
 * `services/birthdays.ts`). Same 08:00 gate as the two above, and the same
 * idempotency: who has been told is a row in `birthday_notices`.
 */
async function sweepBirthdays(now: Date = new Date()): Promise<void> {
	for (const household of listHouseholdClocks()) {
		await guard(`birthdays ${household.id}`, async () => {
			const { hour, minute } = clockIn(household.timezone, now);
			if (hour * 60 + minute < REMINDER_MINUTE_OF_DAY) return;

			const sent = await sendBirthdayReminders(
				household.id,
				household.timezone,
				todayIn(household.timezone, now),
				now
			);
			if (sent.notices > 0) {
				console.log(
					`[cron] ${sent.notices} birthday reminder(s) in household ${household.id} → ${sent.devices} device(s)`
				);
			}
		});
	}
}

/**
 * Recurring expenses that have come due, from 06:00 on the household's own
 * clock (→ SPEC §11.9, `services/expense-recurrences.ts`).
 *
 * No ledger, like the task nudges: each series' `nextDate` moves on in the same
 * transaction that logs its occurrence, so the sweep can ask every minute until
 * midnight and still log each occurrence once — and a server that was down for
 * days logs every one it missed on its first tick back.
 */
function logRecurringExpenses(now: Date = new Date()): void {
	for (const household of listHouseholdClocks()) {
		guard(`recurring-expenses ${household.id}`, () => {
			const { hour, minute } = clockIn(household.timezone, now);
			if (hour * 60 + minute < RECURRING_EXPENSE_MINUTE_OF_DAY) return;

			const logged = materializeDue(household.id, todayIn(household.timezone, now));
			if (logged.length > 0) {
				console.log(
					`[cron] logged ${logged.length} recurring expense(s) in household ${household.id}`
				);
			}
		});
	}
}

/**
 * Cook timers that a restart dropped (→ SPEC §4.6, DECISIONS #15).
 *
 * The precise alarm is the `setTimeout` scheduled when the timer starts; this is
 * only here for the minute in which the process wasn't running to keep it. On
 * every other tick it finds nothing — and no household loop, because "8 minutes
 * from now" is the same instant in every timezone.
 */
async function catchUpCookTimers(now: Date = new Date()): Promise<void> {
	const rung = await sweepCookTimers(now);
	if (rung.fired > 0) {
		console.log(`[cron] caught up ${rung.fired} cook timer(s) → ${rung.devices} device(s)`);
	}
}

/**
 * Feedback reports still waiting for their GitHub issue (→ plan 16).
 *
 * Household-blind, like the cook-timer sweep above and for the same reason:
 * "GitHub was down" is not a time of day, so there is no household clock to
 * consult. Normally finds nothing — the fire-and-forget call at submit time got
 * there first — and returns immediately when no token is configured, so a
 * deploy without one costs a boolean per minute rather than a query.
 */
async function catchUpFeedback(now: Date = new Date()): Promise<void> {
	const swept = await sweepFeedback(now);
	if (swept.synced > 0) {
		console.log(`[cron] mirrored ${swept.synced} feedback report(s) to GitHub`);
	}
	if (swept.failed > 0) {
		console.log(`[cron] ${swept.failed} feedback report(s) still waiting on GitHub`);
	}
}

/**
 * A once-a-night SQLite snapshot to the `/data` volume (→ backup.ts, plan 11).
 *
 * Gated "at or after 03:00 server-local, once per day" — the same resilient shape
 * as the shopping cleanup (→ DECISIONS #45): a missed minute (a restart, a slow
 * tick) still gets the day its backup, and the in-memory ledger stops it running
 * again for the rest of the day. Day claimed before the write, so a failing
 * backup isn't retried every minute.
 */
async function runNightlyBackup(now: Date = new Date()): Promise<void> {
	const today = serverDay(now);
	if (lastBackup === today) return;
	if (now.getHours() * 60 + now.getMinutes() < BACKUP_MINUTE_OF_DAY) return;

	lastBackup = today;

	const { file, pruned } = await backUpDatabase(now);
	console.log(`[cron] database backup → ${file}${pruned > 0 ? ` (pruned ${pruned} old)` : ''}`);
}

/**
 * Collect the temp photos abandoned recipe imports leave on disk (→ plan 12).
 *
 * Same resilient once-a-day shape as the backup: gated "at or after 04:00 server-
 * local", the day claimed before the sweep so a failure isn't retried every
 * minute. A save that used the photo attaches it (it's now referenced and kept);
 * a cancelled or closed import leaves it unreferenced, and this takes it once it's
 * older than the TTL.
 */
function sweepAbandonedImportPhotos(now: Date = new Date()): void {
	const today = serverDay(now);
	if (lastImportSweep === today) return;
	if (now.getHours() * 60 + now.getMinutes() < IMPORT_SWEEP_MINUTE_OF_DAY) return;

	lastImportSweep = today;

	const removed = sweepUnreferencedRecipePhotos(
		allReferencedImagePaths(),
		IMPORT_PHOTO_TTL_MS,
		now.getTime()
	);
	if (removed > 0) {
		console.log(`[cron] swept ${removed} abandoned recipe-import photo(s)`);
	}
}
