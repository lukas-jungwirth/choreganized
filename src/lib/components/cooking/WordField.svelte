<!--
	A word and the button that takes it, in one row: naming a part (AddPart,
	PartPickerSheet) and adding a unit of the household's own (UnitPanel). It
	appears where the button that asked for it was, so it takes the focus itself.

	In a form of its own the button submits. Inside the recipe's form, where forms
	do not nest, pass `onconfirm`: Enter and the button then call that instead.
-->
<script lang="ts">
	import FormError from '$lib/components/ui/FormError.svelte';
	import { onMount, type Snippet } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = {
		/** For the caller's `<label for>`. */
		id: string;
		value: string;
		/** On the button. */
		confirm: string;
		onconfirm?: () => void;
		onescape?: () => void;
		/** Why the word was refused, under the row and tied to the field. */
		error?: string | null;
		busy?: boolean;
		/** White, on the page itself; the default is for a white sheet. */
		onpage?: boolean;
		/** After the button: a way out of the row. */
		children?: Snippet;
	} & Pick<
		HTMLInputAttributes,
		'name' | 'placeholder' | 'maxlength' | 'autocapitalize' | 'enterkeyhint'
	>;

	let {
		id,
		value = $bindable(),
		confirm,
		onconfirm,
		onescape,
		error = null,
		busy = false,
		onpage = false,
		children,
		...rest
	}: Props = $props();

	let field: HTMLInputElement;

	onMount(() => field.focus());
</script>

<div class="row">
	<input
		bind:this={field}
		{id}
		bind:value
		class:onpage
		autocomplete="off"
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={error ? `${id}-error` : undefined}
		onkeydown={(event) => {
			if (event.key === 'Escape') onescape?.();
			if (event.key !== 'Enter' || !onconfirm) return;
			// Enter in a single-line field would submit the form around it.
			event.preventDefault();
			onconfirm();
		}}
		{...rest}
	/>
	<button
		type={onconfirm ? 'button' : 'submit'}
		class="confirm"
		disabled={busy || !value.trim()}
		onclick={onconfirm}
	>
		{confirm}
	</button>
	{@render children?.()}
</div>
<FormError id="{id}-error" message={error} margin="8px 2px 0" />

<style>
	.row {
		display: flex;
		gap: 8px;
	}

	input {
		flex: 1;
		min-width: 0;
		min-height: 48px;
		padding: 0 14px;
		border: 1.5px solid transparent;
		border-radius: var(--r-input);
		background: var(--field);
		font-size: var(--fs-17);
		color: var(--ink);
	}

	.onpage {
		background: var(--card);
	}

	input:focus {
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
</style>
