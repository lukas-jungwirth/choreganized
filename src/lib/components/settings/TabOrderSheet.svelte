<!--
	Settings → Tab order (→ SPEC §14): the reader's own bar, dragged into the
	order they want. Nobody else's moves. Home is drawn on top without a grip,
	because it is always first; a tab the household turned off isn't here, and
	keeps its place for when it comes back (→ `$lib/utils/tabs` `reorderTabs`).

	Saved on every drop, like a switch: there is no Save button to forget.
	The grip is `svelte-dnd-action`'s, the same one a recipe's ingredients and a
	list's items have, so the arrow keys move a row as well.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import HomeIcon from '$lib/components/icons/HomeIcon.svelte';
	import { TAB_ICONS } from '$lib/components/shell/tab-icons';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import { connection } from '$lib/connection.svelte';
	import { messages } from '$lib/i18n';
	import type { TabKey } from '$lib/utils/tabs';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import { tick, untrack } from 'svelte';
	import { dragHandle, dragHandleZone, type DndEvent } from 'svelte-dnd-action';

	type Props = {
		/** The tabs on this member's bar after Home, in their order. */
		tabs: TabKey[];
		onclose: () => void;
	};

	let { tabs, onclose }: Props = $props();

	const m = messages();
	const t = m.settings.tabOrder;

	type Row = { id: TabKey };
	const rowsOf = (keys: TabKey[]): Row[] => keys.map((id) => ({ id }));

	let open = $state(true);
	let rows = $state.raw<Row[]>(untrack(() => rowsOf(tabs)));
	/** From the first move until the server has answered the drop. */
	let moving = $state(false);
	let error = $state<string | undefined>();
	let form: HTMLFormElement | undefined = $state();

	$effect(() => {
		if (!open) onclose();
	});

	$effect(() => {
		const server = rowsOf(tabs);
		if (untrack(() => moving)) return;
		rows = server;
	});

	function consider(event: CustomEvent<DndEvent<Row>>) {
		moving = true;
		rows = event.detail.items;
	}

	async function finalize(event: CustomEvent<DndEvent<Row>>) {
		rows = event.detail.items;
		error = undefined;
		// Dropped where it was picked up: nothing to save.
		if (rows.every((row, at) => row.id === tabs[at])) {
			moving = false;
			return;
		}
		if (connection.refuses()) {
			moving = false;
			rows = rowsOf(tabs);
			return;
		}
		moving = true;
		await tick();
		form?.requestSubmit();
	}
</script>

<BottomSheet bind:open eyebrow={m.settings.account} title={t.title} subtitle={t.subtitle}>
	<div class="list">
		<div class="row fixed">
			<span class="grip" aria-hidden="true"></span>
			<span class="tile" aria-hidden="true"><HomeIcon size={20} strokeWidth={1.8} /></span>
			<span class="label">{m.nav.home}</span>
			<span class="hint">{t.alwaysFirst}</span>
		</div>
		<ul
			aria-label={t.title}
			use:dragHandleZone={{
				items: rows,
				type: 'tabs',
				flipDurationMs: 0,
				dropTargetStyle: {},
				zoneItemTabIndex: -1
			}}
			onconsider={consider}
			onfinalize={finalize}
		>
			{#each rows as row (row.id)}
				{@const Icon = TAB_ICONS[row.id]}
				<li class="row">
					<button type="button" class="grip" use:dragHandle aria-label={t.move(m.nav[row.id])}>
						<GripVertical size={18} strokeWidth={2} aria-hidden="true" />
					</button>
					<span class="tile" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
					<span class="label">{m.nav[row.id]}</span>
				</li>
			{/each}
		</ul>
	</div>
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	<form
		method="POST"
		action="?/tabOrder"
		bind:this={form}
		hidden
		use:enhance={() => {
			moving = true;
			return async ({ result, update }) => {
				await update({ reset: false });
				moving = false;
				if (result.type === 'success') return;
				if (result.type === 'failure') {
					error = typeof result.data?.error === 'string' ? result.data.error : undefined;
				}
				rows = rowsOf(tabs);
			};
		}}
	>
		{#each rows as row (row.id)}<input type="hidden" name="tab" value={row.id} />{/each}
	</form>
</BottomSheet>

<style>
	.list {
		overflow: hidden;
		border-radius: var(--r-block);
		background: var(--field);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 13px;
		min-height: 56px;
		padding-right: 16px;
		background: var(--field);
		color: var(--ink);
	}

	li {
		border-top: 1px solid var(--divider-sheet);
	}

	.fixed {
		color: var(--text-4);
	}

	.grip {
		display: grid;
		place-items: center;
		flex: none;
		width: 44px;
		min-height: 56px;
		margin-right: -13px;
		color: var(--text-5);
		touch-action: none;
	}

	.tile {
		display: flex;
		flex: none;
		color: var(--sage);
	}

	.label {
		flex: 1;
		min-width: 0;
		font-size: var(--fs-17);
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	.hint {
		flex: none;
		font-size: var(--fs-15);
	}

	.error {
		margin: 12px 4px 0;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--danger-deep);
	}
</style>
