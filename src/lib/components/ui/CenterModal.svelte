<!--
	Centred dialog: the completion celebration [4d] and the destructive confirms
	([6d] "Leave household", delete task/recipe → ConfirmModal). Same native
	<dialog> as BottomSheet, and the same behaviour: dialog.svelte.ts.

	`dismissible` is off for confirms, where a stray tap on the scrim shouldn't
	answer the question. `bare` drops the white panel for content that is its
	own surface (the raccoon album's card, plan 35): only the width and the
	scroll stay.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ModalDialog } from './dialog.svelte';
	import LiveRegion from './LiveRegion.svelte';

	type Props = {
		/** As on BottomSheet: bind it, or mount the modal to be open. */
		open?: boolean;
		/** Heard once it is closed, whichever way. */
		onclose?: () => void;
		/** Announced as the dialog's name; the visible title lives in `children`. */
		label: string;
		dismissible?: boolean;
		bare?: boolean;
		children: Snippet;
	};

	let {
		open = $bindable(true),
		onclose,
		label,
		dismissible = true,
		bare = false,
		children
	}: Props = $props();

	const dialog = new ModalDialog({
		open: () => open,
		close: () => (open = false),
		onclose: () => onclose,
		dismissible: () => dismissible
	});
</script>

<svelte:window onkeydown={dialog.onkeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events (Escape is handled in dialog.svelte.ts) -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog
	class="modal"
	bind:this={dialog.element}
	onclose={dialog.onclose}
	oncancel={dialog.oncancel}
	onmousedown={dialog.onmousedown}
	onclick={dialog.onclick}
	aria-label={label}
>
	{#if open}
		<div class="panel" class:bare>
			{@render children()}
			<LiveRegion />
		</div>
	{/if}
</dialog>

<style>
	.modal {
		inset: 0;
		width: 100%;
		max-width: none;
		height: 100%;
		max-height: none;
		margin: 0;
		padding: 0;
		border: none;
		background: transparent;
		overflow: hidden;
	}

	.modal[open] {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.modal::backdrop {
		background: var(--scrim);
	}

	.panel {
		width: 100%;
		max-width: 428px; /* 480 shell − the design's 26px side margins */
		max-height: 88dvh;
		overflow-y: auto;
		scroll-padding-block: 16px;
		margin: 0 26px;
		padding: 32px 26px 24px;
		border-radius: var(--r-sheet);
		background: var(--card);
		box-shadow: var(--shadow-modal);
		color: var(--ink);
		text-align: center;
		/* Inputs are white on the paper background but sunken on a white sheet. */
		--input-surface: var(--field);
	}

	/* The 4px are the focus ring's: what is in it reaches its edges. */
	.panel.bare {
		max-width: 436px;
		margin: 0 22px;
		padding: 4px;
		border-radius: 0;
		background: none;
		box-shadow: none;
	}

	.modal[open] .panel {
		animation: pop 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}

	.modal[open]::backdrop {
		animation: fade 200ms ease-out;
	}

	@keyframes pop {
		from {
			transform: scale(0.95);
			opacity: 0;
		}
	}

	@keyframes fade {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.modal[open] .panel,
		.modal[open]::backdrop {
			animation: none;
		}
	}
</style>
