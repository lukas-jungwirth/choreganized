/**
 * The editor's parts and what it posts (→ plan 46): parts move rows, a step
 * that came without links is saved with the matcher's reading as stored
 * links, and `readRecipeForm` reads back exactly what was posted.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { catalog } from '$lib/i18n';
import {
	addPart,
	flatten,
	fromPrefill,
	findRow,
	fromRecipe,
	hasParts,
	keyMaker,
	moveToPart,
	openPrefill,
	splitPair,
	postedFields,
	recheckLinks,
	savedLinks,
	renamePart,
	shiftRow,
	suggesting,
	linkTargets,
	linkedNames,
	type EditorPart
} from './recipe-editor';
import { readRecipeForm } from '../server/recipe-form';
import { offeredLinks } from './step-link-editor';
import { tokens } from './step-links';
import type { SavedRecipe } from './recipes';

const lasagne: Pick<SavedRecipe, 'ingredients' | 'steps'> = {
	ingredients: [
		{ id: 'i1', name: 'Zwiebel', quantity: 1, unit: null, note: null, section: 'Bolognese' },
		{
			id: 'i2',
			name: 'Karotten',
			quantity: 400,
			unit: 'g',
			note: 'geschält',
			section: 'Bolognese'
		},
		{ id: 'i3', name: 'Butter', quantity: 30, unit: 'g', note: null, section: 'Béchamel' }
	],
	steps: [
		{
			text: 'Zwiebelwürfel und 200 g Karotten anbraten.',
			section: 'Bolognese',
			uses: [{ ingredientId: 'i1', quantity: null, phrase: 'Zwiebelwürfel', amountPhrase: null }],
			timer: null
		},
		{ text: 'Die Butter schmelzen.', section: 'Béchamel', uses: null, timer: null }
	]
};

const names = <T>(parts: EditorPart<T>[]) => parts.map((part) => part.name);

const m = catalog('en');

/** What the form reader makes of the posted fields. */
function read(fields: [string, string][]) {
	const form = new FormData();
	form.set('name', 'Lasagne');
	for (const [name, value] of fields) form.append(name, value);
	const parsed = readRecipeForm(form, m);
	assert.ok('input' in parsed);
	return parsed.input;
}

describe('parts', () => {
	it('opens a saved recipe in its parts', () => {
		const state = fromRecipe(lasagne, keyMaker());
		assert.deepEqual(names(state.ingredients), ['Bolognese', 'Béchamel']);
		assert.deepEqual(names(state.steps), ['Bolognese', 'Béchamel']);
		assert.equal(hasParts(state), true);
	});

	it('adds a part below what is there, leaving the rows above without one', () => {
		const key = keyMaker();
		const state = fromPrefill({ ingredientLines: ['1 Zwiebel', '2 Eier'], steps: [] }, key);
		assert.equal(hasParts(state), false);
		const parts = addPart(state.ingredients, 'Béchamel', key);
		assert.deepEqual(names(parts), [null, 'Béchamel']);
		assert.deepEqual(
			flatten(parts).map(({ row, section }) => [row.name, section]),
			[
				['Zwiebel', null],
				['Eier', null]
			]
		);
	});

	it('dissolves a part emptied of its name into the one above', () => {
		const state = fromRecipe(lasagne, keyMaker());
		const parts = renamePart(state.ingredients, 'Béchamel', '  ');
		assert.deepEqual(names(parts), ['Bolognese']);
		assert.deepEqual(
			parts[0].rows.map((row) => row.name),
			['Zwiebel', 'Karotten', 'Butter']
		);
	});

	it('moves a row to the end of any part, and "no part" above every heading', () => {
		const key = keyMaker();
		const state = fromRecipe(lasagne, key);
		const butter = state.ingredients[1].rows[0].id;
		const zwiebel = state.ingredients[0].rows[0].id;
		const moved = moveToPart(state.ingredients, butter, 'Bolognese', key);
		assert.deepEqual(
			moved[0].rows.map((row) => row.name),
			['Zwiebel', 'Karotten', 'Butter']
		);
		const loose = moveToPart(state.ingredients, zwiebel, null, key);
		assert.deepEqual(names(loose), [null, 'Bolognese', 'Béchamel']);
		const third = moveToPart(state.ingredients, zwiebel, 'Schichten', key);
		assert.deepEqual(names(third), ['Bolognese', 'Béchamel', 'Schichten']);
	});

	it('moves a row across a part’s edge one step at a time', () => {
		const state = fromRecipe(lasagne, keyMaker());
		const first = state.steps[1].rows[0].id;
		const up = shiftRow(state.steps, first, -1);
		assert.equal(up[0].rows.length, 2);
		assert.equal(up[1].rows.length, 0);
	});
});

describe('findRow', () => {
	const { ingredients } = fromRecipe(lasagne, keyMaker());
	const butter = ingredients[1].rows[0];

	it('finds a row with its part and its number, counted through the parts', () => {
		assert.deepEqual(findRow(ingredients, butter.id), {
			row: butter,
			part: ingredients[1],
			number: 3
		});
	});

	it('finds nothing for a row that is gone, or for none', () => {
		assert.equal(findRow(ingredients, 'gone'), null);
		assert.equal(findRow(ingredients, null), null);
	});
});

describe('what the editor posts', () => {
	it('posts each ingredient as its fields, with its note and part', () => {
		const input = read(postedFields(fromRecipe(lasagne, keyMaker())));
		assert.deepEqual(input.ingredients?.[1], {
			name: 'Karotten',
			quantity: 400,
			unit: 'g',
			note: 'geschält',
			section: 'Bolognese'
		});
		assert.deepEqual(input.ingredientLines, []);
	});

	it('saves a step that came without links with the matcher’s reading as stored links', () => {
		const input = read(postedFields(fromRecipe(lasagne, keyMaker())));
		assert.deepEqual(input.steps[1].uses, [
			{ ingredient: 2, quantity: null, phrase: 'Butter', amountPhrase: null }
		]);
		// A step that had its links keeps them, and nothing is guessed on top.
		assert.deepEqual(input.steps[0].uses, [
			{ ingredient: 0, quantity: null, phrase: 'Zwiebelwürfel', amountPhrase: null }
		]);
	});

	it('suggests again once a linked step’s text is edited, with the amount beside the word', () => {
		const key = keyMaker();
		const state = fromRecipe(lasagne, key);
		const step = state.steps[0].rows[0];
		assert.equal(suggesting(step), false);
		const edited = { ...step, text: `${step.text} Dann 200 g Karotten dazu.` };
		assert.equal(suggesting(edited), true);
		const targets = linkTargets(state.ingredients);
		const [offer] = offeredLinks(edited.text, tokens(edited.text), targets, edited.links);
		assert.equal(offer.phrase, 'Karotten');
		assert.equal(offer.amountPhrase, '200 g');
		assert.equal(offer.quantity, 200);
	});

	it('never posts a link to a row that is gone', () => {
		const state = fromRecipe(lasagne, keyMaker());
		state.ingredients[0].rows.splice(0, 1);
		const input = read(postedFields(state));
		assert.deepEqual(input.steps[0].uses, []);
	});
});

describe('after the review (plan 46)', () => {
	it('saves nothing unasked for a linked step whose text was edited', () => {
		const state = fromRecipe(lasagne, keyMaker());
		const step = state.steps[0].rows[0];
		const edited = { ...step, text: `${step.text} Dann die Karotten dazu.` };
		assert.deepEqual(savedLinks(edited, linkTargets(state.ingredients)), step.links);
	});

	it('names what a step links as Save stores it, in the list’s order (#355)', () => {
		const state = fromRecipe(lasagne, keyMaker());
		const targets = linkTargets(state.ingredients);
		const [first] = state.steps[0].rows;
		const butter = state.steps[1].rows[0];
		assert.deepEqual(linkedNames(first, targets), ['Zwiebel']);
		// A step without stored links: the matcher's words count, as they save.
		assert.deepEqual(linkedNames(butter, targets), ['Butter']);
	});

	it('checks a row’s links again when its amount changes', () => {
		const state = fromRecipe(lasagne, keyMaker());
		const karotten = state.ingredients[0].rows[1];
		const step = state.steps[0].rows[0];
		step.links.push({
			ingredient: karotten.id,
			phrase: 'Karotten',
			amountPhrase: '200 g',
			quantity: 200
		});
		const halved = recheckLinks(state.steps, { key: karotten.id, quantity: 100, unit: 'g' });
		assert.equal(halved[0].rows[0].links.at(-1)?.quantity, null);
		const kilo = recheckLinks(state.steps, { key: karotten.id, quantity: 1, unit: 'kg' });
		assert.equal(kilo[0].rows[0].links.at(-1)?.quantity, 0.2);
		const more = recheckLinks(state.steps, { key: karotten.id, quantity: 800, unit: 'g' });
		assert.equal(more[0].rows[0].links.at(-1)?.quantity, 200);
	});

	/** One row and a step taking `amountPhrase` of it, the row then changed, as saved. */
	function afterEdit(
		row: { quantity: number; unit: string },
		link: { amountPhrase: string; quantity: number | null },
		to: { quantity: number; unit: string }
	) {
		const state = fromRecipe(
			{
				ingredients: [{ id: 'mehl', name: 'Mehl', note: null, section: null, ...row }],
				steps: [
					{
						text: `${link.amountPhrase} Mehl sieben.`,
						section: null,
						uses: [{ ingredientId: 'mehl', phrase: 'Mehl', ...link }],
						timer: null
					}
				]
			},
			keyMaker()
		);
		const key = state.ingredients[0].rows[0].id;
		Object.assign(state.ingredients[0].rows[0], to);
		const steps = recheckLinks(state.steps, { key, ...to });
		return read(postedFields({ ...state, steps })).steps[0].uses?.[0].quantity;
	}

	it('keeps a step’s 500 g when its row goes from 1 kg to 2 kg', () => {
		const half = { amountPhrase: '500 g', quantity: 0.5 };
		assert.equal(afterEdit({ quantity: 1, unit: 'kg' }, half, { quantity: 2, unit: 'kg' }), 0.5);
		assert.equal(afterEdit({ quantity: 1, unit: 'kg' }, half, { quantity: 2000, unit: 'g' }), 500);
		const quarter = { amountPhrase: '250 ml', quantity: 0.25 };
		assert.equal(afterEdit({ quantity: 1, unit: 'L' }, quarter, { quantity: 2, unit: 'L' }), 0.25);
	});

	it('keeps the share of a range, read by its first number', () => {
		const some = { amountPhrase: '300 - 400 g', quantity: 0.3 };
		assert.equal(afterEdit({ quantity: 1, unit: 'kg' }, some, { quantity: 2, unit: 'kg' }), 0.3);
		assert.equal(afterEdit({ quantity: 1, unit: 'kg' }, some, { quantity: 900, unit: 'g' }), 300);
		assert.equal(afterEdit({ quantity: 1, unit: 'kg' }, some, { quantity: 200, unit: 'g' }), null);
		// One that said "all of it" still does.
		const all = { amountPhrase: '300 - 400 g', quantity: null };
		assert.equal(afterEdit({ quantity: 1, unit: 'kg' }, all, { quantity: 2, unit: 'kg' }), null);
	});
});

describe('a pair split in two (DECISIONS #357)', () => {
	it('splits two single words joined by und, and or &', () => {
		assert.deepEqual(splitPair('Salz und Pfeffer'), ['Salz', 'Pfeffer']);
		assert.deepEqual(splitPair('Salt and pepper'), ['Salt', 'Pepper']);
		assert.deepEqual(splitPair('Salz & Pfeffer'), ['Salz', 'Pfeffer']);
	});

	it('leaves a hyphen, more words, or one word alone', () => {
		assert.equal(splitPair('Rot- und Weißwein'), null);
		assert.equal(splitPair('Mac and Cheese Sauce'), null);
		assert.equal(splitPair('Pfeffer'), null);
		assert.equal(splitPair('Salz oder Pfeffer'), null);
	});

	const prefill = {
		ingredientLines: ['Salz und Pfeffer', '200 g Mehl und Zucker', 'Öl und Essig'],
		ingredientDetails: [null, null, { note: 'zum Braten', section: null }],
		steps: [
			{
				text: 'Mit Salz und Pfeffer würzen.',
				uses: [{ ingredient: 0, quantity: null, phrase: 'Salz und Pfeffer', amountPhrase: null }],
				timer: null
			},
			{
				text: 'Abschmecken.',
				uses: [{ ingredient: 0, quantity: null, phrase: null, amountPhrase: null }],
				timer: null
			},
			{
				text: 'Nur Pfeffer drüber.',
				uses: [{ ingredient: 0, quantity: null, phrase: 'Pfeffer', amountPhrase: null }],
				timer: null
			}
		]
	};

	it('makes two rows of a pair with no amount and no note, each linked by its own word', () => {
		const opened = openPrefill(prefill, keyMaker('p'), undefined, { keep: new Set() });
		const rows = flatten(opened.state.ingredients).map(({ row }) => row.name);
		assert.deepEqual(rows, ['Salz', 'Pfeffer', 'Mehl und Zucker', 'Öl und Essig']);
		const byId = new Map(flatten(opened.state.ingredients).map(({ row }) => [row.id, row.name]));
		const said = flatten(opened.state.steps).map(({ row }) =>
			row.links.map((link) => `${byId.get(link.ingredient)}:${link.phrase}`)
		);
		assert.deepEqual(said, [
			['Salz:Salz', 'Pfeffer:Pfeffer'],
			['Salz:null', 'Pfeffer:null'],
			['Pfeffer:Pfeffer']
		]);
		// A check on the line stands on its first row.
		assert.equal(byId.get(opened.rows[0]!), 'Salz');
	});

	it('keeps a line a check stands on, and opens as one row without the option', () => {
		const kept = openPrefill(prefill, keyMaker('k'), undefined, { keep: new Set([0]) });
		assert.equal(flatten(kept.state.ingredients)[0].row.name, 'Salz und Pfeffer');
		const plain = openPrefill(prefill, keyMaker('n'));
		assert.equal(flatten(plain.state.ingredients)[0].row.name, 'Salz und Pfeffer');
	});
});
