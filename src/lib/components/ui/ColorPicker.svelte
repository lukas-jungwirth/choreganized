<!--
	Avatar colour picker [5c]: a radio group of swatches. A colour another member
	already wears keeps its colour and carries their initial, like their avatar,
	and can't be picked (SPEC §1.5, DECISIONS #301) — the server re-checks on
	submit.
-->
<script lang="ts">
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import { messages } from '$lib/i18n';
	import { MEMBER_COLORS } from '$lib/member-colors';

	type Props = {
		value?: string;
		/** Colours already worn in the household, with the wearer's initial. */
		taken?: { color: string; initial: string }[];
	};

	let { value = $bindable(MEMBER_COLORS[0].value), taken = [] }: Props = $props();

	const m = messages();

	/**
	 * Six to a row, spread across the width beside the avatar preview: eight in
	 * one line shrink below a touch target at 390px, and four left a third of
	 * the row empty (→ DECISIONS #296, #300).
	 */
	const COLUMNS = 6;
</script>

<div class="swatches" style:--columns={COLUMNS} role="radiogroup" aria-label={m.ui.yourColour}>
	{#each MEMBER_COLORS as color (color.value)}
		{@const wearer = taken.find((member) => member.color === color.value)}
		{@const unavailable = wearer !== undefined}
		{@const colorName = m.ui.colours[color.key]}
		<label class="swatch" class:unavailable style:--swatch={color.value}>
			<input
				type="radio"
				name="color"
				value={color.value}
				bind:group={value}
				disabled={unavailable}
				aria-label={unavailable ? m.ui.colourTaken(colorName) : colorName}
			/>
			{#if wearer}
				<Avatar name={wearer.initial} color={color.value} size={38} />
			{:else}
				<span class="dot"></span>
			{/if}
		</label>
	{/each}
</div>

<style>
	.swatches {
		display: grid;
		grid-template-columns: repeat(var(--columns), 38px);
		/* The row ends where the fields above it end; on a wider phone the
		   gaps stop growing at 16px rather than spreading the dots apart. */
		justify-content: space-between;
		row-gap: 12px;
		flex: 1;
		max-width: calc(var(--columns) * 38px + (var(--columns) - 1) * 16px);
		min-width: 0;
	}

	/* Six no longer fit beside the preview: 4 and 4 (→ DECISIONS #390). */
	@media (max-width: 351px) {
		.swatches {
			--columns: 4 !important;
		}
	}

	.swatch {
		display: inline-flex;
		cursor: pointer;
		/* Keeps the 38px dot inside a 44px touch target. */
		padding: 3px;
		margin: -3px;
	}

	.dot {
		width: 38px;
		height: 38px;
		border-radius: 50%;
		background: var(--swatch);
		transition: box-shadow 120ms ease-out;
	}

	input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
		pointer-events: none;
	}

	input:checked + .dot {
		box-shadow:
			0 0 0 2px var(--bg),
			0 0 0 4px var(--swatch);
	}

	input:focus-visible + .dot {
		box-shadow:
			0 0 0 2px var(--bg),
			0 0 0 4px var(--ink);
	}

	.unavailable {
		cursor: not-allowed;
	}

	@media (prefers-reduced-motion: reduce) {
		.dot {
			transition: none;
		}
	}
</style>
