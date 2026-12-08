<!--
	A part's heading in the editor (→ plan 46), its name edited in place: ✎
	turns the heading into a field, Enter or leaving it keeps the new name. A
	part is one thing in the recipe, so the name changes over its ingredients
	and its steps alike.

	Removing a part is a button of its own, "Dissolve part", under the field
	(Lukas, 2026-12-08: "remove part by leaving empty is bad UI"): its rows join
	the part above, or stand without a part when it is the first. An emptied
	name is not a removal any more; it puts the name back.
-->
<script lang="ts">
	import { messages } from '$lib/i18n';
	import { RECIPE_SECTION_MAX } from '$lib/utils/recipes';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { tick } from 'svelte';

	type Props = {
		name: string;
		onrename: (from: string, to: string) => void;
		/** The part dissolved: its rows join the part above. */
		ondissolve: (name: string) => void;
	};

	let { name, onrename, ondissolve }: Props = $props();

	const m = messages();
	const t = m.cooking.form.part;
	const uid = $props.id();

	let editing = $state(false);
	let value = $state('');
	let field: HTMLInputElement | undefined = $state();

	async function start() {
		value = name;
		editing = true;
		await tick();
		field?.select();
	}

	function commit() {
		if (!editing) return;
		editing = false;
		const clean = value.replace(/\s+/g, ' ').trim();
		// Empty puts the old name back: dissolving is the button's job.
		if (clean && clean !== name) onrename(name, clean);
	}

	/** Leaving the editing block commits; moving within it (Tab to "Dissolve part") does not. */
	function left(event: FocusEvent & { currentTarget: HTMLElement }) {
		const next = event.relatedTarget as Node | null;
		if (next && event.currentTarget.contains(next)) return;
		commit();
	}

	function dissolve() {
		editing = false;
		ondissolve(name);
	}
</script>

{#if editing}
	<div class="editing" onfocusout={left}>
		<input
			bind:this={field}
			aria-label={t.name}
			bind:value
			maxlength={RECIPE_SECTION_MAX}
			enterkeyhint="done"
			autocomplete="off"
			onkeydown={(event) => {
				if (event.key === 'Escape') {
					editing = false;
					return;
				}
				if (event.key !== 'Enter') return;
				event.preventDefault();
				commit();
			}}
		/>
		<!-- Pointer-down keeps the focus in the field, so its blur does not close
			 the row before the tap lands (Safari never focuses a tapped button). -->
		<button
			type="button"
			class="dissolve"
			aria-describedby="{uid}-hint"
			onpointerdown={(event) => event.preventDefault()}
			onclick={dissolve}
		>
			{t.dissolve}
		</button>
		<p class="hint" id="{uid}-hint">{t.dissolveHint}</p>
	</div>
{:else}
	<h3 class="heading">
		<span class="text">{name}</span>
		<button type="button" class="edit" aria-label={t.rename(name)} onclick={start}>
			<Pencil size={16} strokeWidth={2} aria-hidden="true" />
		</button>
	</h3>
{/if}

<style>
	.heading {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 18px 4px 6px;
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 600;
	}

	.text {
		min-width: 0;
	}

	.edit {
		display: grid;
		place-items: center;
		flex: none;
		width: 44px;
		height: 44px;
		margin-left: auto;
		border-radius: 12px;
		color: var(--text-4);
	}

	.editing {
		margin: 14px 0 8px;
	}

	input {
		width: 100%;
		min-height: 48px;
		padding: 0 14px;
		border: 1.5px solid var(--sage);
		border-radius: var(--r-input);
		background: var(--card);
		font-family: var(--font-display);
		font-size: var(--fs-20);
		font-weight: 600;
		color: var(--ink);
	}

	input:focus {
		outline: none;
	}

	.dissolve {
		min-height: 44px;
		margin-top: 4px;
		padding: 0 4px;
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--danger);
	}

	.hint {
		margin: 0 4px;
		font-size: var(--fs-14);
		color: var(--text-4);
	}
</style>
