import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { announce, open, Region } from './announce.svelte';

describe('announce', () => {
	const closers: (() => void)[] = [];
	const shown = () => {
		const mine = new Region();
		closers.push(open(mine));
		return mine;
	};

	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => {
		vi.runAllTimers();
		closers.splice(0).forEach((close) => close());
		vi.useRealTimers();
	});

	it('speaks from the sheet on top, and from the page once that is closed', () => {
		const page = shown();
		const sheet = new Region();
		const close = open(sheet);

		announce('Copied.');
		vi.advanceTimersByTime(200);
		assert.deepEqual([page.polite, sheet.polite], ['', 'Copied.']);

		// Said as it saves, heard after it is gone: a silenced region says nothing.
		announce('Saved.');
		close();
		vi.advanceTimersByTime(200);
		assert.equal(page.polite, 'Saved.');
	});

	it('empties the region first, so the same words are said again', () => {
		const page = shown();
		announce('Milk added.');
		vi.advanceTimersByTime(200);
		announce('Milk added.');
		assert.equal(page.polite, '');
		vi.advanceTimersByTime(200);
		assert.equal(page.polite, 'Milk added.');
	});

	it('two at once are both said, and an urgent one apart', () => {
		const page = shown();
		announce('Rent deleted.');
		announce('Rice is done', { urgent: true });
		announce('3 entries');
		vi.advanceTimersByTime(200);
		assert.equal(page.polite, 'Rent deleted. 3 entries');
		assert.equal(page.urgent, 'Rice is done');
	});

	it('of one thing that keeps changing, only the last line', () => {
		const page = shown();
		const list = {};
		announce('Milk: 2 of 5', { about: list });
		announce('Rent deleted.');
		announce('Milk: 3 of 5', { about: list });
		vi.advanceTimersByTime(200);
		assert.equal(page.polite, 'Rent deleted. Milk: 3 of 5');
	});

	it('is gone after a while: it was news, not content', () => {
		const page = shown();
		announce('Saved.');
		vi.advanceTimersByTime(11_000);
		assert.equal(page.polite, '');
	});
});
