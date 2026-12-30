/**
 * A step's links while they are made (→ plan 46, SPEC §4.4): which amount a word
 * may take and what share of the row it stands for, what the matcher offers, and
 * what each tap in the link sheet changes. Drawing a step from links that are
 * stored is `step-links.ts`; this is the side that decides what gets stored, for
 * the editor, the import's review and its gate (`amountFits`).
 *
 * Pure, no `$lib`, relative imports with their extension (→ `ingredients.ts`).
 */
import { canonical, clampAmount, parseQuantity } from './amounts.ts';
import { highlightStep, plainName } from './step-highlight.ts';
import {
	beside,
	locateAmounts,
	NUMBERS,
	occurrences,
	placeAmounts,
	type StepToken
} from './step-links.ts';

/** An amount token read: its first and its largest number, and its unit word. */
export type ReadAmount = { first: number | null; most: number | null; unit: string | null };

/** "1 - 2 EL" → 1, 2, "EL"; "200 g" → 200, 200, "g"; "3" → 3, 3, null. */
export function readAmount(written: string): ReadAmount {
	const numbers = [...written.matchAll(NUMBERS)].map((match) => parseQuantity(match[0]));
	const unit = written
		.replace(NUMBERS, ' ')
		.replace(/[-–—]|(?<![\p{L}])(?:bis|to)(?![\p{L}])/giu, ' ')
		.trim();
	const values = numbers.filter((value): value is number => value !== null);
	return {
		first: numbers[0] ?? null,
		most: values.length ? Math.max(...values) : null,
		unit: unit || null
	};
}

/**
 * The amount token standing **beside** the word at `[start, end)` by the rule
 * cook mode rewrites by (`locateAmounts`): the nearest one before it with at
 * most three words between, else the first after it. Null when there is none.
 */
export function amountBeside(
	text: string,
	all: readonly StepToken[],
	start: number,
	end: number
): StepToken | null {
	const amounts = all.filter((token) => token.kind === 'amount');
	const before = amounts
		.filter((token) => token.end <= start && beside(text.slice(token.end, start), false))
		.at(-1);
	if (before) return before;
	return (
		amounts.find((token) => token.start >= end && beside(text.slice(end, token.start), true)) ??
		null
	);
}

/** A row the editor links to: the form's own key, and what the row says. */
export type LinkTarget = {
	key: string;
	name: string;
	quantity: number | null;
	unit: string | null;
};

/** A link as the editor holds it (→ plan 43's columns): which row, the words, the share. */
export type EditorLink = {
	ingredient: string;
	phrase: string | null;
	amountPhrase: string | null;
	quantity: number | null;
};

/**
 * What an amount in the text says about a row it stands beside: whether it
 * may follow the number of people on its own (it measures what the row does,
 * g on a kg row included, and is not more than the row's total), and the
 * step's share it stands for, in the row's unit (null when it is all of the
 * row, or a range, or does not fit). A range counts by its first number, the
 * one a row keeps of it, so "1 - 2 EL" fits the row that line made.
 */
export function amountFits(
	written: string,
	row: Pick<LinkTarget, 'quantity' | 'unit'>
): { fits: boolean; share: number | null } {
	const { fits, share, range } = partOf(written, row);
	return { fits, share: range ? null : share };
}

/**
 * A link's share read again after its row changed. A range gives no share by
 * itself, but a link that `had` one (the import reads "1 - 2 EL" of 3 as 1)
 * keeps it, by the range's first number.
 */
export function shareAgain(
	written: string,
	had: number | null,
	row: Pick<LinkTarget, 'quantity' | 'unit'>
): number | null {
	return had === null ? amountFits(written, row).share : partOf(written, row).share;
}

/** An amount's first number as a part of the row, in the row's unit; null when it is all of it. */
function partOf(
	written: string,
	row: Pick<LinkTarget, 'quantity' | 'unit'>
): { fits: boolean; share: number | null; range: boolean } {
	const read = readAmount(written);
	const range = read.first !== read.most;
	// "2 Eier" counts pieces as surely as "2 Stk. Eier" does.
	const mine = canonical(read.first, read.unit || 'pcs');
	const total = canonical(row.quantity, row.unit || 'pcs');
	if (
		!mine ||
		!total ||
		!row.quantity ||
		mine.key !== total.key ||
		mine.value > total.value * 1.005
	)
		return { fits: false, share: null, range };
	// Two decimals, as a share is stored, and never down to nothing.
	const part = Math.max(clampAmount((mine.value / total.value) * row.quantity) ?? 0, 0.01);
	return { fits: true, share: part < row.quantity ? part : null, range };
}

/**
 * Whether `amount` is the run cook mode will rewrite for the link `phrase`:
 * `locateAmounts` finds it beside one of the phrase's occurrences.
 */
export function amountFollows(text: string, phrase: string, amount: StepToken): boolean {
	return locateAmounts(text, phrase, amount.text).some(([at]) => at === amount.start);
}

/** How an amount stands to a word: before it (an amount's usual place) or after, and how far. */
type Standing = { before: boolean; distance: number };

function standing(
	text: string,
	all: readonly StepToken[],
	amount: StepToken,
	start: number,
	end: number
): Standing | null {
	const found = amountBeside(text, all, start, end);
	if (!found || found.start !== amount.start) return null;
	return found.end <= start
		? { before: true, distance: start - found.end }
		: { before: false, distance: found.start - end };
}

/** Whether `a` has the better claim: standing before beats standing after, then the nearer. */
function nearer(a: Standing, b: Standing): boolean {
	if (a.before !== b.before) return a.before;
	return a.distance < b.distance;
}

/**
 * The amount runs a step's links already hold, by where they stand: an amount
 * has one owner (→ DECISIONS #355).
 */
export function heldAmounts(
	text: string,
	links: readonly Pick<EditorLink, 'phrase' | 'amountPhrase'>[]
): Set<number> {
	return new Set(
		links.flatMap((link) =>
			link.amountPhrase
				? placeAmounts(
						text,
						link.phrase ? occurrences(text, link.phrase) : [],
						link.amountPhrase
					).map(([at]) => at)
				: []
		)
	);
}

/**
 * Whether the word at `[start, end)` may take `amount` (→ DECISIONS #355): no
 * other link holds it, and no other word in `others` has a better claim to it.
 * In "2 TL Senf, Schmand und 150 g Käse" the 2 TL is the Senf's, never the
 * Schmand's; an exact tie goes to neither.
 */
export function ownsAmount(
	text: string,
	all: readonly StepToken[],
	amount: StepToken,
	start: number,
	end: number,
	others: readonly Pick<EditorLink, 'phrase' | 'amountPhrase'>[]
): boolean {
	if (heldAmounts(text, others).has(amount.start)) return false;
	const mine = standing(text, all, amount, start, end);
	if (!mine) return false;
	for (const other of others) {
		if (!other.phrase) continue;
		for (const [from, to] of occurrences(text, other.phrase)) {
			if (from === start && to === end) continue;
			const theirs = standing(text, all, amount, from, to);
			if (theirs && !nearer(mine, theirs)) return false;
		}
	}
	return true;
}

/**
 * A new link for the word at `[start, end)`: the word as written, and the
 * amount beside it when that amount fits the row (→ plan 46: "400 g Karotten"
 * links the 400 g with the word) and is this word's to take: `others` are the
 * step's other links and suggested words, and an amount nearer one of them, or
 * held by one, is not (→ DECISIONS #355). An amount left over is linked by
 * tapping it. The amount is kept only where cook mode will find it.
 */
export function linkWord(
	text: string,
	all: readonly StepToken[],
	start: number,
	end: number,
	row: LinkTarget,
	others: readonly Pick<EditorLink, 'phrase' | 'amountPhrase'>[] = []
): EditorLink {
	const phrase = text.slice(start, end);
	const amount = amountBeside(text, all, start, end);
	const fit = amount ? amountFits(amount.text, row) : null;
	const found =
		amount !== null &&
		fit !== null &&
		fit.fits &&
		amountFollows(text, phrase, amount) &&
		ownsAmount(text, all, amount, start, end, others);
	return {
		ingredient: row.key,
		phrase,
		amountPhrase: found ? amount.text : null,
		quantity: found ? fit.share : null
	};
}

/** A word the matcher would link, offered rather than linked (→ plan 46). */
export type LinkSuggestion = {
	ingredient: string;
	phrase: string;
	start: number;
	end: number;
};

/**
 * The words of a step the matcher recognises (`highlightStep`), as
 * suggestions: one per row, the first place the text names it. A row this
 * step already links is never suggested again, nor is a word inside a linked
 * phrase, nor a phrase in `dismissed` (compared without case). A compound
 * ("Zwiebelwürfel") is suggested for nothing: the matcher reads whole words.
 */
export function suggestLinks(
	text: string,
	ingredients: readonly LinkTarget[],
	links: readonly Pick<EditorLink, 'ingredient' | 'phrase'>[],
	dismissed: readonly string[] = []
): LinkSuggestion[] {
	const linked = new Set(links.map((link) => link.ingredient));
	const taken = links.flatMap((link) => (link.phrase ? occurrences(text, link.phrase) : []));
	const skip = new Set(dismissed.map((phrase) => phrase.toLowerCase()));
	const open = ingredients.filter((row) => !linked.has(row.key));

	const found: LinkSuggestion[] = [];
	let at = 0;
	for (const segment of highlightStep(text, open).segments) {
		const start = at;
		at += segment.text.length;
		const row = segment.ingredient;
		if (!row || found.some((one) => one.ingredient === row.key)) continue;
		if (taken.some(([from, to]) => from < at && to > start)) continue;
		if (skip.has(segment.text.toLowerCase())) continue;
		found.push({ ingredient: row.key, phrase: segment.text, start, end: at });
	}
	return found;
}

/**
 * The links a step's suggestions make (→ plan 46, DECISIONS #355): each word
 * the matcher recognises as the link tapping it would make, the step's links
 * and the other suggested words competing for each amount, so one amount
 * never goes to two of them.
 */
export function offeredLinks(
	text: string,
	all: readonly StepToken[],
	targets: readonly LinkTarget[],
	links: readonly EditorLink[],
	dismissed: readonly string[] = []
): (EditorLink & { start: number; end: number })[] {
	const byKey = new Map(targets.map((row) => [row.key, row]));
	const offers = suggestLinks(text, targets, links, dismissed);
	return offers.flatMap((one) => {
		const row = byKey.get(one.ingredient);
		if (!row) return [];
		const others = [
			...links,
			...offers
				.filter((other) => other !== one)
				.map((other) => ({ phrase: other.phrase, amountPhrase: null }))
		];
		return [
			{ ...linkWord(text, all, one.start, one.end, row, others), start: one.start, end: one.end }
		];
	});
}

/** A step's links with what the matcher offers among them, as links like any other. */
export function withOffered(
	text: string,
	all: readonly StepToken[],
	targets: readonly LinkTarget[],
	links: readonly EditorLink[],
	dismissed: readonly string[] = []
): EditorLink[] {
	const offered = offeredLinks(text, all, targets, links, dismissed);
	return [
		...links,
		...offered.map(({ ingredient, phrase, amountPhrase, quantity }) => ({
			ingredient,
			phrase,
			amountPhrase,
			quantity
		}))
	];
}

/* ── The link sheet: the text as it is tapped, and what a tap changes ──────── */

/** One piece of the step's text in the sheet, and what a tap on it is about. */
export type LinkRun =
	| { kind: 'plain'; text: string }
	| { kind: 'word'; token: StepToken }
	| { kind: 'amount'; token: StepToken }
	| { kind: 'linked'; start: number; end: number; link: number }
	| { kind: 'scaled'; token: StepToken; link: number };

/** Where cook mode would draw this amount for a link: beside its words, or its one place. */
function placed(
	text: string,
	link: Pick<EditorLink, 'phrase'>,
	amount: string
): [number, number][] {
	return placeAmounts(text, link.phrase ? occurrences(text, link.phrase) : [], amount);
}

/**
 * The text as runs: linked words and their amounts where cook mode will draw them,
 * every other word and amount on its own, and times and temperatures plain.
 */
export function linkRuns(
	text: string,
	all: readonly StepToken[],
	links: readonly EditorLink[]
): LinkRun[] {
	const claims: { start: number; end: number; run: LinkRun }[] = [];
	links.forEach((link, at) => {
		for (const [start, end] of link.phrase ? occurrences(text, link.phrase) : []) {
			claims.push({ start, end, run: { kind: 'linked', start, end, link: at } });
		}
		if (!link.amountPhrase) return;
		for (const [start, end] of placed(text, link, link.amountPhrase)) {
			const token = all.find((one) => one.start === start) ?? {
				start,
				end,
				text: text.slice(start, end),
				kind: 'amount' as const
			};
			claims.push({ start, end, run: { kind: 'scaled', token, link: at } });
		}
	});
	for (const token of all) {
		if (token.kind === 'fixed') continue;
		if (claims.some((claim) => claim.start < token.end && claim.end > token.start)) continue;
		claims.push({ start: token.start, end: token.end, run: { kind: token.kind, token } });
	}

	claims.sort((a, b) => a.start - b.start || b.end - a.end);
	const out: LinkRun[] = [];
	let cursor = 0;
	for (const claim of claims) {
		if (claim.start < cursor) continue;
		if (claim.start > cursor) out.push({ kind: 'plain', text: text.slice(cursor, claim.start) });
		out.push(claim.run);
		cursor = claim.end;
	}
	if (cursor < text.length) out.push({ kind: 'plain', text: text.slice(cursor) });
	return out;
}

/** The link the word at `[start, end)` belongs to now, by its place in the list; -1 for none. */
export function linkAt(
	text: string,
	links: readonly EditorLink[],
	start: number,
	end: number
): number {
	return links.findIndex(
		(link) =>
			link.phrase !== null &&
			occurrences(text, link.phrase).some(([from, to]) => from === start && to === end)
	);
}

/** The rows a word can be linked to: the one it is linked to now first, then likely ones. */
export function wordChoices(
	targets: readonly LinkTarget[],
	word: string | null,
	current: string | null
): LinkTarget[] {
	const lower = word?.toLowerCase() ?? '';
	const likely = (row: LinkTarget) => {
		if (row.key === current) return 2;
		const name = plainName(row.name).toLowerCase();
		return lower && name && (lower.includes(name) || name.includes(lower)) ? 1 : 0;
	};
	return [...targets].sort((a, b) => likely(b) - likely(a));
}

/**
 * The rows an amount may go to: the step's own ingredients first, those
 * whose unit it is before the rest, then everything else.
 */
export function amountChoices(
	targets: readonly LinkTarget[],
	links: readonly Pick<EditorLink, 'ingredient'>[],
	written: string
): LinkTarget[] {
	const inStep = new Set(links.map((link) => link.ingredient));
	const likely = (row: LinkTarget) =>
		(inStep.has(row.key) ? 2 : 0) + (amountFits(written, row).fits ? 1 : 0);
	return [...targets].sort((a, b) => likely(b) - likely(a));
}

/** A word given to a row, with the amount beside it: a new link, or in place of its old one. */
export function giveWord(
	text: string,
	all: readonly StepToken[],
	links: readonly EditorLink[],
	start: number,
	end: number,
	row: LinkTarget
): EditorLink[] {
	const at = linkAt(text, links, start, end);
	const others = links.filter((_, one) => one !== at);
	const made = linkWord(text, all, start, end, row, others);
	return at >= 0 ? links.map((link, one) => (one === at ? made : link)) : [...links, made];
}

/**
 * An amount given to a row by hand (→ DECISIONS #355): taken from whichever
 * link held it, put on the row's link in this step (its worded one first),
 * or on a new link without words. Its share is the amount when the unit is
 * the row's; another unit only scales the text. An amount the step says
 * twice, away from the row's words, would be a guess, and is refused: null.
 */
export function giveAmount(
	text: string,
	links: readonly EditorLink[],
	token: StepToken,
	row: LinkTarget
): EditorLink[] | null {
	const worded = links.findIndex((link) => link.ingredient === row.key && link.phrase);
	const bare = links.findIndex((link) => link.ingredient === row.key && !link.phrase);
	const at = worded >= 0 ? worded : bare;
	const target: EditorLink =
		at >= 0 ? links[at] : { ingredient: row.key, phrase: null, amountPhrase: null, quantity: null };
	const here = (link: EditorLink, amount: string) =>
		placed(text, link, amount).some(([start]) => start === token.start);
	if (!here(target, token.text)) return null;

	const fit = amountFits(token.text, row);
	const made: EditorLink = {
		...target,
		amountPhrase: token.text,
		quantity: fit.fits ? fit.share : target.quantity
	};
	const kept = links.map((link, one) => {
		if (one === at) return made;
		// Its share went with it: the words stay linked, the amount is the other's now.
		return link.amountPhrase && here(link, link.amountPhrase)
			? { ...link, amountPhrase: null, quantity: null }
			: link;
	});
	return at >= 0 ? kept : [...kept, made];
}

/**
 * The amount beside a link's words that cook mode would rewrite and that fits its
 * row. Offered as a switch only where it could follow on its own: its unit is the
 * row's, and it is no other link's. Any other amount beside the word is linked by
 * tapping it.
 */
export function amountToFollow(
	text: string,
	all: readonly StepToken[],
	links: readonly EditorLink[],
	at: number,
	row: LinkTarget | undefined
): StepToken | null {
	const { phrase } = links[at];
	if (!phrase || !row) return null;
	const others = links.filter((_, one) => one !== at);
	for (const [start, end] of occurrences(text, phrase)) {
		const amount = amountBeside(text, all, start, end);
		if (
			amount &&
			amountFollows(text, phrase, amount) &&
			amountFits(amount.text, row).fits &&
			ownsAmount(text, all, amount, start, end, others)
		)
			return amount;
	}
	return null;
}

/** A linked amount tapped, or its switch: it stops following, or follows again. */
export function toggleFollows(
	text: string,
	all: readonly StepToken[],
	links: readonly EditorLink[],
	at: number,
	row: LinkTarget | undefined
): EditorLink[] {
	const link = links[at];
	const put = (next: EditorLink) => links.map((one, index) => (index === at ? next : one));
	if (link.amountPhrase) return put({ ...link, amountPhrase: null });
	const amount = amountToFollow(text, all, links, at, row);
	if (!amount || !row) return [...links];
	return put({
		...link,
		amountPhrase: amount.text,
		quantity: amountFits(amount.text, row).share
	});
}
