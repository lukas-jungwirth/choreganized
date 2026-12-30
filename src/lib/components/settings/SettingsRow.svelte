<!--
	The settings row [6a]: 52px tall, icon and label left, value and chevron right.
	With an `href` it is a link, with an `onclick` a button, and with neither a plain
	fact: what only the owner can change is no control for anyone else, and doesn't
	pretend to be one. A row that does something instead of leading somewhere is
	`SettingsAction`.
-->
<script lang="ts">
	import { preloadData } from '$lib/preload';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { Component } from 'svelte';

	type Props = {
		icon?: Component<{ size?: number; strokeWidth?: number }>;
		label: string;
		value?: string | number;
		/** A colour in place of the value. */
		swatch?: string;
		/** The value may outrun the row (a provider and a model id): it gives way, not the label. */
		long?: boolean;
		href?: string;
		onclick?: () => void;
		/** False for a row that answers where it stands (→ `VersionRow`). */
		chevron?: boolean;
	};

	let {
		icon: Icon,
		label,
		value,
		swatch,
		long = false,
		href,
		onclick,
		chevron = Boolean(href || onclick)
	}: Props = $props();
</script>

{#snippet arrow()}
	{#if chevron}<ChevronRight size={15} strokeWidth={2} class="chevron" />{/if}
{/snippet}

{#snippet content()}
	{#if Icon}
		<span class="tile" aria-hidden="true"><Icon size={18} strokeWidth={1.9} /></span>
	{/if}
	<span class="label" class:whole={long}>{label}</span>
	{#if long}
		<span class="long">{value}</span>
		{@render arrow()}
	{:else if swatch || value !== undefined}
		<span class="end">
			{#if swatch}
				<span class="swatch" style:background={swatch} aria-hidden="true"></span>
			{:else}
				<span class="value">{value}</span>
			{/if}
			{@render arrow()}
		</span>
	{:else}
		{@render arrow()}
	{/if}
{/snippet}

{#if href}
	<a class="row" {href} data-sveltekit-preload-data={preloadData(href)}>{@render content()}</a>
{:else if onclick}
	<button type="button" class="row" {onclick}>{@render content()}</button>
{:else}
	<div class="row">{@render content()}</div>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 13px;
		width: 100%;
		min-height: 52px;
		padding: 12px 16px;
		font-size: var(--fs-17);
		text-align: left;
		color: var(--ink);
	}

	.tile {
		display: flex;
		flex: none;
		color: var(--sage);
	}

	.label {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.value,
	.long {
		flex: none;
		font-size: var(--fs-16);
		color: var(--text-4);
	}

	/* At a large text size "Appearance" and "System" don't fit one line: the
	   value and its chevron drop under the label together, kept to the right,
	   instead of the label breaking mid-word. The label is sized by its text
	   for that to happen. (A `long` value ellipsizes instead, below.) */
	.row:has(.end) {
		flex-wrap: wrap;
		row-gap: 2px;
	}

	.row:has(.end) .label {
		flex-basis: auto;
	}

	.end {
		display: flex;
		flex: none;
		align-items: center;
		gap: 13px;
		margin-left: auto;
	}

	/* A provider and a model id can outrun a 390px row ("OpenRouter ·
	   meta-llama/llama-4-scout:free"): the value gives way, the label doesn't.
	   The label has to be sized by its text for that: with `flex: 1` its basis
	   is 0, it gets only what the value leaves, and "KI-Funktionen" broke into
	   "KI-" / "Funktione" / "n" (#56). */
	.label.whole {
		flex: 1 0 auto;
	}

	.long {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row :global(.chevron) {
		flex: none;
		margin-left: -6px;
		color: var(--border-dashed);
	}

	.swatch {
		flex: none;
		width: 20px;
		height: 20px;
		border-radius: 50%;
	}
</style>
