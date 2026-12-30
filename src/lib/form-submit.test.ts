import assert from 'node:assert/strict';
import type { ActionResult } from '@sveltejs/kit';
import { describe, it, vi } from 'vitest';
import { open, Region } from './announce.svelte';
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
		const answer = await submit.enhance({
			action: new URL('http://localhost/shopping?/add')
		} as Parameters<typeof submit.enhance>[0]);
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
		const submit = sheetSubmit({ said: null, onsuccess: () => saved++ });
		const steps = await run(submit, refused({ error: 'No such day.', field: 'birthday' }));
		assert.deepEqual(steps, ['update {"reset":false}']);
		assert.equal(submit.error, 'No such day.');
		assert.equal(submit.field, 'birthday');
		assert.equal(saved, 0);
	});

	it('hands over what the action returned once the page is up to date', async () => {
		const got: unknown[] = [];
		const submit = sheetSubmit({ said: null, onsuccess: (data) => got.push(data) });
		await run(submit, refused({ error: 'No.' }));
		await run(submit, { type: 'success', status: 200, data: { guestId: 'g1' } });
		assert.deepEqual(got, [{ guestId: 'g1' }]);
		assert.equal(submit.error, undefined);
	});

	it('says aloud that it worked, in the words of the moment it was sent, and never a refusal', async () => {
		vi.useFakeTimers();
		const page = new Region();
		const close = open(page);
		let name = 'Milk';
		const submit = sheetSubmit({
			said: (action) => `${name} ${action.search}`,
			onsuccess: () => (name = '')
		});

		await run(submit, refused({ error: 'No.' }));
		vi.advanceTimersByTime(200);
		assert.equal(page.polite, '');

		await run(submit, { type: 'success', status: 200, data: {} });
		vi.advanceTimersByTime(200);
		assert.equal(page.polite, 'Milk ?/add');
		close();
		vi.useRealTimers();
	});

	it('a redirect is neither', async () => {
		let saved = 0;
		const submit = sheetSubmit({
			said: 'Saved.',
			fallback: 'It failed.',
			onsuccess: () => saved++
		});
		await run(submit, { type: 'redirect', status: 303, location: '/onboarding' });
		assert.equal(submit.error, undefined);
		assert.equal(saved, 0);
	});
});
