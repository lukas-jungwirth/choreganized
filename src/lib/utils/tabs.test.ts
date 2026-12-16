import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { fullTabOrder, reorderTabs, tabOfRoute, visibleTabs } from './tabs';

describe('tab order', () => {
	it('is the app’s own until a member arranges it', () => {
		assert.deepEqual(visibleTabs(null, []), ['shopping', 'cooking', 'tasks', 'expenses']);
	});

	it('appends a tab the stored order has never heard of, and drops what isn’t one', () => {
		assert.deepEqual(fullTabOrder(['tasks', 'board', 'tasks', 'shopping']), [
			'tasks',
			'shopping',
			'cooking',
			'expenses'
		]);
	});

	it('leaves out what the household turned off', () => {
		assert.deepEqual(visibleTabs(['expenses', 'tasks', 'cooking', 'shopping'], ['tasks']), [
			'expenses',
			'cooking',
			'shopping'
		]);
	});

	it('keeps the place of a tab that is off while the others move around it', () => {
		// cooking is off; the member drags expenses to the front of the other three.
		const moved = reorderTabs(null, ['expenses', 'shopping', 'tasks']);
		assert.deepEqual(moved, ['expenses', 'cooking', 'shopping', 'tasks']);
		assert.deepEqual(visibleTabs(moved, ['cooking']), ['expenses', 'shopping', 'tasks']);
	});
});

describe('tabOfRoute', () => {
	it('finds the tab of every screen under it, and none for Home or Settings', () => {
		assert.equal(tabOfRoute('/(app)/expenses/[id]'), 'expenses');
		assert.equal(tabOfRoute('/(app)/cooking/recipes/[id]/cook'), 'cooking');
		assert.equal(tabOfRoute('/(app)/shopping'), 'shopping');
		assert.equal(tabOfRoute('/(app)/home'), null);
		assert.equal(tabOfRoute('/(app)/settings/members'), null);
		assert.equal(tabOfRoute('/g/[token]'), null);
		assert.equal(tabOfRoute(null), null);
	});
});
