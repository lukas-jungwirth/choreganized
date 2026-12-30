import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { escapeRegExp } from './regexp';

describe('escapeRegExp', () => {
	it('matches the text itself, under the u flag too', () => {
		for (const text of ['stk.', '4-Korn (Mehl)', 'a|b', '^1+1*?$', '[x]{2}\\']) {
			assert.ok(new RegExp(`^${escapeRegExp(text)}$`, 'iu').test(text), text);
		}
		assert.equal(new RegExp(`^${escapeRegExp('stk.')}$`, 'u').test('stka'), false);
	});
});
