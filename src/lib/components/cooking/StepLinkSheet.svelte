<!--
	A step's links [E3] (→ plan 46, SPEC §4.4): tap a word to link it to an
	ingredient, and an amount beside that word goes with it.

	- The step's text on top, every word tappable, drawn **as cook mode will
	  draw it**: a linked word underlined, a linked amount in gold. "Show for
	  4 / 8 people" rewrites it the way cook mode will (the recipe's servings
	  and twice that; absent without servings).
	- Tap a word: the list below gives way to "Link “…” to" with the
	  ingredients, the likely one first. Tap a linked word: pick another.
	- An amount standing beside the linked word (`locateAmounts`' rule) is
	  linked with it when its unit is the row's, it is not more than the row's
	  total, and no other word has a better claim to it (`linkWord`,
	  `ownsAmount`: one amount, one owner, DECISIONS #355); its row then carries
	  a switch, "follows the number of people" or "stays as written", and
	  tapping a linked amount in the text lets it stay as written.
	- **Any other amount is linked by hand** (Lukas, 2026-12-08): tapped, it
	  asks "„150 g“ belongs to", the step's ingredients first, and is linked
	  wherever it stands (cook mode finds it by `placeAmounts`). One the step
	  says twice, away from its words, cannot be told apart, and a tap says so.
	  A time or a temperature is not tappable at all.
	- **What the matcher recognises arrives linked**, solid, with a ✕ like any
	  other link (Lukas, 2026-12-08: confirming each suggestion was a tap per
	  word, and Save saved them anyway). Links without words ("used without
	  being named") are listed under the links, with "Add ingredient".

	Built to be mounted on its own (plan 45's review opens it): it takes the
	step's text, links and the ingredient rows, and hands back the links and
	the words turned down. Mounted per opening.
-->
<script lang="ts">
	import { announceWhen } from '$lib/announce.svelte';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { messages } from '$lib/i18n';
	import { scaleQuantity } from '$lib/utils/ingredients';
	import { plainName } from '$lib/utils/step-highlight';
	import {
		amountBeside,
		amountFits,
		amountFollows,
		linkWord,
		occurrences,
		offeredLinks,
		ownsAmount,
		placeAmounts,
		scaleAmountPhrase,
		tokens,
		type EditorLink,
		type LinkTarget,
		type StepToken
	} from '$lib/utils/step-links';
	import X from '@lucide/svelte/icons/x';
	import { untrack } from 'svelte';

	type Props = {
		/** The step's number, for the eyebrow. */
		index: number;
		text: string;
		links: EditorLink[];
		/** Suggested words turned down before, as written. */
		dismissed: string[];
		/** Whether the matcher's reading is offered (→ `recipe-editor.ts` `suggesting`): it opens linked. */
		suggesting: boolean;
		/** The ingredient rows a word can be linked to. */
		targets: LinkTarget[];
		/** The recipe's servings: "Show for 4 / 8 people"; null: no such control. */
		servings: number | null;
		/** The household's own unit words, lowercased, so "2 Kugel" is one amount. */
		known?: ReadonlySet<string>;
		onsave: (links: EditorLink[], dismissed: string[]) => void;
		onclose: () => void;
	};

	let {
		index,
		text,
		links: given,
		dismissed: turnedDown,
		suggesting,
		targets,
		servings,
		known,
		onsave,
		onclose
	}: Props = $props();

	const m = messages();
	const t = m.cooking.form.links;
	const uid = $props.id();

	let open = $state(true);
	/** The step's links, and what the matcher recognises, linked as the sheet opens. */
	let links = $state<EditorLink[]>(
		untrack(() => {
			const own = given.map((link) => ({ ...link }));
			if (!suggesting) return own;
			const offered = offeredLinks(text, tokens(text, known), targets, own, turnedDown);
			return [
				...own,
				...offered.map(({ ingredient, phrase, amountPhrase, quantity }) => ({
					ingredient,
					phrase,
					amountPhrase,
					quantity
				}))
			];
		})
	);
	let dismissed = $state<string[]>(untrack(() => [...turnedDown]));
	/** 1 or 2: "Show for 4 / 8 people". */
	let factor = $state(1);
	/**
	 * What is being linked: a word (a range of the text), an amount tapped to
	 * give it an ingredient, or "an ingredient without words".
	 */
	let picking = $state<{ start: number; end: number } | { amount: StepToken } | 'unnamed' | null>(
		null
	);
	/** What a tap on an amount that cannot follow says, until the next tap. */
	let notice = $state<string | null>(null);
	announceWhen(() => notice);

	const toks = $derived(tokens(text, known));
	const byKey = $derived(new Map(targets.map((row) => [row.key, row])));

	type Run =
		| { kind: 'plain'; text: string }
		| { kind: 'word'; token: StepToken }
		| { kind: 'amount'; token: StepToken }
		| { kind: 'linked'; start: number; end: number; link: number }
		| { kind: 'scaled'; token: StepToken; link: number };

	/** The text as runs: what each piece is, and what a tap on it does. */
	const runs = $derived.by(() => {
		const claims: { start: number; end: number; run: Run }[] = [];
		links.forEach((link, at) => {
			const phrases = link.phrase ? occurrences(text, link.phrase) : [];
			for (const [start, end] of phrases) {
				claims.push({ start, end, run: { kind: 'linked', start, end, link: at } });
			}
			if (!link.amountPhrase) return;
			// Where cook mode draws it: beside its words, or its one place in the step.
			for (const [start, end] of placeAmounts(text, phrases, link.amountPhrase)) {
				const token = toks.find((one) => one.start === start) ?? {
					start,
					end,
					text: text.slice(start, end),
					kind: 'amount' as const
				};
				claims.push({ start, end, run: { kind: 'scaled', token, link: at } });
			}
		});
		for (const token of toks) {
			if (claims.some((claim) => claim.start < token.end && claim.end > token.start)) continue;
			if (token.kind === 'fixed') continue;
			claims.push({
				start: token.start,
				end: token.end,
				run: token.kind === 'amount' ? { kind: 'amount', token } : { kind: 'word', token }
			});
		}

		claims.sort((a, b) => a.start - b.start || b.end - a.end);
		const out: Run[] = [];
		let cursor = 0;
		for (const claim of claims) {
			if (claim.start < cursor) continue;
			if (claim.start > cursor) out.push({ kind: 'plain', text: text.slice(cursor, claim.start) });
			out.push(claim.run);
			cursor = claim.end;
		}
		if (cursor < text.length) out.push({ kind: 'plain', text: text.slice(cursor) });
		return out;
	});

	/** What the colour of a word says, in words. */
	const linkedTo = (link: number) => t.linkedTo(byKey.get(links[link].ingredient)?.name ?? '');

	/** A linked amount as the text shows it for the factor picked. */
	function shown(written: string): string {
		return scaleAmountPhrase(written, factor);
	}

	/** An amount of a row, for the factor picked: "400 g", "2 EL". */
	function amountOf(quantity: number | null, unit: string | null): string {
		return m.units.amount(scaleQuantity(quantity, factor), unit);
	}

	/** The rows to pick from, the likely one (or the one linked now) first. */
	function choices(word: string | null, current: string | null): LinkTarget[] {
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
	function amountChoices(token: StepToken): LinkTarget[] {
		const inStep = new Set(links.map((link) => link.ingredient));
		const likely = (row: LinkTarget) =>
			(inStep.has(row.key) ? 2 : 0) + (amountFits(token.text, row).fits ? 1 : 0);
		return [...targets].sort((a, b) => likely(b) - likely(a));
	}

	/** The link a word in the text belongs to now, if any. */
	function linkAt(start: number, end: number): number {
		return links.findIndex(
			(link) =>
				link.phrase !== null &&
				occurrences(text, link.phrase).some(([from, to]) => from === start && to === end)
		);
	}

	function tapWord(start: number, end: number) {
		notice = null;
		picking = { start, end };
	}

	/** An amount nobody holds, tapped: which ingredient is it? */
	function tapAmount(token: StepToken) {
		notice = null;
		picking = { amount: token };
	}

	/** Where cook mode would draw a link's amount: beside its words, or its one place. */
	function placed(link: EditorLink, amount: string): [number, number][] {
		return placeAmounts(text, link.phrase ? occurrences(text, link.phrase) : [], amount);
	}

	/**
	 * An amount given to a row by hand (→ DECISIONS #355): taken from whichever
	 * link held it, put on the row's link in this step (its worded one first),
	 * or on a new link without words. Its share is the amount when the unit is
	 * the row's; another unit only scales the text. An amount the step says
	 * twice, away from the row's words, would be a guess, and is refused.
	 */
	function giveAmount(token: StepToken, row: LinkTarget) {
		const fit = amountFits(token.text, row);
		const worded = links.findIndex((link) => link.ingredient === row.key && link.phrase);
		const bare = links.findIndex((link) => link.ingredient === row.key && !link.phrase);
		const at = worded >= 0 ? worded : bare;
		const target: EditorLink =
			at >= 0
				? links[at]
				: { ingredient: row.key, phrase: null, amountPhrase: null, quantity: null };
		if (!placed(target, token.text).some(([start]) => start === token.start)) {
			notice = t.twice(token.text);
			return;
		}
		links = links.map((link) =>
			link.amountPhrase && placed(link, link.amountPhrase).some(([start]) => start === token.start)
				? // Its share went with it: the words stay linked, the amount is the other's now.
					{ ...link, amountPhrase: null, quantity: null }
				: link
		);
		const made = {
			...target,
			amountPhrase: token.text,
			quantity: fit.fits ? fit.share : target.quantity
		};
		if (at >= 0) links[at] = made;
		else links.push(made);
	}

	/** A linked amount tapped, or its switch: it stops following, or follows again. */
	function toggleAmount(at: number) {
		const link = links[at];
		if (link.amountPhrase) {
			links[at] = { ...link, amountPhrase: null };
			return;
		}
		const amount = besideOf(link);
		if (amount) {
			const row = byKey.get(link.ingredient);
			const fit = row ? amountFits(amount.text, row) : { fits: false, share: null };
			links[at] = {
				...link,
				amountPhrase: amount.text,
				quantity: fit.fits ? fit.share : link.quantity
			};
		}
	}

	/** The amount beside a link's words that cook mode would rewrite and that fits its row. */
	function besideOf(link: EditorLink): StepToken | null {
		if (!link.phrase) return null;
		for (const [start, end] of occurrences(text, link.phrase)) {
			const amount = amountBeside(text, toks, start, end);
			if (!amount || !amountFollows(text, link.phrase, amount)) continue;
			// Offered as a switch only where it could follow on its own: its unit is
			// the row's. Any other amount beside the word is linked by tapping it.
			const row = byKey.get(link.ingredient);
			const others = links.filter((other) => other !== link);
			if (
				row &&
				amountFits(amount.text, row).fits &&
				ownsAmount(text, toks, amount, start, end, others)
			)
				return amount;
		}
		return null;
	}

	function pick(row: LinkTarget) {
		if (picking === 'unnamed') {
			links.push({ ingredient: row.key, phrase: null, amountPhrase: null, quantity: null });
		} else if (picking && 'amount' in picking) {
			giveAmount(picking.amount, row);
		} else if (picking) {
			const at = linkAt(picking.start, picking.end);
			const others = links.filter((_, one) => one !== at);
			const made = linkWord(text, toks, picking.start, picking.end, row, others);
			if (at >= 0) links[at] = made;
			else links.push(made);
		}
		picking = null;
	}

	function remove(at: number) {
		const [gone] = links.splice(at, 1);
		// Turned down, so it is not offered again as a suggestion.
		if (gone?.phrase) dismissed.push(gone.phrase);
	}

	function done() {
		onsave(
			links.map((link) => ({ ...link })),
			[...new Set(dismissed)]
		);
		open = false;
	}

	const named = $derived(links.map((link, at) => ({ link, at })).filter((one) => one.link.phrase));
	const unnamed = $derived(
		links.map((link, at) => ({ link, at })).filter((one) => !one.link.phrase)
	);
	const pickedWord = $derived(
		picking && picking !== 'unnamed' && !('amount' in picking)
			? text.slice(picking.start, picking.end)
			: null
	);
	const pickedAmount = $derived(
		picking && picking !== 'unnamed' && 'amount' in picking ? picking.amount : null
	);
	/** The selected word or amount in the text, by where it starts. */
	const selected = $derived(
		!picking || picking === 'unnamed'
			? null
			: 'amount' in picking
				? picking.amount.start
				: picking.start
	);
</script>

<BottomSheet bind:open {onclose} eyebrow={t.eyebrow(index)} title={t.title}>
	{#if servings}
		<div class="portions">
			<span>{t.showFor}</span>
			<span class="pair" role="group" aria-label={t.showFor}>
				{#each [1, 2] as one (one)}
					<button type="button" aria-pressed={factor === one} onclick={() => (factor = one)}>
						{servings * one}
					</button>
				{/each}
			</span>
			<span>{t.people}</span>
		</div>
	{/if}

	<p class="words">
		{#each runs as run, at (at)}
			{#if run.kind === 'plain'}{run.text}{:else if run.kind === 'word'}<button
					type="button"
					class="w"
					class:sel={selected === run.token.start}
					aria-pressed={selected === run.token.start}
					onclick={() => tapWord(run.token.start, run.token.end)}>{run.token.text}</button
				>{:else if run.kind === 'amount'}<button
					type="button"
					class="w num"
					class:sel={selected === run.token.start}
					aria-pressed={selected === run.token.start}
					onclick={() => tapAmount(run.token)}>{run.token.text}</button
				>{:else if run.kind === 'linked'}<button
					type="button"
					class="w linked"
					class:sel={selected === run.start}
					aria-pressed={selected === run.start}
					aria-label="{text.slice(run.start, run.end)}, {linkedTo(run.link)}"
					onclick={() => tapWord(run.start, run.end)}>{text.slice(run.start, run.end)}</button
				>{:else}<button
					type="button"
					class="w amt"
					aria-label="{shown(run.token.text)}, {linkedTo(run.link)}"
					onclick={() => toggleAmount(run.link)}>{shown(run.token.text)}</button
				>{/if}
		{/each}
	</p>

	{#if notice}<p class="notice">{notice}</p>{/if}

	{#if picking}
		<div class="picker">
			<p class="micro-label label" id="{uid}-pick">
				{pickedWord
					? t.linkTo(pickedWord)
					: pickedAmount
						? t.amountTo(pickedAmount.text)
						: t.pickIngredient}
			</p>
			<div class="pick" role="group" aria-labelledby="{uid}-pick">
				{#each pickedAmount ? amountChoices(pickedAmount) : choices(pickedWord, picking !== 'unnamed' && picking && !('amount' in picking) ? (links[linkAt(picking.start, picking.end)]?.ingredient ?? null) : null) as row, at (row.key)}
					<button
						type="button"
						class:best={at === 0 && (pickedWord !== null || pickedAmount !== null)}
						onclick={() => pick(row)}
					>
						<span class="name">{row.name}</span>
						<span class="qty">{m.units.amount(row.quantity, row.unit)}</span>
					</button>
				{/each}
			</div>
			<button type="button" class="back" onclick={() => (picking = null)}>{t.back}</button>
		</div>
	{:else}
		<p class="micro-label label">{t.linked}</p>
		<div class="clips links">
			{#if !named.length}
				<p class="empty">{t.nothing}</p>
			{/if}
			{#each named as { link, at } (at)}
				{@const row = byKey.get(link.ingredient)}
				{@const amount = link.amountPhrase ?? besideOf(link)?.text ?? null}
				{@const there = link.phrase ? occurrences(text, link.phrase).length > 0 : false}
				<div class="lrow">
					<div class="main">
						<div>
							<span class="phrase"
								>{t.linkedWords(`${amount ? `${amount} ` : ''}${link.phrase ?? ''}`)}</span
							>
							→ <b>{row?.name ?? ''}</b>
						</div>
						{#if !there}
							<p class="gone">{t.gone}</p>
						{:else if amount}
							<button
								type="button"
								class="sc"
								class:off={!link.amountPhrase}
								aria-pressed={link.amountPhrase !== null}
								onclick={() => toggleAmount(at)}
							>
								{#if link.amountPhrase}
									{t.follows(
										link.quantity !== null && row
											? t.of(amountOf(link.quantity, row.unit), amountOf(row.quantity, row.unit))
											: shown(link.amountPhrase)
									)}
								{:else}
									{t.stays(amount)}
								{/if}
							</button>
						{/if}
					</div>
					<button
						type="button"
						class="rm"
						aria-label={t.remove(link.phrase ?? '')}
						onclick={() => remove(at)}
					>
						<X size={18} strokeWidth={2.2} aria-hidden="true" />
					</button>
				</div>
			{/each}
		</div>

		<p class="micro-label label">{t.unnamed}</p>
		{#if unnamed.length}
			<div class="clips links">
				{#each unnamed as { link, at } (at)}
					{@const row = byKey.get(link.ingredient)}
					<div class="lrow">
						<div class="main">
							<b>{row?.name ?? ''}</b>
							{#if link.amountPhrase}
								<!-- An amount given by hand: the words it stands for, and that it follows. -->
								<span class="phrase">
									· {t.follows(
										link.quantity !== null && row
											? t.of(amountOf(link.quantity, row.unit), amountOf(row.quantity, row.unit))
											: shown(link.amountPhrase)
									)}</span
								>
							{:else if link.quantity !== null && row}
								<span class="phrase">
									· {t.of(
										amountOf(link.quantity, row.unit),
										amountOf(row.quantity, row.unit)
									)}</span
								>
							{/if}
						</div>
						<button
							type="button"
							class="rm"
							aria-label={t.remove(row?.name ?? '')}
							onclick={() => remove(at)}
						>
							<X size={18} strokeWidth={2.2} aria-hidden="true" />
						</button>
					</div>
				{/each}
			</div>
		{/if}
		{#if targets.length}
			<button type="button" class="add" onclick={() => (picking = 'unnamed')}>
				+ {t.addIngredient}
			</button>
		{/if}

		<p class="help">{t.help}</p>
	{/if}

	<div class="foot">
		<Button type="button" onclick={done}>{t.done}</Button>
	</div>
</BottomSheet>

<style>
	.portions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px;
		margin: 2px 0 8px;
		font-size: var(--fs-15);
		color: var(--text-4);
	}

	.pair {
		display: flex;
		padding: 3px;
		border-radius: 12px;
		background: var(--sunken-2);
	}

	.pair button {
		min-width: 48px;
		min-height: 40px;
		padding: 0 12px;
		border-radius: 9px;
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--text-2);
	}

	.pair button[aria-pressed='true'] {
		background: var(--card);
		color: var(--ink);
		box-shadow: var(--shadow-card);
	}

	/* The step as cook mode will show it, at reading size, every word a target. */
	.words {
		margin: 6px 0 4px;
		font-size: var(--fs-20);
		line-height: 2.1;
		color: var(--ink);
	}

	/* Each word its own target, its line kept tight so the underline sits
	   under the word rather than at the bottom of the line's tall box. */
	.w {
		padding: 3px 1px;
		border-radius: 8px;
		font: inherit;
		line-height: 1.3;
		color: inherit;
	}

	.linked {
		border-radius: 0;
		box-shadow: inset 0 -2.5px 0 var(--gold);
	}

	.amt {
		border-radius: 0;
		box-shadow: inset 0 -2.5px 0 var(--gold);
		font-weight: 700;
		color: var(--gold-deep);
	}

	.num {
		color: var(--text-2);
	}

	.sel {
		background: var(--sage);
		box-shadow: none;
		color: var(--on-sage);
	}

	.notice {
		margin: 4px 0 8px;
		padding: 10px 12px;
		border-radius: var(--r-input);
		background: var(--sunken);
		font-size: var(--fs-15);
		color: var(--text-2);
	}

	.label {
		margin: 16px 2px 8px;
	}

	.pick {
		display: grid;
		gap: 8px;
	}

	.pick button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 48px;
		padding: 6px 14px;
		border-radius: 14px;
		background: var(--sunken);
		font-size: var(--fs-17);
		font-weight: 500;
		text-align: left;
		color: var(--ink);
	}

	.pick .best {
		background: var(--sage-tint);
		font-weight: 600;
		color: var(--sage-deep);
	}

	.name {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.qty {
		flex: none;
		font-size: var(--fs-15);
		color: var(--text-4);
	}

	.back,
	.add {
		display: block;
		min-height: 44px;
		margin-top: 8px;
		padding: 0 4px;
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--sage-deep);
	}

	.links {
		display: grid;
		overflow: hidden;
		border: 1px solid var(--divider-sheet);
		border-radius: 14px;
	}

	.lrow {
		display: grid;
		grid-template-columns: 1fr 44px;
		align-items: center;
		padding: 6px 2px 6px 12px;
		border-top: 1px solid var(--divider-sheet);
		font-size: var(--fs-16);
	}

	.lrow:first-child {
		border-top: 0;
	}

	.main {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.phrase {
		color: var(--text-4);
	}

	b {
		font-weight: 600;
	}

	.gone {
		margin: 4px 0 0;
		font-size: var(--fs-14);
		color: var(--danger-deep);
	}

	/* The amount's switch: gold while it follows, struck out while it stays. */
	.sc {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		margin-top: 6px;
		padding: 4px 12px;
		border-radius: var(--r-chip);
		background: var(--gold-tint);
		font-size: var(--fs-14);
		font-weight: 600;
		text-align: left;
		color: var(--gold-deep);
	}

	.sc.off {
		background: var(--sunken);
		color: var(--text-4);
		text-decoration: line-through;
	}

	.rm {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		color: var(--text-4);
	}

	.empty {
		margin: 0;
		padding: 12px;
		font-size: var(--fs-15);
		color: var(--text-4);
	}

	.help {
		margin: 14px 2px 0;
		font-size: var(--fs-15);
		line-height: 1.4;
		color: var(--text-4);
	}

	.foot {
		margin-top: 18px;
	}
</style>
