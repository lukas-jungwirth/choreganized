<!--
	"Really?" ([6d] and every delete): an icon, the question, what happens, the
	one button that does it, and a quiet way back. Neither the scrim nor Escape
	answers it. `tone="calm"` for a question that destroys nothing.

	What the button does is one of three: `action` posts a form (`fields` are its
	hidden inputs, `enhance` its callback), `onconfirm` hears the tap, `href`
	leads elsewhere. The confirm stays up until the caller closes it, so a
	refusal can say why (`error`) under the question.
-->
<script lang="ts">
	import { enhance as enhanceForm } from '$app/forms';
	import Button from '$lib/components/ui/Button.svelte';
	import CenterModal from '$lib/components/ui/CenterModal.svelte';
	import FormError from '$lib/components/ui/FormError.svelte';
	import { messages } from '$lib/i18n';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { Snippet } from 'svelte';

	type Props = {
		/** As on CenterModal: bind it, or mount the confirm to be open. */
		open?: boolean;
		onclose?: () => void;
		/** Announced as the dialog's name: what is about to be done. */
		label: string;
		/** The question. */
		title: string;
		copy: string;
		/** Drawn in the round well above the question, 26–30px. */
		icon?: Snippet;
		tone?: 'danger' | 'calm';
		/** The button's words. */
		confirm: string;
		action?: string;
		fields?: Record<string, string>;
		enhance?: SubmitFunction;
		onconfirm?: () => void;
		href?: string;
		busy?: boolean;
		error?: string | null;
		/** "Cancel", unless keeping the thing has a better word. */
		cancel?: string;
		/** The way back on a block of its own, as the recipe menu under it draws its Cancel. */
		filledCancel?: boolean;
		/** More to say under the copy: a balance left open, a series that ends. */
		children?: Snippet;
	};

	let {
		open = $bindable(true),
		onclose,
		label,
		title,
		copy,
		icon,
		tone = 'danger',
		confirm,
		action,
		fields = {},
		enhance,
		onconfirm,
		href,
		busy = false,
		error,
		cancel,
		filledCancel = false,
		children
	}: Props = $props();

	const m = messages();

	const variant = $derived(href ? 'secondary' : tone === 'danger' ? 'danger' : 'primary');
</script>

<CenterModal bind:open {onclose} {label} dismissible={false}>
	{#if icon}
		<div class="well {tone}" aria-hidden="true">{@render icon()}</div>
	{/if}
	<h2>{title}</h2>
	<p class="copy">{copy}</p>
	{@render children?.()}
	<FormError message={error} margin="-14px 0 20px" />

	{#if action}
		<form method="POST" {action} use:enhanceForm={enhance}>
			{#each Object.entries(fields) as [name, value] (name)}
				<input type="hidden" {name} {value} />
			{/each}
			<Button type="submit" {variant} disabled={busy}>{confirm}</Button>
		</form>
	{:else if href}
		<Button {href} {variant}>{confirm}</Button>
	{:else}
		<Button {variant} disabled={busy} onclick={onconfirm}>{confirm}</Button>
	{/if}

	<button type="button" class="cancel" class:filled={filledCancel} onclick={() => (open = false)}>
		{cancel ?? m.common.cancel}
	</button>
</CenterModal>

<style>
	.well {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 60px;
		height: 60px;
		margin: 0 auto 18px;
		border-radius: 50%;
	}

	.well.danger {
		background: var(--danger-tint);
		color: var(--danger);
	}

	.well.calm {
		background: var(--sage-tint);
		color: var(--sage);
	}

	h2 {
		margin-bottom: 10px;
		font-size: var(--fs-24);
		overflow-wrap: anywhere;
	}

	.copy {
		margin: 0 0 24px;
		font-size: var(--fs-16);
		line-height: 1.5;
		color: var(--text-4);
		overflow-wrap: anywhere;
	}

	.cancel {
		width: 100%;
		padding: 13px;
		font-size: var(--fs-17);
		font-weight: 700;
		color: var(--text-2);
	}

	.filled {
		padding: 15px;
		margin-top: 14px;
		border-radius: var(--r-input);
		background: var(--field);
	}
</style>
