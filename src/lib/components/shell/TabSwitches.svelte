<!--
	The four tabs a household can do without, each with a line saying what it is
	and a switch: Settings → Features and the onboarding step (→ SPEC §14, §1.3a).
	Home isn't listed: it can't go. The last tab that is on can't either.
-->
<script lang="ts">
	import Toggle from '$lib/components/ui/Toggle.svelte';
	import { messages } from '$lib/i18n';
	import { TAB_KEYS, type TabKey } from '$lib/utils/tabs';
	import { TAB_ICONS } from './tab-icons';

	type Props = {
		on: Record<TabKey, boolean>;
		/** Set when the switches post as part of a form: one value per tab that is on. */
		name?: string;
		disabled?: boolean;
		/** On a page the rows are a card; in a sheet, which is a card itself, a field. */
		onPage?: boolean;
		onchange?: (tab: TabKey, next: boolean) => void;
	};

	let { on = $bindable(), name, disabled = false, onPage = false, onchange }: Props = $props();

	const m = messages();

	const lastOn = $derived(TAB_KEYS.filter((tab) => on[tab]).length === 1);

	const id = $props.id();
</script>

<ul class="clips list" class:on-page={onPage}>
	{#each TAB_KEYS as tab (tab)}
		{@const Icon = TAB_ICONS[tab]}
		{@const locked = lastOn && on[tab]}
		<li>
			<span class="tile" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
			<span class="copy">
				<span class="label">{m.nav[tab]}</span>
				<span class="detail" id="{id}-{tab}">{m.settings.features.details[tab]}</span>
			</span>
			<!-- A disabled checkbox posts nothing, and this one is on. -->
			{#if name && locked}<input type="hidden" {name} value={tab} />{/if}
			<Toggle
				label={m.nav[tab]}
				describedby="{id}-{tab}"
				{name}
				value={tab}
				bind:checked={on[tab]}
				disabled={disabled || locked}
				onchange={(next) => onchange?.(tab, next)}
			/>
		</li>
	{/each}
</ul>

<style>
	.list {
		margin: 0;
		padding: 0;
		overflow: hidden;
		border-radius: var(--r-block);
		background: var(--field);
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: 13px;
		min-height: 60px;
		padding: 11px 16px;
		border-top: 1px solid var(--divider-sheet);
	}

	.on-page {
		background: var(--card);
	}

	.on-page li {
		border-top-color: var(--divider);
	}

	li:first-child {
		border-top: 0;
	}

	.tile {
		display: flex;
		flex: none;
		color: var(--sage);
	}

	.copy {
		flex: 1;
		min-width: 0;
	}

	.label {
		display: block;
		font-size: var(--fs-17);
		font-weight: 500;
	}

	.detail {
		display: block;
		margin-top: 2px;
		font-size: var(--fs-14);
		line-height: 1.4;
		color: var(--text-4);
	}
</style>
