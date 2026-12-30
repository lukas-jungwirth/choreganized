<!--
	Two-or-three-way switch on a sunken track — "To do · 4 / History" [4a].

	Two modes, because the design uses the shape for two different things. Give
	the options an `href` and the control becomes navigation: real links, real
	`aria-current`, works without JavaScript, and `value` just says which page
	you're on. Without one it's a local switch you `bind:value` to: a group of
	buttons, one of them pressed, and not `tab`s, which would promise arrow keys
	and a panel each (→ DECISIONS #391).

	An option may carry an icon in front of its label — "Shopping list |
	Checklist" in the New list sheet [L6] — and a count behind it, in a small
	badge: cook mode's "Step | Ingredients 5" (→ DECISIONS #346).

	`tone="dark"` is cook mode's: the same shape on the dark screen, taller, so
	a wet hand finds it (→ `BottomSheet`'s `tone`, the same idea).
-->
<script lang="ts">
	import type { Component } from 'svelte';

	type Option = {
		value: string;
		label: string;
		/** Set on every option to make the control navigate rather than switch. */
		href?: string;
		/** A lucide icon drawn before the label. */
		icon?: Component<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' }>;
		/** A number in a badge after the label; nothing for 0 or none. */
		count?: number;
	};

	type Props = {
		options: Option[];
		value: string;
		/** Names the group for screen readers, e.g. "Task view". */
		label: string;
		/** Cook mode's dark screen. */
		tone?: 'light' | 'dark';
	};

	let { options, value = $bindable(), label, tone = 'light' }: Props = $props();

	const navigational = $derived(options.some((option) => option.href));
</script>

{#snippet segments()}
	{#each options as option (option.value)}
		{@const active = option.value === value}
		{#if option.href}
			<a class="segment" class:active href={option.href} aria-current={active ? 'page' : undefined}>
				{#if option.icon}<option.icon size={17} strokeWidth={1.9} aria-hidden="true" />{/if}
				{option.label}
				{#if option.count}<span class="count">{option.count}</span>{/if}
			</a>
		{:else}
			<button
				type="button"
				class="segment"
				class:active
				aria-pressed={active}
				onclick={() => (value = option.value)}
			>
				{#if option.icon}<option.icon size={17} strokeWidth={1.9} aria-hidden="true" />{/if}
				{option.label}
				{#if option.count}<span class="count">{option.count}</span>{/if}
			</button>
		{/if}
	{/each}
{/snippet}

{#if navigational}
	<nav class="track" class:dark={tone === 'dark'} aria-label={label}>{@render segments()}</nav>
{:else}
	<div class="track" class:dark={tone === 'dark'} role="group" aria-label={label}>
		{@render segments()}
	</div>
{/if}

<style>
	.track {
		display: flex;
		gap: 2px;
		padding: 3px;
		border-radius: 13px;
		background: var(--sunken-2);
	}

	/* Up to four segments share one line, so a label can't grow as far as body
	   text: it stops at 18px (→ DESIGN-SYSTEM "Type scale"), and a word that
	   still won't fit breaks rather than spilling into its neighbour. */
	.segment {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		gap: 7px;
		min-width: 0;
		padding: 8px 4px;
		border-radius: 10px;
		font-size: min(var(--fs-15), 18px);
		overflow-wrap: anywhere;
		font-weight: 600;
		text-align: center;
		color: var(--text-4);
		transition: background 140ms ease-out;
	}

	.segment > :global(svg) {
		flex: none;
	}

	.active {
		background: var(--card);
		box-shadow: var(--shadow-card);
		color: var(--ink);
	}

	/* The step's share of the list, small and round after the label. */
	.count {
		display: inline-grid;
		place-items: center;
		flex: none;
		min-width: 1.5em;
		height: 1.5em;
		padding: 0 0.4em;
		border-radius: var(--r-chip);
		background: var(--sunken-2);
		font-size: min(var(--fs-13), 16px);
		font-variant-numeric: tabular-nums;
	}

	/* Cook mode: the cook surface for the track, the sheet's tone for the one
	   picked, and 48px to aim at (→ DECISIONS #346). */
	.dark {
		padding: 4px;
		border-radius: var(--r-input);
		background: var(--cook-surface);
	}

	.dark .segment {
		min-height: 44px;
		font-size: min(var(--fs-16), 20px);
		color: var(--cook-muted);
	}

	.dark .active {
		background: var(--cook-sheet);
		box-shadow: var(--shadow-card);
		color: var(--cook-text);
	}

	.dark .count {
		background: var(--cook-surface);
		color: var(--cook-text);
	}

	.dark .active .count {
		background: var(--cook-amber);
		color: var(--cook-bg);
	}

	@media (prefers-reduced-motion: reduce) {
		.segment {
			transition: none;
		}
	}
</style>
