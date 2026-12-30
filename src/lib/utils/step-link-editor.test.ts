/**
 * A step's links while they are made (→ plan 46, utils/step-link-editor.ts): which
 * amount a word may take, what is offered, and what a tap in the link sheet does.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
	amountChoices,
	amountFits,
	amountToFollow,
	giveAmount,
	giveWord,
	linkAt,
	linkRuns,
	linkWord,
	offeredLinks,
	ownsAmount,
	suggestLinks,
	toggleFollows,
	withOffered,
	wordChoices,
	type EditorLink,
	type LinkTarget
} from './step-link-editor';
import { renderStep, tokens } from './step-links';

const targets: LinkTarget[] = [
	{ key: 'zwiebel', name: 'Zwiebel', quantity: 1, unit: null },
	{ key: 'oel', name: 'Olivenöl', quantity: 2, unit: 'tbsp' },
	{ key: 'hack', name: 'Faschiertes', quantity: 500, unit: 'g' },
	{ key: 'zimt', name: 'Zimt', quantity: 0.5, unit: 'tsp' },
	{ key: 'milch', name: 'Milch', quantity: 0.5, unit: 'L' },
	{ key: 'tomaten', name: 'Tomaten', quantity: 5, unit: null },
	{ key: 'eier', name: 'Eier', quantity: 2, unit: null },
	{ key: 'butter', name: 'Butter', quantity: 100, unit: 'g' },
	{ key: 'zucker', name: 'Zucker', quantity: 100, unit: 'g' },
	{ key: 'karotten', name: 'Karotten', quantity: 400, unit: 'g' },
	{ key: 'mehl', name: 'Mehl', quantity: 200, unit: 'g' }
];
const target = (id: string) => targets.find((row) => row.key === id)!;

describe('linkWord', () => {
	const linkAt = (text: string, word: string, id: string) => {
		const start = text.indexOf(word);
		return linkWord(text, tokens(text), start, start + word.length, target(id));
	};

	it('links the amount in front of the word with it, as the step’s share', () => {
		assert.deepEqual(linkAt('200 g Karotten schälen.', 'Karotten', 'karotten'), {
			ingredient: 'karotten',
			phrase: 'Karotten',
			amountPhrase: '200 g',
			quantity: 200
		});
	});

	it('takes the whole row as no share, and a range as no share either', () => {
		assert.equal(linkAt('400 g Karotten schälen.', 'Karotten', 'karotten').quantity, null);
		assert.equal(linkAt('400 g Karotten schälen.', 'Karotten', 'karotten').amountPhrase, '400 g');
		const oil = linkAt('1 - 2 EL Olivenöl erhitzen.', 'Olivenöl', 'oel');
		assert.equal(oil.amountPhrase, '1 - 2 EL');
		assert.equal(oil.quantity, null);
	});

	it('leaves an amount above the row’s total, or in another unit, unlinked', () => {
		assert.equal(linkAt('600 g Karotten schälen.', 'Karotten', 'karotten').amountPhrase, null);
		assert.equal(linkAt('2 EL Karotten schälen.', 'Karotten', 'karotten').amountPhrase, null);
	});

	it('finds the amount after the word in brackets, and none in another sentence', () => {
		assert.equal(linkAt('Karotten (200 g) schälen.', 'Karotten', 'karotten').amountPhrase, '200 g');
		assert.equal(
			linkAt('Nimm 200 g. Karotten schälen.', 'Karotten', 'karotten').amountPhrase,
			null
		);
	});

	it('links a word that is not the ingredient’s name, with its amount', () => {
		assert.deepEqual(linkAt('1 Zwiebelwürfel anbraten.', 'Zwiebelwürfel', 'zwiebel'), {
			ingredient: 'zwiebel',
			phrase: 'Zwiebelwürfel',
			amountPhrase: '1',
			quantity: null
		});
	});

	it('stores an amount cook mode then rewrites for twice as many', () => {
		const text = '200 g Karotten schälen.';
		const made = linkAt(text, 'Karotten', 'karotten');
		const uses = [{ ingredientId: 'karotten', ...made }];
		const rows = targets.map((row) => ({ ...row, id: row.key }));
		const [amount, , word] = renderStep({ text, uses }, rows, 2).segments;
		assert.deepEqual([amount.text, amount.scaledFrom], ['400 g', '200 g']);
		assert.deepEqual([word.text, word.ingredient?.id], ['Karotten', 'karotten']);
	});
});

describe('amountFits', () => {
	it('takes the amount with the word on a row in the bigger unit', () => {
		const text = '500 g Mehl sieben.';
		const row = { key: 'mehl', name: 'Mehl', quantity: 1, unit: 'kg' };
		const made = linkWord(text, tokens(text), 6, 10, row);
		assert.equal(made.amountPhrase, '500 g');
		assert.equal(made.quantity, 0.5);
	});

	it('compares a unit by what it measures', () => {
		assert.deepEqual(amountFits('1 Esslöffel', target('oel')), { fits: true, share: 1 });
		assert.deepEqual(amountFits('2', target('eier')), { fits: true, share: null });
		assert.equal(amountFits('2 Stk.', target('eier')).fits, true);
	});

	it('reads g on a kg row and ml on a litre row, the share in the row’s unit', () => {
		const mehl = { quantity: 1, unit: 'kg' };
		assert.deepEqual(amountFits('500 g', mehl), { fits: true, share: 0.5 });
		assert.deepEqual(amountFits('1000 g', mehl), { fits: true, share: null });
		assert.deepEqual(amountFits('1200 g', mehl), { fits: false, share: null });
		assert.deepEqual(amountFits('250 ml', { quantity: 1, unit: 'L' }), { fits: true, share: 0.25 });
		// The other way round, and never across weight and volume.
		assert.deepEqual(amountFits('0,5 kg', { quantity: 800, unit: 'g' }), {
			fits: true,
			share: 500
		});
		assert.deepEqual(amountFits('500 ml', mehl), { fits: false, share: null });
	});

	it('never gives a share of nothing: a pinch of a big row is the smallest amount stored', () => {
		assert.deepEqual(amountFits('2 g', { quantity: 1, unit: 'kg' }), { fits: true, share: 0.01 });
	});

	it('measures a range by its first number, as a row stores one', () => {
		// "1 - 2 EL Öl" is a row of 1 EL, so the same words in a step are all of it.
		assert.deepEqual(amountFits('1 - 2 EL', { quantity: 1, unit: 'tbsp' }), {
			fits: true,
			share: null
		});
		assert.deepEqual(amountFits('300 - 400 g', { quantity: 1, unit: 'kg' }), {
			fits: true,
			share: null
		});
		assert.equal(amountFits('2 - 3 EL', { quantity: 1, unit: 'tbsp' }).fits, false);
	});
});

describe('suggestLinks', () => {
	it('suggests an exact name, and nothing for a compound', () => {
		assert.deepEqual(
			suggestLinks('Die Zwiebel und die Zwiebelwürfel.', targets, []).map((one) => one.phrase),
			['Zwiebel']
		);
		assert.deepEqual(suggestLinks('Die Zwiebelwürfel anbraten.', targets, []), []);
	});

	it('never suggests a row the step already links', () => {
		const linked = [{ ingredient: 'zwiebel', phrase: 'Zwiebelwürfel' }];
		assert.deepEqual(suggestLinks('Zwiebelwürfel und Zwiebel.', targets, linked), []);
	});

	it('never suggests a word inside a linked phrase, nor a dismissed one', () => {
		const linked = [{ ingredient: 'hack', phrase: 'Butter und Mehl' }];
		assert.deepEqual(suggestLinks('Butter und Mehl verrühren.', targets, linked), []);
		assert.deepEqual(suggestLinks('Butter schmelzen.', targets, [], ['butter']), []);
	});

	it('says where the suggested word stands', () => {
		const [one] = suggestLinks('Das Mehl sieben.', targets, []);
		assert.deepEqual(one, { ingredient: 'mehl', phrase: 'Mehl', start: 4, end: 8 });
	});
});

describe('a household’s own word in a step (plan 46 review)', () => {
	it('reads its plural as the amount’s unit, and as the row’s', () => {
		const known = new Set(['ring']);
		assert.deepEqual(
			tokens('2 Ringe Fleischwurst würfeln.', known).map((token) => token.text),
			['2 Ringe', 'Fleischwurst', 'würfeln']
		);
		assert.deepEqual(amountFits('2 Ringe', { quantity: 2, unit: 'Ring' }), {
			fits: true,
			share: null
		});
	});
});

describe('an amount has one owner (DECISIONS #355)', () => {
	const rowsHere: LinkTarget[] = [
		...targets,
		{ key: 'senf', name: 'Senf', quantity: 2, unit: 'tsp' },
		{ key: 'schmand', name: 'Schmand', quantity: 200, unit: 'g' },
		{ key: 'kaese', name: 'Käse', quantity: 150, unit: 'g' }
	];
	const offered = (text: string) =>
		Object.fromEntries(
			offeredLinks(text, tokens(text), rowsHere, []).map((one) => [one.phrase, one.amountPhrase])
		);

	it('gives an amount to the word it stands before, not to the next one too', () => {
		assert.deepEqual(offered('2 TL Senf, Schmand und 150 g Käse verrühren.'), {
			Senf: '2 TL',
			Schmand: null,
			Käse: '150 g'
		});
	});

	it('across a line break the amount still goes to its own word', () => {
		assert.deepEqual(offered('Schmand mit 2 TL Senf und 150 g\nKäse verrühren.'), {
			Schmand: null,
			Senf: '2 TL',
			Käse: '150 g'
		});
	});

	it('standing before beats standing after; brackets after a word are that word’s', () => {
		// "Butter 100 g Zucker": before Zucker, after Butter: the Zucker's.
		assert.deepEqual(offered('Butter 100 g Zucker verrühren.'), {
			Butter: null,
			Zucker: '100 g'
		});
		assert.deepEqual(offered('Butter (100 g) und Zucker verrühren.'), {
			Butter: '100 g',
			Zucker: null
		});
	});

	it('never takes an amount another link already holds', () => {
		const text = '100 g Butter und Zucker verrühren.';
		const all = tokens(text);
		const amount = all.find((token) => token.kind === 'amount')!;
		const start = text.indexOf('Zucker');
		assert.equal(
			ownsAmount(text, all, amount, start, start + 6, [
				{ phrase: 'Butter', amountPhrase: '100 g' }
			]),
			false
		);
	});
});

/* ── What a tap in the link sheet does ─────────────────────────────────────── */

const made = (
	ingredient: string,
	phrase: string | null,
	amountPhrase: string | null = null,
	quantity: number | null = null
): EditorLink => ({ ingredient, phrase, amountPhrase, quantity });

/** The amount token `written` in `text`, the `nth` one of its kind. */
const amountIn = (text: string, written: string, nth = 0) =>
	tokens(text).filter((token) => token.kind === 'amount' && token.text === written)[nth];

describe('withOffered', () => {
	it('puts what the matcher recognises after the step’s own links, as plain links', () => {
		const text = '200 g Karotten und die Zwiebel anbraten.';
		assert.deepEqual(withOffered(text, tokens(text), targets, [made('zwiebel', 'Zwiebel')]), [
			made('zwiebel', 'Zwiebel'),
			made('karotten', 'Karotten', '200 g', 200)
		]);
	});

	it('offers nothing that was turned down', () => {
		const text = 'Karotten schälen.';
		assert.deepEqual(withOffered(text, tokens(text), targets, [], ['karotten']), []);
	});
});

describe('linkRuns', () => {
	const show = (text: string, links: EditorLink[]) =>
		linkRuns(text, tokens(text), links)
			.map((run) =>
				run.kind === 'plain'
					? run.text
					: run.kind === 'linked'
						? `[${text.slice(run.start, run.end)}→${run.link}]`
						: run.kind === 'scaled'
							? `{${run.token.text}→${run.link}}`
							: run.kind === 'amount'
								? `<${run.token.text}>`
								: `_${run.token.text}_`
			)
			.join('');

	it('draws links and their amounts, leaves other words tappable and a time plain', () => {
		assert.equal(
			show('200 g Karotten und 2 EL Öl 5 Min. braten.', [made('karotten', 'Karotten', '200 g')]),
			'{200 g→0} [Karotten→0] _und_ <2 EL> _Öl_ 5 Min. _braten_.'
		);
	});

	it('draws every place a linked word stands, and the amount only beside it', () => {
		assert.equal(
			show('Mehl sieben, 100 g Mehl dazu.', [made('mehl', 'Mehl', '100 g', 100)]),
			'[Mehl→0] _sieben_, {100 g→0} [Mehl→0] _dazu_.'
		);
	});

	it('puts the text back together, whatever is linked', () => {
		const text = 'Zucker, 3 EL Milch (½ l) bei 180 °C.\nFertig!';
		for (const links of [[], [made('milch', 'Milch', '½ l'), made('zucker', 'EL Milch')]]) {
			const runs = linkRuns(text, tokens(text), links);
			const whole = runs.map((run) =>
				run.kind === 'plain'
					? run.text
					: run.kind === 'linked'
						? text.slice(run.start, run.end)
						: run.token.text
			);
			assert.equal(whole.join(''), text);
		}
	});

	it('marks the amounts cook mode will rewrite', () => {
		const text = 'Alles mit 150 g verrühren, dann den Käse darüber.';
		const links = [made('mehl', null, '150 g')];
		const drawn = linkRuns(text, tokens(text), links).filter((run) => run.kind === 'scaled');
		const cooked = renderStep(
			{ text, uses: links.map((link) => ({ ingredientId: link.ingredient, ...link })) },
			targets.map((row) => ({ ...row, id: row.key })),
			2
		).segments.filter((segment) => segment.scaledFrom);
		assert.deepEqual(
			drawn.map((run) => run.kind === 'scaled' && run.token.text),
			cooked.map((segment) => segment.scaledFrom)
		);
	});
});

describe('the rows to pick from', () => {
	const keys = (rows: LinkTarget[]) => rows.map((row) => row.key);

	it('for a word: the one it is linked to, then the likely ones, then the list’s order', () => {
		const order = keys(wordChoices(targets, 'Zwiebelwürfel', 'mehl'));
		assert.deepEqual(order.slice(0, 3), ['mehl', 'zwiebel', 'oel']);
		assert.deepEqual(keys(wordChoices(targets, null, null)), keys(targets));
	});

	it('for an amount: the step’s own, those of its unit first, then the unit’s', () => {
		const links = [made('zwiebel', 'Zwiebel'), made('mehl', 'Mehl')];
		const order = keys(amountChoices(targets, links, '150 g'));
		assert.deepEqual(order.slice(0, 4), ['mehl', 'zwiebel', 'hack', 'karotten']);
	});
});

describe('giveWord', () => {
	const text = '200 g Karotten und Mehl.';
	const start = text.indexOf('Karotten');

	it('links a new word with the amount beside it, after the others', () => {
		const links = [made('mehl', 'Mehl')];
		assert.deepEqual(giveWord(text, tokens(text), links, start, start + 8, target('karotten')), [
			made('mehl', 'Mehl'),
			made('karotten', 'Karotten', '200 g', 200)
		]);
	});

	it('changes a linked word’s ingredient in its place', () => {
		const links = [made('karotten', 'Karotten', '200 g', 200), made('mehl', 'Mehl')];
		assert.equal(linkAt(text, links, start, start + 8), 0);
		assert.deepEqual(giveWord(text, tokens(text), links, start, start + 8, target('zwiebel')), [
			made('zwiebel', 'Karotten'),
			made('mehl', 'Mehl')
		]);
	});
});

describe('giveAmount', () => {
	it('puts the amount on the row’s own link, with its share', () => {
		const text = 'Alles mit 150 g verrühren, dann das Mehl.';
		assert.deepEqual(
			giveAmount(text, [made('mehl', 'Mehl')], amountIn(text, '150 g'), target('mehl')),
			[made('mehl', 'Mehl', '150 g', 150)]
		);
	});

	it('takes it from the link that held it, and makes a link without words', () => {
		const text = '100 g Butter schmelzen.';
		const links = [made('butter', 'Butter', '100 g', 50)];
		assert.deepEqual(giveAmount(text, links, amountIn(text, '100 g'), target('mehl')), [
			made('butter', 'Butter'),
			made('mehl', null, '100 g', 100)
		]);
	});

	it('only scales the text when the unit is not the row’s: the share stays', () => {
		const text = '2 EL Mehl dazu.';
		assert.deepEqual(
			giveAmount(text, [made('mehl', 'Mehl', null, 30)], amountIn(text, '2 EL'), target('mehl')),
			[made('mehl', 'Mehl', '2 EL', 30)]
		);
	});

	it('refuses one the step says twice, away from the row’s words', () => {
		const text = '150 g hier, 150 g dort.';
		assert.equal(giveAmount(text, [], amountIn(text, '150 g', 1), target('mehl')), null);
	});
});

describe('an amount’s switch', () => {
	const text = '200 g Karotten schälen.';
	const all = tokens(text);
	const row = target('karotten');

	it('stops following, and follows again with its share', () => {
		const on = [made('karotten', 'Karotten', '200 g', 200)];
		const off = toggleFollows(text, all, on, 0, row);
		assert.deepEqual(off, [made('karotten', 'Karotten', null, 200)]);
		assert.equal(amountToFollow(text, all, off, 0, row)?.text, '200 g');
		assert.deepEqual(toggleFollows(text, all, off, 0, row), on);
	});

	it('is not offered for another unit, another link’s amount, or a link without words', () => {
		const other = [made('eier', 'Karotten')];
		assert.equal(amountToFollow(text, all, other, 0, target('eier')), null);
		const taken = [made('karotten', 'Karotten'), made('mehl', null, '200 g')];
		assert.equal(amountToFollow(text, all, taken, 0, row), null);
		assert.equal(amountToFollow(text, all, [made('karotten', null)], 0, row), null);
		assert.deepEqual(toggleFollows(text, all, other, 0, target('eier')), other);
	});
});
