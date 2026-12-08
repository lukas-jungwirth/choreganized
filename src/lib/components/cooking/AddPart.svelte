<!--
	"+ Add part" at the end of the editor's ingredients (→ plan 46). The quiet
	way in for a recipe that has no parts yet: tapping it asks for a name right
	where the button was, and the new part's heading goes below what is already
	there. Not a <form>: it sits inside the recipe's, and forms do not nest, so
	Enter and the button confirm by hand.

	Only under the ingredients since 2026-12-08: a part is one thing in the
	recipe, and a step joins it through its ⋯ menu, "Move to part…". Naming it
	can always be backed out of: ✕, Escape, or leaving the field empty.
-->
<script lang="ts">
	import { messages } from '$lib/i18n';
	import { RECIPE_SECTION_MAX } from '$lib/utils/recipes';
	import X from '@lucide/svelte/icons/x';
	import { tick } from 'svelte';

	type Props = { onadd: (name: string) => void };

	let { onadd }: Props = $props();

	const m = messages();
	const t = m.cooking.form.part;
	const uid = $props.id();

	let naming = $state(false);
	let name = $state('');
	let field: HTMLInputElement | undefined = $state();
	let opener: HTMLButtonElement | undefined = $state();

	async function start() {
		naming = true;
		await tick();
		field?.focus();
	}

	/** Backed out: the button comes back, and a keyboard keeps its place on it. */
	async function cancel(refocus = true) {
		name = '';
		naming = false;
		if (!refocus) return;
		await tick();
		opener?.focus();
	}

	/** Leaving the field with nothing typed backs out, as ✕ does. */
	function left(event: FocusEvent & { currentTarget: HTMLElement }) {
		const next = event.relatedTarget as Node | null;
		if (next && event.currentTarget.contains(next)) return;
		// Focus went elsewhere on purpose: leave it there.
		if (!name.trim()) void cancel(false);
	}

	function confirm() {
		const clean = name.replace(/\s+/g, ' ').trim();
		if (!clean) return;
		onadd(clean);
		name = '';
		naming = false;
	}
</script>

{#if naming}
	<div class="naming" onfocusout={left}>
		<label class="label" for="{uid}-name">{t.name}</label>
		<div class="row">
			<input
				bind:this={field}
				id="{uid}-name"
				bind:value={name}
				placeholder={t.namePlaceholder}
				maxlength={RECIPE_SECTION_MAX}
				enterkeyhint="done"
				autocomplete="off"
				onkeydown={(event) => {
					if (event.key === 'Escape') void cancel();
					if (event.key !== 'Enter') return;
					// Enter in a single-line field would submit the recipe.
					event.preventDefault();
					confirm();
				}}
			/>
			<button type="button" class="confirm" disabled={!name.trim()} onclick={confirm}>
				{t.confirm}
			</button>
			<!-- Pointer-down keeps the focus in the field: its blur must not close
				 the row under a tap that was going to close it anyway. -->
			<button
				type="button"
				class="cancel"
				aria-label={m.common.cancel}
				onpointerdown={(event) => event.preventDefault()}
				onclick={() => cancel()}
			>
				<X size={20} strokeWidth={2.2} aria-hidden="true" />
			</button>
		</div>
	</div>
{:else}
	<button type="button" class="dashed" bind:this={opener} onclick={start}>+ {t.add}</button>
{/if}

<style>
	.dashed {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: 48px;
		margin-top: 12px;
		border: 1.5px dashed var(--border-dashed);
		border-radius: var(--r-card);
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--sage-deep);
	}

	.naming {
		margin-top: 14px;
	}

	.label {
		display: block;
		margin: 0 4px 8px;
		font-size: var(--fs-13);
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--text-5);
	}

	.row {
		display: flex;
		gap: 8px;
	}

	.row input {
		flex: 1;
		min-width: 0;
		min-height: 48px;
		padding: 0 14px;
		border: 1.5px solid transparent;
		border-radius: var(--r-input);
		background: var(--card);
		font-size: var(--fs-17);
		color: var(--ink);
	}

	.row input:focus {
		outline: none;
		border-color: var(--sage);
	}

	.confirm {
		flex: none;
		min-height: 48px;
		padding: 0 18px;
		border-radius: var(--r-button);
		background: var(--sage);
		font-size: var(--fs-16);
		font-weight: 700;
		color: var(--on-sage);
	}

	.confirm:disabled {
		opacity: 0.45;
	}

	.cancel {
		display: grid;
		place-items: center;
		flex: none;
		width: 48px;
		min-height: 48px;
		border-radius: var(--r-button);
		background: var(--sunken);
		color: var(--text-3);
	}
</style>
