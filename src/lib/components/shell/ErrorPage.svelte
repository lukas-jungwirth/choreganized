<!--
	What `+error.svelte` shows, inside the app and outside it (→ DECISIONS #394): a
	page like any other, with a title, a heading and a way on. A 404 says the thing
	is gone; anything else says it wasn't the reader and offers another try. Never
	the error's own message, which is written for a log and in English.
-->
<script lang="ts">
	import { page } from '$app/state';
	import Button from '$lib/components/ui/Button.svelte';
	import Mascot from '$lib/components/ui/Mascot.svelte';
	import { messages } from '$lib/i18n';

	/** Where "Back to home" goes: `/` finds the right place for whoever is asking. */
	let { home = '/' }: { home?: string } = $props();

	const m = messages();
	const t = m.errorPage;
	const missing = $derived(page.status === 404);
	const title = $derived(missing ? t.missingTitle : t.brokenTitle);
</script>

<svelte:head>
	<title>{m.common.pageTitle(title)}</title>
</svelte:head>

<div class="lost">
	<Mascot name="head" height={96} />
	<h1>{title}</h1>
	<p>{missing ? t.missingCopy : t.brokenCopy}</p>
	{#if !missing}
		<Button href="{page.url.pathname}{page.url.search}" data-sveltekit-reload>{t.retry}</Button>
	{/if}
	<Button href={home} variant={missing ? 'primary' : 'secondary'}>
		{m.common.backToHome}
	</Button>
</div>

<style>
	.lost {
		display: grid;
		justify-items: center;
		gap: 12px;
		margin: auto 0;
		padding: 48px 0;
		text-align: center;
	}

	h1 {
		font-size: var(--fs-24);
	}

	p {
		margin: 0 0 12px;
		font-size: var(--fs-16);
		line-height: 1.45;
		color: var(--text-3);
	}
</style>
