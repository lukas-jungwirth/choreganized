/** What Settings reads to open (→ SPEC §6): the whole ledger, but only once. */
import assert from 'node:assert/strict';
import { it, vi } from 'vitest';
import { createExpense, listPeople } from '$lib/server/services/expenses';
import { todayIn } from '$lib/utils/dates';
import { load } from '../../src/routes/(app)/settings/+page.server';
import { db, makeHousehold } from '../helpers/db';
import { requestAs } from '../helpers/request';

const TODAY = todayIn('Europe/Vienna');

it('tells you your own balance and series from one read of each', async () => {
	const house = makeHousehold({ housemates: ['Bee'] });
	const [me, bee] = listPeople(house.householdId);
	createExpense(
		house.householdId,
		house.owner.id,
		{
			description: 'Rent',
			category: 'bills',
			amountMinor: 1000,
			paidById: me.id,
			splitMode: 'equal',
			rows: [me, bee].map(({ id }) => ({ id, input: null })),
			date: TODAY
		},
		TODAY,
		{ unit: 'month', interval: 1 }
	);

	const prepared = vi.spyOn(db.$client, 'prepare');
	const event = requestAs(
		{ userId: house.owner.userId, memberId: house.owner.id },
		{ routeId: '/(app)/settings' }
	);
	const data = (await load(event as never)) as unknown as {
		expenses: { myBalance: number; mySeries: string[]; balances: Record<string, number> };
	};
	const reads = (table: string) =>
		prepared.mock.calls.filter(([sql]) => sql.includes(` from "${table}"`)).length;
	const counted = [reads('expense_shares'), reads('expense_recurrence_shares')];
	prepared.mockRestore();

	assert.equal(data.expenses.myBalance, 500);
	assert.equal(data.expenses.balances[bee.id], -500);
	assert.equal(data.expenses.mySeries.length, 1);
	assert.deepEqual(counted, [1, 1]);
});
