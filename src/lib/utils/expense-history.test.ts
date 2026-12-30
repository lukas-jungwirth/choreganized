/**
 * All activity's filters (→ utils/expense-history.ts, SPEC §11.12): the dates each
 * time preset covers, whether it groups by day, and the address that carries them.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { en } from '../i18n/messages/en.ts';
import {
	historyHref,
	historyPeriod,
	isHistoryFiltered,
	NO_HISTORY_FILTERS,
	parseHistoryCategories,
	rangeInWords,
	toggleHistoryCategory,
	type HistoryFilters
} from './expense-history';

describe('historyPeriod', () => {
	const today = '2026-03-10';

	it('covers whole calendar months and years, grouping a month by day', () => {
		assert.deepEqual(historyPeriod('all', today), { from: null, to: null, byDay: false });
		assert.deepEqual(historyPeriod('thisMonth', today), {
			from: '2026-03-01',
			to: '2026-03-31',
			byDay: true
		});
		assert.deepEqual(historyPeriod('lastMonth', today), {
			from: '2026-02-01',
			to: '2026-02-28',
			byDay: true
		});
		assert.deepEqual(historyPeriod('last3Months', today), {
			from: '2026-01-01',
			to: '2026-03-31',
			byDay: false
		});
		assert.deepEqual(historyPeriod('thisYear', today), {
			from: '2026-01-01',
			to: '2026-12-31',
			byDay: false
		});
	});

	it('crosses the turn of the year', () => {
		assert.deepEqual(historyPeriod('lastMonth', '2026-01-15'), {
			from: '2025-12-01',
			to: '2025-12-31',
			byDay: true
		});
		assert.equal(historyPeriod('last3Months', '2026-01-15').from, '2025-11-01');
	});

	it('takes picked dates in either order, by day up to a month', () => {
		assert.deepEqual(historyPeriod('custom', today, '2026-02-20', '2026-02-01'), {
			from: '2026-02-01',
			to: '2026-02-20',
			byDay: true
		});
		assert.equal(historyPeriod('custom', today, '2026-01-01', '2026-01-31').byDay, true);
		assert.equal(historyPeriod('custom', today, '2026-01-01', '2026-02-01').byDay, false);
		assert.deepEqual(historyPeriod('custom', today, '2026-02-01', null), {
			from: '2026-02-01',
			to: null,
			byDay: false
		});
	});
});

describe('parseHistoryCategories', () => {
	it('keeps the known ones once each, in the sheet’s order', () => {
		assert.deepEqual(parseHistoryCategories(['payments', 'bogus', 'groceries', 'groceries']), [
			'groceries',
			'payments'
		]);
		assert.deepEqual(parseHistoryCategories([]), []);
	});
});

describe('toggleHistoryCategory', () => {
	it('ticks into the sheet’s order, and unticks', () => {
		const both = toggleHistoryCategory(['payments'], 'groceries');
		assert.deepEqual(both, ['groceries', 'payments']);
		assert.deepEqual(toggleHistoryCategory(both, 'payments'), ['groceries']);
	});
});

describe('historyHref', () => {
	const none: HistoryFilters = { query: '', ...NO_HISTORY_FILTERS };

	it('says only what is set', () => {
		assert.equal(historyHref(none), '?');
		assert.equal(isHistoryFiltered(none), false);
		assert.equal(historyHref({ ...none, range: 'lastMonth' }), '?time=lastMonth');
	});

	it('carries every filter, a category per parameter, and the oldest month', () => {
		const all: HistoryFilters = {
			query: 'Billa & Co',
			range: 'custom',
			start: '2026-02-01',
			end: '2026-02-20',
			payerId: 'anna',
			categories: ['groceries', 'payments']
		};
		assert.equal(
			historyHref(all, '2026-01-01'),
			'?q=Billa+%26+Co&time=custom&start=2026-02-01&end=2026-02-20&payer=anna' +
				'&category=groceries&category=payments&from=2026-01-01'
		);
		assert.equal(isHistoryFiltered(all), true);
	});

	it('leaves out dates that only a picked range has, and a date not picked', () => {
		assert.equal(
			historyHref({ ...none, range: 'thisYear', start: '2026-02-01' }),
			'?time=thisYear'
		);
		assert.equal(
			historyHref({ ...none, range: 'custom', end: '2026-02-20' }),
			'?time=custom&end=2026-02-20'
		);
	});

	it('counts a search alone as filtered', () => {
		assert.equal(isHistoryFiltered({ ...none, query: 'a' }), true);
	});
});

describe('rangeInWords', () => {
	const words = en.date;

	it('names the months or the year a preset covers, and nothing for the others', () => {
		const said = (range: HistoryFilters['range']) => rangeInWords(range, '2026-01-15', words);
		assert.equal(said('thisMonth'), 'January');
		assert.equal(said('lastMonth'), 'December 2025');
		assert.equal(said('last3Months'), words.monthRange('2025-11-01', '2026-01-31'));
		assert.equal(said('thisYear'), '2026');
		assert.equal(said('all'), null);
		assert.equal(said('custom'), null);
	});
});
