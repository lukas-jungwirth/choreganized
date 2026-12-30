/**
 * The two ways a content security policy breaks a page without anyone noticing
 * (→ `csp` in vite.config.ts, DECISIONS #391).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { linesMatching, sourceFiles } from '../helpers/source';

describe('the content security policy', () => {
	it('app.html’s inline scripts carry the nonce that lets them run', () => {
		const scripts = [...readFileSync('src/app.html', 'utf8').matchAll(/<script[^>]*>/g)];
		assert.ok(scripts.length > 0, 'app.html still has its install script');
		for (const [tag] of scripts) assert.ok(tag.includes('nonce="%sveltekit.nonce%"'), tag);
	});

	it('every browser spec takes `test` from tests/e2e/test.ts, which watches for refusals', () => {
		const hits = ['tests/e2e', 'tests/visual']
			.flatMap((dir) => sourceFiles(dir, ['.spec.ts']))
			.flatMap((file) => linesMatching(file, /from '@playwright\/test'/));
		assert.deepEqual(hits, [], `import from tests/e2e/test.ts instead:\n${hits.join('\n')}`);
	});
});
