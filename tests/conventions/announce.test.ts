/**
 * What a screen reader hears when something happens (→ DESIGN-SYSTEM "Said aloud",
 * DECISIONS #440). A region that arrives together with its text is often read by
 * nobody, and one on the page is silent under an open sheet, so there is one region
 * and `announce()` fills it. A refusal is a `role="alert"`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { linesMatching, sourceFiles } from '../helpers/source';

const svelte = sourceFiles('src', ['.svelte']);

/** Regions that are always there and speak only inside their own dialog or row. */
const OWN_REGION: Record<string, string> = {
	'src/lib/components/ui/LiveRegion.svelte': 'the home',
	'src/lib/components/tasks/TaskDoneModal.svelte': 'three lines that change together on a tap',
	'src/lib/components/shopping/QuickAdd.svelte': 'the line under the field, with a button in it',
	'src/lib/components/cooking/review/CheckRow.svelte': 'the number between a − and a +'
};

describe('said aloud', () => {
	it('no live region of its own: `announce()` says it', () => {
		const hits = svelte
			.filter((file) => !OWN_REGION[file.path])
			.flatMap((file) => linesMatching(file, /role="status"|aria-live=/));
		assert.deepEqual(hits, []);
	});

	it('the allow-list holds nothing that is gone', () => {
		for (const path of Object.keys(OWN_REGION)) {
			const file = svelte.find((one) => one.path === path);
			assert.ok(file && /role="status"|aria-live=/.test(file.text), path);
		}
	});

	it('an error on the screen interrupts: `FormError`, or a `role="alert"`', () => {
		const hits = svelte.flatMap((file) =>
			[...file.text.matchAll(/<p\b[^>]*\bclass="[^"]*\berror\b[^>]*>/g)]
				.filter(([tag]) => !tag.includes('role="alert"'))
				.map(([tag]) => `${file.path}  ${tag}`)
		);
		assert.deepEqual(hits, []);
	});
});
