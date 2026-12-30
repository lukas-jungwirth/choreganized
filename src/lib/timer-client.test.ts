import assert from 'node:assert/strict';
import { afterEach, describe, it, vi } from 'vitest';
import { requestTimer, TimerRequestError } from './timer-client';

const REQUEST = { seconds: 60, label: 'Rice', recipeId: null, stepIndex: null, replaces: null };

const answer = (body: string, status: number) =>
	vi.stubGlobal('fetch', async () => new Response(body, { status }));

describe('a timer the server refused', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('carries the server’s own sentence, which the screen shows as it is', async () => {
		answer(JSON.stringify({ message: 'Mehr als acht Timer gehen nicht.' }), 409);
		await assert.rejects(requestTimer(REQUEST), (error) => {
			assert.ok(error instanceof TimerRequestError);
			assert.equal(error.message, 'Mehr als acht Timer gehen nicht.');
			return true;
		});
	});

	/** A proxy's page in the middle of a deploy: the words are the catalog's then. */
	it('says nothing of its own where the answer has no sentence', async () => {
		for (const body of ['<h1>502 Bad Gateway</h1>', '{}', '']) {
			answer(body, 502);
			await assert.rejects(
				requestTimer(REQUEST),
				(error) => error instanceof Error && !(error instanceof TimerRequestError)
			);
		}
	});
});
