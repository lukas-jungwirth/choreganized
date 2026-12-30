import assert from 'node:assert/strict';
import { it } from 'vitest';
import { IMPORTS_PER_HOUR, mayImport } from './import-limit';

it('lets a household fetch so many links an hour, and doesn’t hold it against another', () => {
	const now = Date.UTC(2036, 5, 18);
	for (let one = 0; one < IMPORTS_PER_HOUR; one++) assert.ok(mayImport('a', now));
	assert.equal(mayImport('a', now), false);
	assert.ok(mayImport('b', now));
	assert.ok(mayImport('a', now + 60 * 60 * 1000));
});
