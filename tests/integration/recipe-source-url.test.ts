/**
 * A recipe's link to the original (→ DECISIONS #353): what a link import
 * fetched, or what was typed in the editor, through the recipe service. Saved
 * as the form posts it, cleared by an empty field, left alone by a form that
 * posts none; never anything but an http(s) link, whoever the caller is; kept
 * by a duplicate and by a tidy; never another household's.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { AiProvider } from '$lib/ai';
import { catalog } from '$lib/i18n';
import type { Connection } from '$lib/server/ai/run';
import type { GenerateRequest, ProviderAdapter } from '$lib/server/ai/types';
import { tidyRecipe } from '$lib/server/services/ai-import';
import {
	createRecipe,
	duplicateRecipe,
	getRecipe,
	updateRecipe
} from '$lib/server/services/recipes';
import { keyMaker, postedFields } from '$lib/utils/recipe-editor';
import { reviewSourceUrl, startReview } from '$lib/utils/recipe-review';
import { readRecipeForm } from '$lib/server/recipe-form';
import { type RecipeInput, type RecipePrefill } from '$lib/utils/recipes';
import { answerFor } from '../../scripts/fake-ai';
import { makeHousehold } from '../helpers/db';

const m = catalog('de');
const LINK = 'https://www.chefkoch.de/rezepte/120181051167042/Lasagne.html';

const LASAGNE: RecipeInput = {
	name: 'Lasagne',
	timeMinutes: 90,
	servings: 4,
	ingredientLines: ['500 g Hackfleisch', '1 Prise Salz'],
	steps: [{ text: 'Das Hackfleisch anbraten und salzen.', uses: null, timer: null }]
};

/** The editor's form, as it posts: the name, and the link field when given. */
function posted(fields: Record<string, string>): FormData {
	const form = new FormData();
	form.set('name', 'Lasagne');
	form.append('ingredient', '500 g Hackfleisch');
	form.append('step', 'Das Hackfleisch anbraten.');
	for (const [name, value] of Object.entries(fields)) form.set(name, value);
	return form;
}

function read(form: FormData): RecipeInput {
	const parsed = readRecipeForm(form, m);
	assert.ok('input' in parsed, JSON.stringify(parsed));
	return parsed.input;
}

describe('the link to the original recipe', () => {
	it('is stored as the form posts it, and read back with the recipe', () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, read(posted({ sourceUrl: LINK })));
		assert.equal(getRecipe(householdId, id)?.sourceUrl, LINK);
	});

	it('is none for a recipe made without one', () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, LASAGNE);
		assert.equal(getRecipe(householdId, id)?.sourceUrl, null);
	});

	it('is refused by the form when it is no web link, and the save does not happen', () => {
		for (const bad of ['javascript:alert(1)', 'ftp://example.org/rezept', 'kein link']) {
			assert.deepEqual(readRecipeForm(posted({ sourceUrl: bad }), m), {
				error: m.errors.recipes.sourceUrl,
				field: 'sourceUrl'
			});
		}
	});

	it('is never stored as anything but an http(s) link, whoever calls the service', () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, {
			...LASAGNE,
			sourceUrl: 'javascript:alert(document.cookie)'
		});
		assert.equal(getRecipe(householdId, id)?.sourceUrl, null);
	});

	it('changes with an edit, clears with an empty field, and stays when none is posted', () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, { ...LASAGNE, sourceUrl: LINK });

		// A page from before the link posts no field: the link stays.
		assert.equal(updateRecipe(householdId, id, read(posted({}))), true);
		assert.equal(getRecipe(householdId, id)?.sourceUrl, LINK);

		const other = 'https://cookingcatrin.at/lasagne/';
		assert.equal(updateRecipe(householdId, id, read(posted({ sourceUrl: other }))), true);
		assert.equal(getRecipe(householdId, id)?.sourceUrl, other);

		assert.equal(updateRecipe(householdId, id, read(posted({ sourceUrl: '' }))), true);
		assert.equal(getRecipe(householdId, id)?.sourceUrl, null);
	});

	it('goes with a duplicate', () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, { ...LASAGNE, sourceUrl: LINK });
		const copy = duplicateRecipe(householdId, owner.id, id, '(copy)');
		assert.ok(copy);
		assert.equal(getRecipe(householdId, copy)?.sourceUrl, LINK);
	});

	it('is never another household’s to read or change', () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, { ...LASAGNE, sourceUrl: LINK });
		const other = makeHousehold();

		assert.equal(getRecipe(other.householdId, id), null);
		assert.equal(
			updateRecipe(other.householdId, id, { ...LASAGNE, sourceUrl: 'https://evil.example/' }),
			false
		);
		assert.equal(duplicateRecipe(other.householdId, other.owner.id, id, '(copy)'), null);
		assert.equal(getRecipe(householdId, id)?.sourceUrl, LINK);
	});
});

/* ── A tidy (→ plan 48) ───────────────────────────────────────────────────── */

const primary: Connection = {
	slot: 'primary',
	provider: 'gemini',
	apiKey: 'k',
	model: 'g',
	vision: true
};

/** The fake provider of the journeys, answering in-process. */
function fakeRun() {
	const make = (provider: AiProvider): ProviderAdapter => ({
		defaultBaseUrl: `https://${provider}.test`,
		generate: async (_call, request: GenerateRequest) =>
			answerFor('gemini', request.schema as Record<string, unknown>, { parts: request.parts }),
		listModels: async () => [],
		recommend: () => null
	});
	return {
		adapters: {
			gemini: make('gemini'),
			openai: make('openai'),
			anthropic: make('anthropic'),
			openrouter: make('openrouter')
		}
	};
}

describe('a tidy keeps the link', () => {
	it('through the review and its Save, as the routes do it', async () => {
		const { householdId, owner } = makeHousehold();
		const id = createRecipe(householdId, owner.id, { ...LASAGNE, sourceUrl: LINK });
		const recipe = getRecipe(householdId, id)!;

		const result = await tidyRecipe([primary], recipe, {
			labels: m.units.labels,
			run: fakeRun()
		});
		// What the recipe screen's `tidy` action hands the review.
		const prefill: RecipePrefill = {
			...result.value,
			photo: null,
			suggested: null,
			sourceUrl: recipe.sourceUrl
		};
		const draft = { prefill, source: 'recipe' as const, recipeId: id };
		const review = startReview(draft, keyMaker('t'));

		// What the review posts on Save.
		const form = new FormData();
		form.set('name', review.name);
		form.set('timeMinutes', String(review.timeMinutes ?? ''));
		form.set('servings', String(review.servings ?? ''));
		for (const [name, value] of postedFields(review.editor)) form.append(name, value);
		const link = reviewSourceUrl(review, draft, recipe);
		if (link !== undefined) form.set('sourceUrl', link ?? '');

		assert.equal(updateRecipe(householdId, id, read(form)), true);
		assert.equal(getRecipe(householdId, id)?.sourceUrl, LINK);
	});
});
