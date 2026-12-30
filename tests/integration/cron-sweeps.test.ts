/**
 * What every household sweep on the minute tick shares (→ `server/cron.ts`):
 * it waits for the household's own hour, and one household that can't be read
 * doesn't cost the next one its turn.
 */
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { getTasks } from 'node-cron';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { registerCronJobs, stopCronJobs } from '$lib/server/cron';
import { createExpense, listLedger, personIdFor } from '$lib/server/services/expenses';
import { db, makeHousehold, tables } from '../helpers/db';

const TODAY = '2026-12-10';

/** An expense that repeats every week, logged once so far. */
function withMilk(timezone: string) {
	const { householdId, owner } = makeHousehold({ timezone });
	const me = personIdFor(householdId, owner.id);
	createExpense(
		householdId,
		owner.id,
		{
			description: 'Milk',
			category: 'bills',
			amountMinor: 200,
			date: TODAY,
			paidById: me,
			splitMode: 'equal',
			rows: [{ id: me, input: null }]
		},
		TODAY,
		{ unit: 'week', interval: 1 }
	);
	return { householdId, logged: () => listLedger(householdId).length };
}

async function tickAt(at: string): Promise<void> {
	vi.setSystemTime(new Date(at));
	const sweep = [...getTasks().values()].find((task) => task.name === 'recurring-expenses');
	assert.ok(sweep);
	await sweep.execute();
}

describe('a household sweep', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.spyOn(console, 'error').mockImplementation(() => {});
		registerCronJobs();
	});
	afterEach(async () => {
		await stopCronJobs();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('waits for the hour on the household’s own clock', async () => {
		const vienna = withMilk('Europe/Vienna');
		const newYork = withMilk('America/New_York');

		await tickAt('2026-12-17T04:59:00Z');
		assert.deepEqual([vienna.logged(), newYork.logged()], [1, 1], '05:59 and 23:59');
		await tickAt('2026-12-17T05:00:00Z');
		assert.deepEqual([vienna.logged(), newYork.logged()], [2, 1], '06:00 and midnight');
		await tickAt('2026-12-17T11:00:00Z');
		assert.deepEqual([vienna.logged(), newYork.logged()], [2, 2], 'noon and 06:00');
	});

	it('goes on to the next household when one has a clock it can’t read', async () => {
		const broken = withMilk('Europe/Vienna');
		const next = withMilk('Europe/Vienna');
		db.update(tables.households)
			.set({ timezone: 'Not/AZone' })
			.where(eq(tables.households.id, broken.householdId))
			.run();

		await tickAt('2026-12-17T08:00:00Z');
		assert.equal(next.logged(), 2);
		assert.equal(broken.logged(), 1);
		assert.equal(vi.mocked(console.error).mock.calls.length, 1, 'and it is in the log');
	});
});
