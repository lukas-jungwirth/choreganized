<!--
	Settings → Features (→ SPEC §14): which tabs the household has. Owner only,
	and for everyone at once, which is why turning one off asks first whenever
	there is something in it: how much stays behind, what is still owed, and
	that nothing is deleted. An empty tab goes without a question, and turning
	one on never asks.

	Home isn't listed: it can't go. The last tab that is on can't either.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { TAB_ICONS } from '$lib/components/shell/tab-icons';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import CenterModal from '$lib/components/ui/CenterModal.svelte';
	import Toggle from '$lib/components/ui/Toggle.svelte';
	import { messages } from '$lib/i18n';
	import { TAB_KEYS, type TabKey } from '$lib/utils/tabs';
	import { tick, untrack } from 'svelte';

	type Props = {
		/** The tabs that are on, in any order. */
		tabs: TabKey[];
		/** How many lists' items, recipes, tasks and expenses sit behind each. */
		contents: Record<TabKey, number>;
		/** "€35.00" still owed between people, or null when everyone is square. */
		unsettled: string | null;
		/** Whether any expense repeats, which stops while Expenses is off. */
		repeating: boolean;
		onclose: () => void;
	};

	let { tabs, contents, unsettled, repeating, onclose }: Props = $props();

	const m = messages();
	const t = m.settings.features;

	const onNow = (): Record<TabKey, boolean> => ({
		shopping: tabs.includes('shopping'),
		cooking: tabs.includes('cooking'),
		tasks: tabs.includes('tasks'),
		expenses: tabs.includes('expenses')
	});

	let open = $state(true);
	/** Ahead of the server for the length of one save, or while the confirm is up. */
	let on = $state(untrack(onNow));
	let saving = $state(false);
	let error = $state<string | undefined>();
	/** The tab the confirm is about. */
	let asking = $state<TabKey | null>(null);

	let form: HTMLFormElement | undefined = $state();
	let posted = $state<{ tab: TabKey; on: boolean } | null>(null);

	$effect(() => {
		if (!open) onclose();
	});

	// The server's answer wins either side of a save (→ `PrefRow`).
	$effect(() => {
		const server = onNow();
		if (untrack(() => saving || asking !== null)) return;
		on = server;
	});

	const lastOn = $derived(TAB_KEYS.filter((tab) => on[tab]).length === 1);

	function change(tab: TabKey, next: boolean) {
		error = undefined;
		if (!next && contents[tab] > 0) asking = tab;
		else void save(tab, next);
	}

	async function save(tab: TabKey, next: boolean) {
		posted = { tab, on: next };
		await tick();
		form?.requestSubmit();
	}

	function turnOff() {
		// Read before it is cleared: the confirm's own `tab` goes with it.
		const tab = asking;
		asking = null;
		if (tab) void save(tab, false);
	}

	/** Cancel puts the switch back where it was. */
	function keep() {
		asking = null;
		on = onNow();
	}
</script>

<BottomSheet bind:open eyebrow={m.settings.household} title={t.title} subtitle={t.subtitle}>
	<ul class="list">
		{#each TAB_KEYS as tab (tab)}
			{@const Icon = TAB_ICONS[tab]}
			<li>
				<span class="tile" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
				<span class="copy">
					<span class="label">{m.nav[tab]}</span>
					<span class="detail">{t.details[tab]}</span>
				</span>
				<Toggle
					label={m.nav[tab]}
					bind:checked={on[tab]}
					disabled={saving || (lastOn && on[tab])}
					onchange={(next) => change(tab, next)}
				/>
			</li>
		{/each}
	</ul>
	<p class="note">{t.note}</p>
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	<form
		method="POST"
		action="?/feature"
		bind:this={form}
		hidden
		use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				await update({ reset: false });
				saving = false;
				if (result.type === 'failure') {
					error = typeof result.data?.error === 'string' ? result.data.error : undefined;
				}
				await tick();
				on = onNow();
			};
		}}
	>
		<input type="hidden" name="tab" value={posted?.tab ?? ''} />
		{#if posted?.on}<input type="hidden" name="on" value="1" />{/if}
	</form>

	{#if asking}
		{@const tab = asking}
		{@const Icon = TAB_ICONS[tab]}
		<CenterModal
			bind:open={() => asking !== null, (up) => !up && keep()}
			label={t.confirm.title(m.nav[tab])}
			dismissible={false}
		>
			<div class="well" aria-hidden="true"><Icon size={28} strokeWidth={1.9} /></div>
			<h2>{t.confirm.title(m.nav[tab])}</h2>
			<p class="text">{t.confirm.forEveryone}</p>
			<p class="text">{t.confirm.stays[tab](contents[tab])}</p>
			{#if tab === 'expenses' && unsettled}
				<p class="text strong">{t.confirm.unsettled(unsettled)}</p>
			{/if}
			{#if tab === 'expenses' && repeating}
				<p class="text">{t.confirm.repeating}</p>
			{/if}
			<div class="buttons">
				<Button onclick={turnOff}>{t.confirm.turnOff}</Button>
			</div>
			<button type="button" class="cancel" onclick={keep}>{m.common.cancel}</button>
		</CenterModal>
	{/if}
</BottomSheet>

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

	.note,
	.error {
		margin: 12px 4px 0;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text-4);
	}

	.error {
		color: var(--danger-deep);
	}

	.well {
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		margin: 0 auto 16px;
		border-radius: 50%;
		background: var(--sage-tint);
		color: var(--sage-deep);
	}

	h2 {
		margin: 0 0 10px;
		font-size: var(--fs-24);
		text-align: center;
	}

	.text {
		margin: 0 0 8px;
		font-size: var(--fs-16);
		line-height: 1.45;
		text-align: center;
		color: var(--text-3);
	}

	.strong {
		font-weight: 600;
		color: var(--ink);
	}

	.buttons {
		margin-top: 18px;
	}

	.cancel {
		width: 100%;
		margin-top: 6px;
		padding: 13px;
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--text-4);
	}
</style>
