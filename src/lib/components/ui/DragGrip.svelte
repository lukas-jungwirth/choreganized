<!--
	What a row is dragged by: on a list, in a recipe's ingredients, in the tab
	order. Goes inside a row of a `dragHandleZone`.

	A `<span role="button">`, never a `<button>` (→ DECISIONS #370).
	`svelte-dnd-action` refuses to start on a form control, by finger, mouse and
	keyboard alike, so a grip that was one answered only where the icon inside it
	was hit: 18px of its 44. `tests/conventions/drag-grip.test.ts` keeps every
	`use:dragHandle` in this file.

	Given children, they are part of the grip too: in a row with nothing to tap,
	the whole row drags.
-->
<script lang="ts">
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import type { Snippet } from 'svelte';
	import { dragHandle } from 'svelte-dnd-action';

	type Props = {
		/** "Move Tasks": what a screen reader hears, instead of the children. */
		label: string;
		children?: Snippet;
	};

	let { label, children }: Props = $props();
</script>

<span
	class="grip"
	class:wide={children}
	role="button"
	tabindex="0"
	data-grip
	use:dragHandle
	aria-label={label}
>
	<span class="icon"><GripVertical size={18} strokeWidth={2} aria-hidden="true" /></span>
	{@render children?.()}
</span>

<style>
	/* `touch-action: none` hands the gesture to the drag rather than to the
	   scroll it would otherwise start under a finger. The rest keeps a finger
	   that rests here from selecting text or raising the phone's own menu. */
	.grip {
		display: flex;
		align-items: center;
		align-self: stretch;
		flex: none;
		min-height: 44px;
		cursor: grab;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}

	.wide {
		flex: 1;
		min-width: 0;
	}

	.grip:active {
		cursor: grabbing;
	}

	.icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 44px;
		color: var(--icon-soft);
	}
</style>
