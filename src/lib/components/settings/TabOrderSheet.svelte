<!--
	Settings → Tab order (→ SPEC §14): the reader's own bar, dragged into the
	order they want. Nobody else's moves. Home is drawn on top without a grip,
	because it is always first; a tab the household turned off isn't here, and
	keeps its place for when it comes back (→ `$lib/utils/tabs` `reorderTabs`).

	Two ways to move a tab: drag its row, which is one big grip (→ `ui/DragGrip`)
	because there is nothing on it to tap, or tap its arrows. Saved on every
	move, like a switch: there is no Save button to forget.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { announce } from '$lib/announce.svelte';
	import HomeIcon from '$lib/components/icons/HomeIcon.svelte';
	import { TAB_ICONS } from '$lib/components/shell/tab-icons';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import DragGrip from '$lib/components/ui/DragGrip.svelte';
	import MoveArrows from '$lib/components/ui/MoveArrows.svelte';
	import { connection } from '$lib/connection.svelte';
	import { failureMessage } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import type { TabKey } from '$lib/utils/tabs';
	import { tick, untrack } from 'svelte';
	import { dragHandleZone, SOURCES, TRIGGERS, type DndEvent } from 'svelte-dnd-action';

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
	let dragging = $state(false);
	/** A row picked up with the keyboard, until it is put down. */
	let held = false;
	/** An order is on its way; a move made meanwhile goes once it has answered. */
	let saving = $state(false);
	let again = false;
	let error = $state<string | undefined>();
	let form: HTMLFormElement | undefined = $state();

	$effect(() => {
		// Closed with moves still on their way: gone from the screen, not yet done.
		if (!open && !saving) onclose();
	});

	$effect(() => {
		const server = rowsOf(tabs);
		// Never over a drag in hand or a move the server doesn't have yet.
		if (dragging || saving) return;
		rows = server;
	});

	function consider(event: CustomEvent<DndEvent<Row>>) {
		rows = event.detail.items;
		// Putting a row down from the keyboard says so here, and never finalizes.
		dragging = event.detail.info.trigger !== TRIGGERS.DRAG_STOPPED;
		held = dragging && event.detail.info.source === SOURCES.KEYBOARD;
		if (!dragging) void save();
	}

	function finalize(event: CustomEvent<DndEvent<Row>>) {
		rows = event.detail.items;
		dragging = false;
		void save();
	}

	/** Escape puts a held row down; only the next one closes the sheet. */
	function keydown(event: KeyboardEvent) {
		if (held && event.key === 'Escape') event.preventDefault();
	}

	/** One place up or down. The focus stays on the arrow, so it can be tapped again. */
	async function step(tab: TabKey, delta: -1 | 1, button: HTMLButtonElement) {
		const at = rows.findIndex((row) => row.id === tab);
		const to = at + delta;
		if (to < 0 || to >= rows.length) return;
		const next = [...rows];
		[next[at], next[to]] = [next[to], next[at]];
		rows = next;
		void save();
		await tick();
		// At the end of the list this arrow is off, and the other one takes over.
		const pair = button.parentElement?.querySelectorAll('button') ?? [];
		[button, ...pair].find((arrow) => !arrow.disabled)?.focus();
	}

	async function save() {
		error = undefined;
		if (saving) {
			again = true;
			return;
		}
		// Dropped where it was picked up: nothing to save.
		if (rows.every((row, at) => row.id === tabs[at])) return;
		if (connection.refuses()) {
			rows = rowsOf(tabs);
			return;
		}
		saving = true;
		await tick();
		form?.requestSubmit();
	}
</script>

<BottomSheet bind:open eyebrow={m.settings.account} title={t.title} subtitle={t.subtitle}>
	<div class="list">
		<div class="row fixed">
			<span class="tile" aria-hidden="true"><HomeIcon size={20} strokeWidth={1.8} /></span>
			<span class="label">{m.nav.home}</span>
			<span class="hint">{t.alwaysFirst}</span>
		</div>
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape, for the grips inside) -->
		<ul
			onkeydown={keydown}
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
			{#each rows as row, at (row.id)}
				{@const Icon = TAB_ICONS[row.id]}
				<li class="row" aria-label={m.nav[row.id]}>
					<DragGrip label={t.move(m.nav[row.id])}>
						<span class="tile" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
						<span class="label">{m.nav[row.id]}</span>
					</DragGrip>
					<MoveArrows
						first={at === 0}
						last={at === rows.length - 1}
						upLabel={t.moveUp(m.nav[row.id])}
						downLabel={t.moveDown(m.nav[row.id])}
						onmove={(delta, button) => step(row.id, delta, button)}
					/>
				</li>
			{/each}
		</ul>
	</div>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
</BottomSheet>

<!-- Outside the sheet, whose content goes the moment it closes. -->
<form
	method="POST"
	action="?/tabOrder"
	bind:this={form}
	hidden
	use:enhance={() => {
		return async ({ result, update }) => {
			await update({ reset: false });
			saving = false;
			const more = again;
			again = false;
			// A drag in hand saves itself when it is dropped.
			if (dragging) return;
			if (more) return void save();
			if (result.type === 'success') return announce(m.said.saved);
			if (result.type === 'failure') {
				error = failureMessage(result);
			}
			rows = rowsOf(tabs);
		};
	}}
>
	{#each rows as row (row.id)}<input type="hidden" name="tab" value={row.id} />{/each}
</form>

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
		min-height: 56px;
		padding-right: 4px;
		background: var(--field);
		color: var(--ink);
	}

	li {
		border-top: 1px solid var(--divider-sheet);
	}

	/* No grip: its icon stands under the others', past an empty grip's width. */
	.fixed {
		padding: 0 16px 0 44px;
		color: var(--text-4);
	}

	.tile {
		display: flex;
		flex: none;
		margin-right: 13px;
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
		margin-left: 13px;
		font-size: var(--fs-15);
	}

	.error {
		margin: 12px 4px 0;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--danger-deep);
	}
</style>
