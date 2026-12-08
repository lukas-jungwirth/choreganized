<!--
	One step of an import's review, edited on its own (→ plan 45): its text,
	and under it the editor's two rows (→ `StepCard`), its ingredients and its
	timer, each one tap further (plan 46's link sheet, plan 21's timer sheet).
	Lukas, 2026-12-08: the review's step looked nothing like the editor's, so it
	now reads the same way (DECISIONS #356).
	Tapping a step in the review opens this. "Go through" opens the first one
	with **Next** in place of Done, so a recipe can be checked step by step;
	the last says Done. Mounted per opening, so the initialisers are the reset.
-->
<script lang="ts">
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { messages } from '$lib/i18n';
	import { STEP_TEXT_MAX } from '$lib/utils/recipes';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { untrack } from 'svelte';

	type Props = {
		number: number;
		text: string;
		/** The names the step links, what the matcher recognises included. */
		linked: string[];
		/** The timer chip's words, or null. */
		timer: string | null;
		/** Going through the steps: there is a next one. */
		next?: boolean;
		onsave: (text: string) => void;
		/** Save the text, then open the step's link sheet. */
		onlinks: (text: string) => void;
		/** Save the text, then open the step's timer sheet. */
		ontimer: (text: string) => void;
		/** Save the text, then open the next step. */
		onnext?: () => void;
		onremove: () => void;
		onclose: () => void;
	};

	let {
		number,
		text: given,
		linked,
		timer,
		next = false,
		onsave,
		onlinks,
		ontimer,
		onnext,
		onremove,
		onclose
	}: Props = $props();

	const m = messages();
	const t = m.cooking.import.review;
	const row = m.cooking.form.stepRow;
	const uid = $props.id();

	let open = $state(true);
	let text = $state(untrack(() => given));
	/** What happens once the sheet is shut: the parent opens the next one only then. */
	let then: (() => void) | null = null;

	$effect(() => {
		if (open) return;
		// The next sheet first, while this step is still the one the parent names.
		then?.();
		onclose();
	});

	function finish(after?: () => void) {
		if (text.trim()) onsave(text);
		then = after ?? null;
		open = false;
	}
</script>

<BottomSheet bind:open eyebrow={t.stepSheet(number)} title={t.stepText}>
	<label class="sr-only" for="{uid}-text">{t.stepText}</label>
	<textarea id="{uid}-text" bind:value={text} rows="5" maxlength={STEP_TEXT_MAX}></textarea>

	<div class="rows">
		<button
			type="button"
			class="row"
			aria-label={row.ingredientsLabel(number)}
			aria-describedby="{uid}-uses"
			onclick={() => finish(() => onlinks(text))}
		>
			<span class="key">{row.ingredients}</span>
			{#if linked.length}
				<span class="value" id="{uid}-uses">{linked.join(', ')}</span>
			{:else}
				<span class="value none" id="{uid}-uses">{row.ingredientsNone}</span>
			{/if}
			<ChevronRight size={16} strokeWidth={2} class="go" aria-hidden="true" />
		</button>
		<button
			type="button"
			class="row"
			aria-label={row.timerLabel(number)}
			aria-describedby="{uid}-timer"
			onclick={() => finish(() => ontimer(text))}
		>
			<span class="key">{row.timer}</span>
			{#if timer}
				<span class="value" id="{uid}-timer">{timer}</span>
			{:else}
				<span class="value none" id="{uid}-timer">{row.timerAdd}</span>
			{/if}
			<ChevronRight size={16} strokeWidth={2} class="go" aria-hidden="true" />
		</button>
	</div>

	<div class="foot">
		{#if next && onnext}
			<Button type="button" onclick={() => finish(onnext)} disabled={!text.trim()}>{t.next}</Button>
		{:else}
			<Button type="button" onclick={() => finish()} disabled={!text.trim()}>{t.done}</Button>
		{/if}
		<button
			type="button"
			class="remove"
			onclick={() => {
				onremove();
				open = false;
			}}>{t.removeStep}</button
		>
	</div>
</BottomSheet>

<style>
	textarea {
		width: 100%;
		min-height: 140px;
		padding: 12px 14px;
		border: 1.5px solid transparent;
		border-radius: var(--r-input);
		background: var(--field);
		font-family: inherit;
		font-size: var(--fs-17);
		line-height: 1.5;
		color: var(--ink);
		resize: vertical;
	}

	textarea:focus {
		outline: none;
		border-color: var(--sage);
	}

	/* The editor's step rows (→ `StepCard`), on the sheet. */
	.rows {
		margin-top: 12px;
		border-bottom: 1px solid var(--divider-sheet);
	}

	.row {
		display: grid;
		grid-template-columns: minmax(5.5em, auto) minmax(0, 1fr) 16px;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 48px;
		padding: 8px 2px;
		border-top: 1px solid var(--divider-sheet);
		font-size: var(--fs-16);
		text-align: left;
	}

	.key {
		font-weight: 600;
		color: var(--text-2);
	}

	.value {
		min-width: 0;
		overflow-wrap: anywhere;
		color: var(--ink);
	}

	.value.none {
		font-weight: 600;
		color: var(--sage-deep);
	}

	.row :global(.go) {
		color: var(--text-5);
	}

	.foot {
		margin-top: 18px;
	}

	.remove {
		display: block;
		width: 100%;
		min-height: 44px;
		margin-top: 10px;
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--danger);
		text-align: center;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
