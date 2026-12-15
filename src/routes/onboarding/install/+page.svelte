<!-- Install the app (→ SPEC §1.5a, DECISIONS #365). No frame in the design. -->
<script lang="ts">
	import { page } from '$app/state';
	import InstallSteps from '$lib/components/InstallSteps.svelte';
	import Screen from '$lib/components/shell/Screen.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { messages } from '$lib/i18n';
	import { install } from '$lib/install.svelte';

	const m = messages();

	const installed = $derived(install.way === 'installed');
	const heading = $derived(installed ? m.install.doneHeading : m.install.heading);
</script>

<svelte:head>
	<title>{m.common.pageTitle(heading)}</title>
</svelte:head>

<Screen>
	<!-- The icon as it will sit on the home screen, so they know what to look for. -->
	<header>
		<img src="{page.data.icons}/icon-192.png" alt="" width="84" height="84" />
		<h1>{heading}</h1>
		<p class="sub">{installed ? m.install.doneSub : m.install.sub}</p>
	</header>

	{#if install.way === 'ios' || install.way === 'menu'}
		<InstallSteps way={install.way} />
	{/if}

	<div class="cta">
		{#if installed}
			<Button href="/home">{m.install.moveIn}</Button>
		{:else}
			{#if install.way === 'offer'}
				<Button disabled={install.asking} onclick={() => install.ask()}>
					{install.asking ? m.install.opening : m.install.row}
				</Button>
			{/if}
			<Button href="/home" variant="secondary" onclick={() => (install.postponed = true)}>
				{m.install.later}
			</Button>
			<p class="later">{m.install.laterNote}</p>
		{/if}
	</div>
</Screen>

<style>
	header {
		margin: 28px 0 24px;
		text-align: center;
	}

	img {
		display: block;
		margin: 0 auto 18px;
		border-radius: var(--r-card);
		box-shadow: var(--shadow-card);
	}

	h1 {
		font-size: var(--fs-30);
		line-height: 1.1;
	}

	.sub {
		margin: 8px 0 0;
		font-size: var(--fs-16);
		line-height: 1.45;
		color: var(--text-4);
	}

	.cta {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: auto;
		padding-top: 22px;
	}

	.later {
		margin: 0;
		font-size: var(--fs-14);
		line-height: 1.45;
		text-align: center;
		color: var(--text-4);
	}
</style>
