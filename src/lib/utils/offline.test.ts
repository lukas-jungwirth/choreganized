import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { copiesFor, copyKey, screenOfData } from './offline';

const at = (path: string) => new URL(path, 'https://home.test');

describe('copyKey', () => {
	it('keeps the main tabs, an opened list, and an opened recipe with its cook mode', () => {
		for (const path of [
			'/home',
			'/shopping',
			'/shopping/abc',
			'/cooking',
			'/cooking/recipes',
			'/cooking/recipes/abc',
			'/cooking/recipes/abc/cook',
			'/tasks',
			'/expenses',
			'/expenses/abc'
		]) {
			assert.equal(copyKey(at(path)), path);
		}
	});

	it('keeps nothing of settings, or of a screen that only changes things', () => {
		for (const path of [
			'/',
			'/login',
			'/settings',
			'/settings/raccoons',
			'/admin',
			'/shopping/stores',
			'/cooking/recipes/new',
			'/cooking/recipes/import',
			'/cooking/recipes/sort',
			'/cooking/recipes/abc/edit',
			'/cooking/recipes/abc/tidy',
			'/g/token',
			'/api/health'
		]) {
			assert.equal(copyKey(at(path)), null, path);
		}
	});

	it('is one copy for every step and serving count, and another for another week', () => {
		assert.equal(
			copyKey(at('/cooking/recipes/abc/cook?step=3&serves=8')),
			'/cooking/recipes/abc/cook'
		);
		assert.equal(copyKey(at('/cooking?week=next')), '/cooking?week=next');
		assert.equal(copyKey(at('/cooking/recipes?b=2&a=1')), '/cooking/recipes?a=1&b=2');
	});
});

describe('copiesFor', () => {
	it('saves a recipe and its cook mode together, from either', () => {
		const both = ['/cooking/recipes/abc', '/cooking/recipes/abc/cook'];
		assert.deepEqual(copiesFor(at('/cooking/recipes/abc?serves=2')), both);
		assert.deepEqual(copiesFor(at('/cooking/recipes/abc/cook?step=2')), both);
	});

	it('saves any other screen by itself, and an online-only one not at all', () => {
		assert.deepEqual(copiesFor(at('/cooking/recipes')), ['/cooking/recipes']);
		assert.deepEqual(copiesFor(at('/settings')), []);
	});
});

describe('screenOfData', () => {
	it('reads the screen out of a data request, its own parameters kept', () => {
		const screen = screenOfData(at('/cooking/__data.json?week=next&x-sveltekit-invalidated=001'));
		assert.equal(screen?.href, 'https://home.test/cooking?week=next');
	});

	it('leaves every other request alone', () => {
		assert.equal(screenOfData(at('/cooking')), null);
	});
});
