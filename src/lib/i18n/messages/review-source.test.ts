/**
 * The review names what the draft was read from (→ plans 45, 48, DECISIONS
 * #342): "the page" only for a page. A paste, photos and a saved recipe's
 * tidy have no page, and a line naming the page over pasted text reads as if
 * the app mixed two recipes up. The banner itself names no source at all
 * since 2026-12-08: it says the recipe was read automatically.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { catalog } from '../index';
import { sourceOf } from '$lib/utils/recipe-review';
import type { ImportSource } from '$lib/utils/recipes';

const SOURCES: ImportSource[] = ['page', 'text', 'photo', 'recipe'];

describe('the review’s banner line, per source', () => {
	const en = catalog('en').cooking.import.review;
	const de = catalog('de').cooking.import.review;

	it('claims nothing when nothing was asked: read automatically, have a look', () => {
		// No question can also mean nothing was compared (no AI, photos), so the
		// banner never says the recipe matches anything (Lukas, 2026-12-08).
		for (const from of ['page', 'text', 'photo'] as const) {
			assert.equal(en.auto(from), 'Imported automatically');
			assert.equal(en.autoLine(from), 'Have a quick look that everything was read right.');
			assert.equal(de.auto(from), 'Automatisch importiert');
			assert.equal(de.autoLine(from), 'Prüf kurz, ob alles richtig erkannt wurde.');
		}
		assert.equal(en.auto('recipe'), 'Tidied up automatically');
		assert.equal(de.auto('recipe'), 'Automatisch aufgeräumt');
		assert.equal(de.autoLine('recipe'), 'Prüf kurz, ob alles stimmt.');
		for (const t of [en, de]) {
			for (const from of SOURCES) {
				assert.doesNotMatch(`${t.auto(from)} ${t.autoLine(from)}`, /match|überein/i);
			}
		}
	});

	it('names a page only for a page, in every line that names the source', () => {
		for (const from of SOURCES.filter((one) => one !== 'page')) {
			const lines = (t: typeof en) => [
				t.auto(from),
				t.autoLine(from),
				t.choice(from, 'A', 'B'),
				t.amountDiffers(from, '500 g', '50 g'),
				t.nameDiffers(from, 'x'),
				t.lineAdded(from, 'x'),
				t.reworded(from, 'x'),
				t.rewordedUnknown(from),
				t.usePageText(from),
				t.servingsPage(from, 'x'),
				t.noSteps(from)
			];
			for (const line of lines(en)) assert.doesNotMatch(line, /\bpage\b/i, `${from}: ${line}`);
			for (const line of lines(de)) assert.doesNotMatch(line, /\bSeite\b/, `${from}: ${line}`);
		}
	});

	it('writes no em dash in any of them', () => {
		for (const from of SOURCES) {
			for (const t of [en, de]) {
				assert.doesNotMatch(
					[t.auto(from), t.autoLine(from), t.noSteps(from), t.usePageText(from)].join(' '),
					/\u2014/
				);
			}
		}
	});
});

describe('sourceOf', () => {
	const prefill = {
		name: 'X',
		timeMinutes: null,
		servings: null,
		ingredientLines: [],
		steps: [],
		photo: null
	};

	it('takes the draft’s own word first', () => {
		assert.equal(sourceOf({ prefill, source: 'text', site: 'chefkoch.de' }), 'text');
	});

	it('reads a draft kept before drafts said: a tidy, a page, photos, a paste', () => {
		assert.equal(sourceOf({ prefill, recipeId: 'r1' }), 'recipe');
		assert.equal(sourceOf({ prefill, site: 'chefkoch.de' }), 'page');
		assert.equal(
			sourceOf({
				prefill: { ...prefill, checks: [{ kind: 'from-photo', level: 'info', at: 'recipe' }] }
			}),
			'photo'
		);
		assert.equal(sourceOf({ prefill }), 'text');
	});
});
