<!--
	Cook mode's Ingredients tab (→ DECISIONS #346): every ingredient of the
	recipe, with this step's on top as one amber block, so "how much of that?"
	and "what else is there?" are one tap from the step and never a sheet.

	It replaced the ingredients peek sheet. What it kept from it: the step's
	share in amber with the row's total behind it ("20 g of 40 g"), the parts'
	names when the recipe has two or more (→ plan 47), each note under its name,
	and the way back to Get ready at the bottom. What changed: the step's rows
	are no longer scattered through the list as separately tinted rows — they
	lead, together, and the rest follow in recipe order, quieter.

	Amounts are tonight's: `ingredients` and `used` arrive scaled.
-->
<script lang="ts">
	import { messages } from '$lib/i18n';
	import type { RecipeIngredientRow } from '$lib/server/services/recipes';
	import { showsParts } from '$lib/utils/cook';
	import { groupByPart } from '$lib/utils/recipes';

	type Props = {
		/** The whole list, scaled for the count. */
		ingredients: RecipeIngredientRow[];
		/**
		 * The ones this step uses, each carrying the *step's* amount — the whole
		 * row's unless the step takes a share (→ SPEC §4.4). May repeat a row.
		 */
		used: RecipeIngredientRow[];
		/** Back to Get ready (→ plan 47); absent where there is none. */
		onready?: () => void;
	};

	let { ingredients, used, onready }: Props = $props();

	const m = messages();

	const step = $derived(new Map(used.map((row) => [row.id, row])));
	/** In the recipe's order, not the step's, so the block reads like the list. */
	const here = $derived(ingredients.filter((row) => step.has(row.id)));
	const rest = $derived(groupByPart(ingredients.filter((row) => !step.has(row.id))));
	const named = $derived(showsParts(ingredients));

	/** "20 g", and "of 40 g" when the step takes only part of the row. */
	function amounts(row: RecipeIngredientRow) {
		const mine = step.get(row.id);
		const amount = m.units.amount((mine ?? row).quantity, row.unit);
		const total =
			mine && mine.quantity !== row.quantity ? m.units.amount(row.quantity, row.unit) : '';
		return { amount, total };
	}
</script>

{#snippet line(row: RecipeIngredientRow)}
	{@const { amount, total } = amounts(row)}
	<li>
		<span class="name"
			>{row.name}{#if row.note}<span class="note">{row.note}</span>{/if}</span
		>
		{#if amount}
			<span class="amount"
				>{amount}{#if total}<span class="of">{m.cooking.cook.peekShare(total)}</span>{/if}</span
			>
		{/if}
	</li>
{/snippet}

<div class="all">
	{#if here.length > 0}
		<h2 class="label">{m.cooking.cook.forThisStep}</h2>
		<ul class="list here" aria-label={m.cooking.cook.forThisStep}>
			{#each here as row (row.id)}{@render line(row)}{/each}
		</ul>
	{/if}

	{#if rest.length > 0}
		{#if here.length > 0}<h2 class="label quiet">{m.cooking.cook.otherIngredients}</h2>{/if}
		{#each rest as part, at (at)}
			{#if named && part.section}<h3 class="part">{part.section}</h3>{/if}
			<ul class="list rest">
				{#each part.rows as row (row.id)}{@render line(row)}{/each}
			</ul>
		{/each}
	{/if}

	{#if onready}
		<button type="button" class="ready" onclick={onready}>{m.cooking.cook.peekToReady}</button>
	{/if}
</div>

<style>
	/* Headings for the outline, labels to the eye: the body face, not the
	   display one every h2 gets. */
	.label,
	.part {
		font-family: var(--font-body);
	}

	.label {
		margin: 0 0 8px;
		font-size: var(--fs-13);
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--cook-amber);
	}

	.quiet {
		margin-top: 22px;
		color: var(--cook-muted);
	}

	/* A part of the dish over its rows, quieter still. */
	.part {
		margin: 16px 0 2px;
		font-size: var(--fs-13);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--cook-faint);
	}

	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* This step's rows: one block, with room inside it — the peek sheet tinted
	   each row on its own and lost the padding (→ DECISIONS #346). */
	.here {
		padding: 2px 16px;
		border: 1px solid var(--cook-amber-line);
		border-radius: var(--r-input);
		background: var(--cook-amber-tint);
	}

	li {
		display: flex;
		align-items: baseline;
		gap: 12px;
		padding: 11px 0;
		font-size: var(--fs-18);
		line-height: 1.3;
	}

	li + li {
		border-top: 1px solid var(--cook-divider);
	}

	.name {
		flex: 1;
		min-width: 0;
		color: var(--cook-text);
		overflow-wrap: anywhere;
	}

	.rest .name {
		color: var(--cook-text-2);
	}

	.name::first-letter {
		text-transform: uppercase;
	}

	.note {
		display: block;
		margin-top: 2px;
		font-size: var(--fs-15);
		line-height: 1.35;
		color: var(--cook-muted);
	}

	.amount {
		flex: none;
		max-width: 45%;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		text-align: right;
		color: var(--cook-text-2);
		overflow-wrap: anywhere;
	}

	.here .amount {
		color: var(--cook-amber);
	}

	/* The row's total, behind the step's share: quiet, under it. */
	.of {
		display: block;
		font-size: var(--fs-14);
		font-weight: 400;
		color: var(--cook-muted);
	}

	.ready {
		display: block;
		width: 100%;
		margin-top: 22px;
		padding: 13px 18px;
		border: 1px solid var(--cook-amber-line);
		border-radius: var(--r-input);
		font-size: var(--fs-17);
		font-weight: 600;
		text-align: center;
		color: var(--cook-text);
	}
</style>
