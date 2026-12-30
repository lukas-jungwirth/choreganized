<!--
	The two arrows that move a row one place: the way to sort without dragging,
	in Manage lists [7g] and the tab order. With `onmove` they are plain buttons;
	without, they submit the form around them as `direction=up|down`, which works
	without JavaScript (→ DECISIONS #44).
-->
<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import { tick } from 'svelte';

	type Props = {
		/** Can't move up. */
		first: boolean;
		last: boolean;
		upLabel: string;
		downLabel: string;
		onmove?: (delta: -1 | 1) => void;
	};

	let { first, last, upLabel, downLabel, onmove }: Props = $props();

	const type = $derived(onmove ? 'button' : 'submit');

	let up: HTMLButtonElement;
	let down: HTMLButtonElement;
	/** The arrow pressed last, until something else is focused. */
	let pressed: HTMLButtonElement | null = null;

	function press(delta: -1 | 1, button: HTMLButtonElement) {
		pressed = button;
		onmove?.(delta);
		void tick().then(keepOn);
	}

	/**
	 * The next press finds an arrow at once: the row's move can take the focus off
	 * this one, and at the end of the list it is off, and the other takes over
	 * (→ DECISIONS #430).
	 */
	function keepOn() {
		if (!pressed) return;
		const active = document.activeElement;
		if (active !== pressed && active !== document.body) pressed = null;
		else if (!pressed.disabled) pressed.focus();
		else (pressed === up ? down : up).focus();
	}

	// Where the form around it does the moving, the answer switches them.
	$effect(() => {
		if (first || last) keepOn();
	});
</script>

<span class="arrows">
	<button
		bind:this={up}
		{type}
		name="direction"
		value="up"
		disabled={first}
		aria-label={upLabel}
		onclick={(event) => press(-1, event.currentTarget)}
	>
		<ChevronUp size={19} strokeWidth={2.2} aria-hidden="true" />
	</button>
	<button
		bind:this={down}
		{type}
		name="direction"
		value="down"
		disabled={last}
		aria-label={downLabel}
		onclick={(event) => press(1, event.currentTarget)}
	>
		<ChevronDown size={19} strokeWidth={2.2} aria-hidden="true" />
	</button>
</span>

<style>
	.arrows {
		display: flex;
		flex: none;
		align-items: center;
	}

	button {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 44px;
		height: 44px;
		border-radius: 10px;
		color: var(--text-4);
	}

	button:disabled {
		opacity: 0.3;
		cursor: default;
	}

	button:active:not(:disabled) {
		background: var(--divider);
	}
</style>
