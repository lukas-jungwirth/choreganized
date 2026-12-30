<!--
	A row's place in its list, with the arrows that change it: the way to sort by
	single taps, in the sheet of a row whose list has only a grip (a list's item, an
	ingredient, → DECISIONS #392). Each tap moves it at once; the place is read out.
-->
<script lang="ts">
	import { announceChange } from '$lib/announce.svelte';
	import { messages } from '$lib/i18n';
	import MoveArrows from './MoveArrows.svelte';

	type Props = {
		/** What is moved, for the arrows' names. */
		name: string;
		/** Its place, from 0. */
		at: number;
		count: number;
		onmove: (delta: -1 | 1) => void;
	};

	let { name, at, count, onmove }: Props = $props();

	const m = messages();

	announceChange(() => m.ui.sort.of(at + 1, count));
</script>

<div class="row">
	<span class="label">{m.ui.sort.place}</span>
	<span class="place">{m.ui.sort.of(at + 1, count)}</span>
	<MoveArrows
		first={at === 0}
		last={at === count - 1}
		upLabel={m.ui.sort.up(name)}
		downLabel={m.ui.sort.down(name)}
		{onmove}
	/>
</div>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 52px;
		padding: 4px 4px 4px 16px;
		border-radius: var(--r-block);
		background: var(--field);
		font-size: var(--fs-17);
	}

	.label {
		flex: 1;
		min-width: 0;
		font-weight: 500;
		overflow-wrap: anywhere;
	}

	.place {
		flex: none;
		font-size: var(--fs-15);
		font-variant-numeric: tabular-nums;
		color: var(--text-4);
	}
</style>
