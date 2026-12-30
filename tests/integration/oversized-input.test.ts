/**
 * One process serves every household, so a post nobody could have typed must be
 * turned away before it is worked on (→ DECISIONS #373).
 * Each of these held the server for seconds.
 */
import assert from 'node:assert/strict';
import { isActionFailure, type RequestEvent } from '@sveltejs/kit';
import { describe, it } from 'vitest';
import { saveExpenseAction } from '$lib/server/expense-actions';
import { listStaples, pinStaples } from '$lib/server/services/pantry';
import { makeHousehold } from '../helpers/db';

/** The [9b] form as a member posts it, with one field replaced. */
async function saveExpense(changed: Record<string, string>) {
	const { owner } = makeHousehold();
	const body = new FormData();
	const fields = {
		description: 'Pizza',
		category: 'groceries',
		splitMode: 'equal',
		amount: '12,50',
		split: '[]',
		...changed
	};
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	const result = await saveExpenseAction({
		request: new Request('http://localhost/expenses', { method: 'POST', body }),
		route: { id: '/(app)/expenses' },
		locals: { locale: 'en', user: { id: owner.userId }, member: owner }
	} as unknown as RequestEvent);
	return isActionFailure(result) ? result.status : null;
}

describe('an input nobody could have typed', () => {
	it('an amount of 60,000 characters is refused at once', async () => {
		const started = performance.now();
		assert.equal(await saveExpense({ amount: `1${'a'.repeat(60_000)}1` }), 400);
		// It took 1.7 s, growing with the square of the length.
		assert.ok(performance.now() - started < 500);
	});

	it('a split of 40,000 people is refused, not a crash', async () => {
		const split = Array.from({ length: 40_000 }, (_, at) => ({ id: `nobody-${at}`, input: null }));
		assert.equal(await saveExpense({ split: JSON.stringify(split) }), 400);
	});

	it('"Always at home" takes what its field can hold, and nothing longer', () => {
		const { householdId } = makeHousehold();
		const many = Array.from({ length: 5_000 }, (_, at) => `Gewürz ${at}`).join(',');
		assert.equal(pinStaples(householdId, many), 0);
		assert.deepEqual(listStaples(householdId), []);
		assert.equal(pinStaples(householdId, 'Salz, Pfeffer'), 2);
	});
});
