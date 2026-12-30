import assert from 'node:assert/strict';
import type { ActionResult } from '@sveltejs/kit';
import { describe, it } from 'vitest';
import { failureMessage, sheetSubmit } from './form-submit.svelte';

const refused = (data?: Record<string, unknown>): ActionResult => ({
	type: 'failure',
	status: 400,
	data
});

describe('failureMessage', () => {
	it('is the sentence the action refused with', () => {
		assert.equal(
			failureMessage(refused({ error: 'That name is taken.' }), 'x'),
			'That name is taken.'
		);
	});

	it('falls back when the refusal says nothing readable, or it was no refusal', () => {
		assert.equal(failureMessage(refused({ error: { name: 'taken' } }), 'It failed.'), 'It failed.');
		assert.equal(failureMessage(refused()), undefined);
		assert.equal(
			failureMessage({ type: 'error', error: new Error('500') }, 'It failed.'),
			'It failed.'
		);
	});
});

describe('sheetSubmit', () => {
	/** Submits and answers, as `use:enhance` would. */
	async function run(submit: ReturnType<typeof sheetSubmit>, result: ActionResult) {
		const steps: string[] = [];
		const answer = await submit.enhance({} as Parameters<typeof submit.enhance>[0]);
		assert.equal(submit.busy, true, 'busy while it is on its way');
		assert.equal(submit.error, undefined, 'the last refusal is gone');
		await answer?.({
			result,
			update: async (options) => void steps.push(`update ${JSON.stringify(options)}`)
		} as Parameters<NonNullable<typeof answer>>[0]);
		assert.equal(submit.busy, false);
		return steps;
	}

	it('keeps a refusal and the field it is about, and what was typed', async () => {
		let saved = 0;
		const submit = sheetSubmit({ onsuccess: () => saved++ });
		const steps = await run(submit, refused({ error: 'No such day.', field: 'birthday' }));
		assert.deepEqual(steps, ['update {"reset":false}']);
		assert.equal(submit.error, 'No such day.');
		assert.equal(submit.field, 'birthday');
		assert.equal(saved, 0);
	});

	it('hands over what the action returned once the page is up to date', async () => {
		const got: unknown[] = [];
		const submit = sheetSubmit({ onsuccess: (data) => got.push(data) });
		await run(submit, refused({ error: 'No.' }));
		await run(submit, { type: 'success', status: 200, data: { guestId: 'g1' } });
		assert.deepEqual(got, [{ guestId: 'g1' }]);
		assert.equal(submit.error, undefined);
	});

	it('a redirect is neither', async () => {
		let saved = 0;
		const submit = sheetSubmit({ fallback: 'It failed.', onsuccess: () => saved++ });
		await run(submit, { type: 'redirect', status: 303, location: '/onboarding' });
		assert.equal(submit.error, undefined);
		assert.equal(saved, 0);
	});
});
