<!--
	Which list the add field adds to [L2] (plan 36): every list, empty ones
	included, "Other" last, then "New list". It floats under the field, whose
	wrapper is its parent and owns the `position: relative`.

	Mounted while it is open. The focus moves into it, onto the list the field is on
	now: Tab from the icon would otherwise land in the field first, which closes the
	menu. Escape gives the focus back to the icon; a press outside the field, or
	tabbing out of the menu, closes it without choosing. (Not `popMenu`: that one
	closes on any press outside the menu, and this one lets the field's own buttons
	be pressed.)
-->
<script lang="ts">
	import { messages } from '$lib/i18n';
	import type { ListKind } from '$lib/utils/lists';
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import { onMount } from 'svelte';
	import ListWell from './ListWell.svelte';

	type Row = {
		id: string;
		name: string;
		icon: string | null;
		kind: ListKind;
		/** What is on it: "4", "empty", or a checklist's "5/12". */
		status: string;
	};

	type Props = {
		/** The icon's `aria-controls`. */
		id: string;
		rows: Row[];
		/** The row the field is on now. */
		current: string;
		/** What opened it, to give the focus back to. */
		opener: HTMLElement | undefined;
		onpick: (id: string) => void;
		onnewlist?: () => void;
		onclose: () => void;
	};

	let { id, rows, current, opener, onpick, onnewlist, onclose }: Props = $props();

	const m = messages();

	let menu: HTMLDivElement | undefined;

	/** In the field the menu hangs under: the icon, the line, the chip, the +. */
	const inField = (target: EventTarget | null) =>
		target instanceof Node && !!menu?.parentElement?.contains(target);

	onMount(() => {
		// Two lookups: one selector list would answer with the first row.
		(
			menu?.querySelector<HTMLButtonElement>('.row.on') ??
			menu?.querySelector<HTMLButtonElement>('.row')
		)?.focus();

		function onpointer(event: PointerEvent) {
			if (!inField(event.target)) onclose();
		}
		function onkey(event: KeyboardEvent) {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			onclose();
			opener?.focus();
		}

		document.addEventListener('pointerdown', onpointer);
		document.addEventListener('keydown', onkey);
		return () => {
			document.removeEventListener('pointerdown', onpointer);
			document.removeEventListener('keydown', onkey);
		};
	});
</script>

<div
	bind:this={menu}
	class="clips menu"
	{id}
	role="group"
	aria-label={m.shopping.quickAdd.menu}
	onfocusout={(event) => {
		if (!inField(event.relatedTarget)) onclose();
	}}
>
	{#each rows as row (row.id)}
		{@const on = row.id === current}
		<button type="button" class="row" class:on aria-pressed={on} onclick={() => onpick(row.id)}>
			<ListWell icon={row.icon} kind={row.kind} />
			<span class="name">{row.name}</span>
			<small>{row.status}</small>
			{#if on}<span class="tick" aria-hidden="true"><Check size={17} strokeWidth={2.6} /></span
				>{/if}
		</button>
	{/each}
	{#if onnewlist}
		<button
			type="button"
			class="row new"
			onclick={() => {
				onclose();
				onnewlist();
			}}
		>
			<span class="plus" aria-hidden="true"><Plus size={16} strokeWidth={2.2} /></span>
			<span class="name">{m.shopping.lists.newList}</span>
		</button>
	{/if}
</div>

<style>
	.menu {
		position: absolute;
		z-index: 5;
		top: calc(100% + 6px);
		right: 0;
		left: 0;
		overflow: hidden;
		border-radius: var(--r-block);
		background: var(--card);
		box-shadow: var(--shadow-modal);
	}

	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 50px;
		padding: 7px 14px 7px 10px;
		font-size: var(--fs-17);
		font-weight: 500;
		color: var(--ink);
		text-align: left;
	}

	.row + .row {
		border-top: 1px solid var(--divider);
	}

	.row:active {
		background: var(--sage-row);
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.on .name {
		font-weight: 700;
	}

	small {
		flex: none;
		font-size: var(--fs-14);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--text-4);
	}

	.tick {
		display: flex;
		color: var(--sage);
	}

	.new {
		color: var(--text-3);
	}

	/* The size of a list's well, with nothing in it yet. */
	.plus {
		display: grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 11px;
		box-shadow: inset 0 0 0 1.5px var(--border-dashed);
		color: var(--text-4);
	}
</style>
