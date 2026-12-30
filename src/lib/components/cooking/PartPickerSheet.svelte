<!--
	Move to part [E3b] (→ plan 46): every part of the recipe, however many, the
	current one marked, then "No part" and "New part". The row lands at the end
	of the part picked; "New part" asks for its name right here and makes it.
	Lukas asked for a list after the sketch's first draft ("what if there are
	three different parts?"). Mounted per opening.
-->
<script lang="ts">
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import { messages } from '$lib/i18n';
	import { RECIPE_SECTION_MAX } from '$lib/utils/recipes';
	import WordField from './WordField.svelte';

	type Props = {
		eyebrow: string;
		/** The row's part now, null for none. */
		current: string | null;
		/** Every part, with what it holds ("steps 1 to 3") when it holds anything. */
		parts: { name: string; holds: string | null }[];
		onpick: (part: string | null) => void;
		onclose: () => void;
	};

	let { eyebrow, current, parts, onpick, onclose }: Props = $props();

	const m = messages();
	const t = m.cooking.form.movePart;
	const uid = $props.id();

	let open = $state(true);
	let naming = $state(false);
	let name = $state('');

	function pick(part: string | null) {
		onpick(part);
		open = false;
	}

	function confirm(event: SubmitEvent) {
		event.preventDefault();
		const clean = name.replace(/\s+/g, ' ').trim();
		if (clean) pick(clean);
	}
</script>

<BottomSheet bind:open {onclose} {eyebrow} title={t.title}>
	<div class="list" role="radiogroup" aria-label={t.title}>
		<!-- First, where such steps stand: above every part's heading. -->
		<button type="button" role="radio" aria-checked={current === null} onclick={() => pick(null)}>
			<span class="radio" aria-hidden="true"></span>
			<span class="name">{t.none}</span>
			<small>{t.noneWhere}</small>
		</button>
		{#each parts as part (part.name)}
			<button
				type="button"
				role="radio"
				aria-checked={current === part.name}
				onclick={() => pick(part.name)}
			>
				<span class="radio" aria-hidden="true"></span>
				<span class="name">{part.name}</span>
				{#if part.holds}<small>{part.holds}</small>{/if}
			</button>
		{/each}
	</div>

	{#if naming}
		<form class="new-form" onsubmit={confirm}>
			<label class="micro-label label" for="{uid}-name">{m.cooking.form.part.name}</label>
			<WordField
				id="{uid}-name"
				bind:value={name}
				placeholder={m.cooking.form.part.namePlaceholder}
				maxlength={RECIPE_SECTION_MAX}
				confirm={m.cooking.form.part.confirm}
			/>
		</form>
	{:else}
		<button type="button" class="new" onclick={() => (naming = true)}>+ {t.add}</button>
	{/if}
</BottomSheet>

<style>
	.list {
		display: grid;
	}

	.list button,
	.new {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 52px;
		padding: 6px 4px;
		border-top: 1px solid var(--divider-sheet);
		font-size: var(--fs-17);
		font-weight: 500;
		text-align: left;
		color: var(--ink);
	}

	.list button:first-child {
		border-top: 0;
	}

	.name {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	small {
		margin-left: auto;
		font-size: var(--fs-15);
		color: var(--text-4);
		text-align: right;
	}

	.radio {
		display: grid;
		place-items: center;
		flex: none;
		width: 22px;
		height: 22px;
		border: 1.7px solid var(--border-dashed);
		border-radius: 50%;
	}

	[aria-checked='true'] .radio {
		border-color: var(--sage);
	}

	[aria-checked='true'] .radio::after {
		content: '';
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--sage);
	}

	.new {
		font-weight: 600;
		color: var(--sage-deep);
	}

	.new-form {
		margin-top: 12px;
	}

	.label {
		display: block;
		margin: 0 2px 8px;
	}
</style>
