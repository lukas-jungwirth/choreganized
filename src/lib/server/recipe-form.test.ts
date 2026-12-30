/** The recipe form as its four pages post it. The whole round trip is `recipe-editor.test.ts`. */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { catalog } from '$lib/i18n';
import { RECIPE_NAME_MAX, SOURCE_URL_MAX } from '$lib/utils/recipes';
import { readRecipeForm } from './recipe-form';

describe('readRecipeForm: the link to the original', () => {
	const m = catalog('en');
	const form = (fields: Record<string, string>) => {
		const data = new FormData();
		data.set('name', 'Lasagne');
		for (const [key, value] of Object.entries(fields)) data.set(key, value);
		return data;
	};
	const read = (fields: Record<string, string>) => {
		const parsed = readRecipeForm(form(fields), m);
		assert.ok('input' in parsed, JSON.stringify(parsed));
		return parsed.input;
	};

	it('reads the link, and an empty field as none', () => {
		assert.equal(
			read({ sourceUrl: 'https://www.chefkoch.de/rezepte/1' }).sourceUrl,
			'https://www.chefkoch.de/rezepte/1'
		);
		assert.equal(read({ sourceUrl: '  ' }).sourceUrl, null);
	});

	it('leaves it be when the form sends no field: a page from before the link', () => {
		assert.equal('sourceUrl' in read({}), false);
	});

	it('refuses a link that is none, on its own field', () => {
		assert.deepEqual(readRecipeForm(form({ sourceUrl: 'javascript:alert(1)' }), m), {
			error: m.errors.recipes.sourceUrl,
			field: 'sourceUrl'
		});
	});

	it('says which field it means, and only ever points at one there is', () => {
		const refusal = (fields: Record<string, string>) => {
			const parsed = readRecipeForm(form(fields), m);
			return 'error' in parsed ? [parsed.field, parsed.error] : null;
		};
		assert.deepEqual(refusal({ name: '\u200b' }), ['name', m.errors.recipes.name]);
		const long = 'x'.repeat(RECIPE_NAME_MAX + 1);
		assert.deepEqual(refusal({ name: long }), ['name', m.errors.keepUnder(RECIPE_NAME_MAX)]);
		assert.equal(
			refusal({ sourceUrl: `https://a.at/${'x'.repeat(SOURCE_URL_MAX)}` })?.[0],
			'sourceUrl'
		);
		assert.deepEqual(refusal({ servings: '1e2' }), ['name', m.errors.numberBetween(0, 99, false)]);
	});
});
