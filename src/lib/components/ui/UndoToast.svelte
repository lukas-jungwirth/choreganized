<!--
	The undo toast: one line on the dark pill above the tab bar, and the one
	button that takes the last thing back [03] [9a]. Shopping's tick and an
	expense's delete both raise it; each says what happened and posts its own
	undo.

	Gone after five seconds, or `seconds` where nothing else brings the thing back
	(a deleted expense), and it waits as long as a keyboard is on the button.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import ToastShell from '$lib/components/ui/ToastShell.svelte';
	import type { RichText } from '$lib/i18n/messages/en';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { Snippet } from 'svelte';

	type Props = {
		/** What just happened, the name bold: "**Milk** checked off". */
		message: RichText;
		/** The undo's form action and fields. */
		action: string;
		fields: Record<string, string>;
		undo: SubmitFunction;
		label: string;
		/** Its few seconds are up, or the undo is away. */
		onclose: () => void;
		/** Re-arms the timer when it changes — a second tick gets its own few seconds. */
		key: unknown;
		/** How long it stays: longer where this is the only way back. */
		seconds?: number;
		icon?: Snippet;
	};

	let { message, action, fields, label, undo, onclose, key, seconds = 5, icon }: Props = $props();

	/** Held open while a keyboard is on the button — it is the only way back. */
	let held = $state(false);

	$effect(() => {
		key;
		if (held) return;
		const timer = setTimeout(onclose, seconds * 1000);
		return () => clearTimeout(timer);
	});
</script>

<!-- Mounted per event (the page keys it), so this announces once and says the
	 whole thing — the name, and the way out of it, since the bar is not going
	 to be there for long. -->
<ToastShell {message} {icon} onfocusin={() => (held = true)} onfocusout={() => (held = false)}>
	<form method="POST" {action} use:enhance={undo}>
		{#each Object.entries(fields) as [name, value] (name)}
			<input type="hidden" {name} {value} />
		{/each}
		<button class="button" type="submit">{label}</button>
	</form>
</ToastShell>

<style>
	form {
		flex: none;
	}

	/* 44px of target inside the pill: the padding does the work, and this is
	   tapped in a hurry, one-handed, while holding something else. The sage is
	   lifted for the dark surface (→ `--toast-accent`). */
	.button {
		flex: none;
		padding: 12px 16px;
		margin: -4px 0;
		border-radius: var(--r-chip);
		font-size: var(--fs-17);
		font-weight: 700;
		color: var(--toast-accent);
	}

	.button:active {
		background: var(--toast-press);
	}
</style>
