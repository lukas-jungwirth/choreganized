/**
 * Pages written to keep the server busy (→ DECISIONS #392). It is one process: while it
 * reads a page, nobody's app gets an answer. Each of these took more than ten seconds
 * before, most of them minutes, and takes a third of a second at most now. The limit here is
 * generous because CI machines are slow; what it tells apart is seconds from minutes.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { readFetchedPage } from './recipe-import';

const PAGE = 3 * 1024 * 1024; // MAX_PAGE_BYTES
const LIMIT_MS = 5000;

const fill = (unit: string, size = PAGE) => unit.repeat(Math.floor(size / unit.length));
const card = (fields: object) =>
	`<script type="application/ld+json">${JSON.stringify({
		'@type': 'Recipe',
		recipeIngredient: ['1 egg'],
		recipeInstructions: ['Cook it well.'],
		...fields
	})}</script>`;
const group = (count: number) =>
	'<div class="wprm-recipe-ingredient-group wprm-recipe-ingredient">'.repeat(count);

const PAGES: Record<string, () => string> = {
	'elements inside each other': () => fill('<div>', PAGE / 2) + fill('</div>', PAGE / 2),
	'furniture side by side': () => fill('<nav></nav>'),
	'comment sections side by side': () => fill('<div class=comment></div>'),
	'drawings without an end': () => fill('<svg><path>'),
	'tables without rows': () => card({}) + fill('<table></table>'),
	'tables without an end': () => card({}) + fill('<table>'),
	'empty rules before a table': () => card({}) + fill('<hr><table></table>'),
	'ingredient groups inside ingredient groups': () =>
		card({ recipeIngredient: Array(500).fill('1 egg') }) + fill(group(150) + '</div>'.repeat(150)),
	'one property named twenty thousand times': () =>
		`<div itemscope itemtype="https://schema.org/Recipe"><p itemprop="${fill('ingredients ', 240_000)}">` +
		fill('word ', 700_000) +
		'</p></div>',
	'script tags without an end': () => fill('<script '),
	'cards without an end': () => fill('<script type="application/ld+json">'),
	'a method of nothing but <': () => card({ recipeInstructions: fill('<') }),
	'a method of paragraphs without a >': () => card({ recipeInstructions: fill('<p ') }),
	'an ingredient of nothing but <': () => card({ recipeIngredient: [fill('<')] }),
	'a name of nothing but <': () => card({ name: fill('<') }),
	'template code without an end': () => card({ recipeInstructions: [fill('{{a(')] }),
	'portion amounts without an end': () => card({ recipeInstructions: [fill('[a|')] }),
	'brackets without an end': () => card({ recipeIngredient: [fill('(,')] }),
	'lines that each open one bracket more': () =>
		card({ recipeIngredient: Array(300_000).fill('(a)(b') }),
	'a part’s name of brackets': () => card({ recipeIngredient: [`${fill('a (')}:`, '1 egg'] }),
	'a time of a million digits': () => card({ totalTime: '1'.repeat(PAGE) }),
	'a step in a million pieces': () =>
		card({ recipeInstructions: [{ '@type': 'HowToStep', text: Array(700_000).fill('a') }] })
};

describe('a page made to keep the server busy', () => {
	for (const [name, page] of Object.entries(PAGES)) {
		it(name, () => {
			const html = page();
			const start = performance.now();
			readFetchedPage({ html, finalUrl: 'https://example.com/' });
			const took = performance.now() - start;
			assert.ok(took < LIMIT_MS, `took ${Math.round(took)} ms`);
		});
	}
});
