/**
 * The recipe form's step timer on the wire (→ plan 21, DECISIONS #147).
 *
 * `stepTimer` is a hidden field, i.e. a POST body like any other: a hand-rolled
 * request owes nothing to the form that usually sends it. So everything that
 * isn't a timer cook mode could run reads as "no timer" — never as an error,
 * and never as a step that can't be saved.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { catalog } from '$lib/i18n';
import {
	mergeSuggestions,
	readRecipeForm,
	readSourceUrl,
	readStepTimer,
	recipeShareText,
	sourceHost,
	SOURCE_URL_MAX,
	type TagSuggestion
} from './recipes';
import { MAX_TIMER_SECONDS, MIN_TIMER_SECONDS, TIMER_LABEL_MAX } from './timer-parse';

describe('readStepTimer', () => {
	it('reads what the form posts', () => {
		assert.deepEqual(readStepTimer('{"seconds":600,"label":"Nudeln"}'), {
			seconds: 600,
			label: 'Nudeln'
		});
		assert.deepEqual(readStepTimer('{"seconds":90,"label":null}'), { seconds: 90, label: null });
	});

	it('treats an empty field as a step that reads its own text', () => {
		assert.equal(readStepTimer(''), null);
		assert.equal(readStepTimer(undefined), null);
	});

	it('trims and caps a name, and calls a blank one "after its step"', () => {
		assert.deepEqual(readStepTimer('{"seconds":60,"label":"  Reis \\n kochen  "}'), {
			seconds: 60,
			label: 'Reis kochen'
		});
		assert.equal(readStepTimer('{"seconds":60,"label":"   "}')?.label, null);
		assert.equal(
			readStepTimer(JSON.stringify({ seconds: 60, label: 'x'.repeat(500) }))?.label?.length,
			TIMER_LABEL_MAX
		);
		assert.equal(readStepTimer('{"seconds":60,"label":42}')?.label, null);
	});

	it('refuses a length cook mode could never run, without refusing the step', () => {
		for (const seconds of [
			0,
			-60,
			MIN_TIMER_SECONDS - 1,
			MAX_TIMER_SECONDS + 1,
			1e12,
			1.5,
			Number.NaN
		]) {
			assert.equal(readStepTimer(JSON.stringify({ seconds })), null, String(seconds));
		}
		assert.equal(readStepTimer('{"seconds":"600"}'), null);
		assert.deepEqual(readStepTimer(JSON.stringify({ seconds: MAX_TIMER_SECONDS })), {
			seconds: MAX_TIMER_SECONDS,
			label: null
		});
	});

	it('reads garbage as no timer', () => {
		for (const value of ['not json', '[600]', 'null', '600', '{"label":"Reis"}', '{']) {
			assert.equal(readStepTimer(value), null, value);
		}
	});
});

describe('mergeSuggestions (→ plan 41)', () => {
	const page: TagSuggestion = { tags: ['kind:soup'], diet: 'vegan', from: 'page' };
	const ai: TagSuggestion = {
		tags: ['meal:lunch', 'meal:dinner', 'kind:main', 'free:gluten'],
		diet: 'vegetarian',
		from: 'ai'
	};

	it('keeps the page’s word per group and lets the AI fill the rest', () => {
		assert.deepEqual(mergeSuggestions(page, ai), {
			tags: ['meal:lunch', 'meal:dinner', 'kind:soup', 'free:gluten'],
			diet: 'vegan',
			from: 'both'
		});
	});

	it('is the page’s alone when the AI adds nothing new', () => {
		assert.deepEqual(
			mergeSuggestions(page, { tags: ['kind:main'], diet: 'meat', from: 'ai' }),
			page
		);
	});

	it('is either side alone when the other has nothing', () => {
		assert.equal(mergeSuggestions(null, ai), ai);
		assert.equal(mergeSuggestions(page, null), page);
		assert.equal(mergeSuggestions(null, null), null);
	});
});

/**
 * The link to the original recipe (→ DECISIONS #353): it ends up in an `href`
 * on the recipe screen, so only an http(s) link is ever one.
 */
describe('readSourceUrl', () => {
	it('keeps an http(s) link, written the way URL writes it', () => {
		assert.equal(
			readSourceUrl('  https://www.chefkoch.de/rezepte/1/Lasagne.html?utm_source=app '),
			'https://www.chefkoch.de/rezepte/1/Lasagne.html?utm_source=app'
		);
		assert.equal(readSourceUrl('http://Example.org'), 'http://example.org/');
	});

	it('reads a link typed without its scheme as https', () => {
		assert.equal(
			readSourceUrl('chefkoch.de/rezepte/1/Lasagne.html'),
			'https://chefkoch.de/rezepte/1/Lasagne.html'
		);
	});

	it('refuses anything that is not a web link', () => {
		for (const bad of [
			'javascript:alert(1)',
			'JavaScript:alert(1)',
			'data:text/html,<b>hi</b>',
			'ftp://example.org/x',
			'mailto:a@b.at',
			'https://user:secret@example.org/',
			'not a link',
			'lasagne',
			'',
			'   ',
			42,
			null,
			undefined
		]) {
			assert.equal(readSourceUrl(bad), null, String(bad));
		}
	});

	it('refuses a link longer than the cap', () => {
		const long = `https://example.org/${'a'.repeat(SOURCE_URL_MAX)}`;
		assert.equal(readSourceUrl(long), null);
	});
});

describe('sourceHost', () => {
	it('names the site without its www', () => {
		assert.equal(sourceHost('https://www.chefkoch.de/rezepte/1/Lasagne.html'), 'chefkoch.de');
		assert.equal(sourceHost('https://cookingcatrin.at/erdaepfelsalat/'), 'cookingcatrin.at');
		assert.equal(sourceHost('https://www2.example.org/x'), 'www2.example.org');
	});

	it('names nothing for what is no link', () => {
		assert.equal(sourceHost('javascript:alert(1)'), null);
		assert.equal(sourceHost(null), null);
		assert.equal(sourceHost(undefined), null);
	});
});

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
});

describe('recipeShareText: the link to the original', () => {
	const m = catalog('de');
	const recipe = {
		name: 'Lasagne',
		timeMinutes: null,
		servings: null,
		ingredients: [],
		steps: [{ text: 'Backen.' }]
	};

	it('ends with the link when the recipe has one', () => {
		const text = recipeShareText({ ...recipe, sourceUrl: 'https://www.chefkoch.de/r/1' }, m);
		assert.ok(text.endsWith('\n\nOriginal: https://www.chefkoch.de/r/1'), text);
	});

	it('says nothing of a link it does not have', () => {
		assert.ok(!recipeShareText(recipe, m).includes('Original'));
	});
});
