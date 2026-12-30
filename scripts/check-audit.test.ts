import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { review } from './check-audit';

const advisory = (id: string, severity: string) => ({
	severity,
	title: `about ${id}`,
	url: `https://github.com/advisories/${id}`
});

const report = {
	vulnerabilities: {
		sharp: { via: [advisory('GHSA-a', 'high')] },
		kit: { via: ['cookie', advisory('GHSA-b', 'critical'), advisory('GHSA-c', 'moderate')] }
	}
};

describe('review', () => {
	it('names the high and critical ones, once each, and leaves the rest', () => {
		assert.deepEqual(
			review(report, {}).open.map(({ name, url }) => [name, url.split('/').pop()]),
			[
				['sharp', 'GHSA-a'],
				['kit', 'GHSA-b']
			]
		);
	});

	it('is quiet about an accepted one, and says when the acceptance is no longer needed', () => {
		const { open, stale } = review(report, { 'GHSA-a': 'why', 'GHSA-gone': 'why' });
		assert.deepEqual(
			open.map(({ name }) => name),
			['kit']
		);
		assert.deepEqual(stale, ['GHSA-gone']);
	});

	it('reads a clean report', () => {
		assert.deepEqual(review({ vulnerabilities: {} }, {}), { open: [], stale: [] });
	});
});
