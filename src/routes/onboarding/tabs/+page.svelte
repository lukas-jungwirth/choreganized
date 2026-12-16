<!-- Which tabs the new household uses (→ SPEC §1.3a). No frame in the design. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import StepHeader from '$lib/components/onboarding/StepHeader.svelte';
	import Screen from '$lib/components/shell/Screen.svelte';
	import TabSwitches from '$lib/components/shell/TabSwitches.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { messages } from '$lib/i18n';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const m = messages();

	// Seeded once: from here on the switches are the creator's, until Continue.
	let on = $state(
		untrack(() => ({
			shopping: data.tabs.includes('shopping'),
			cooking: data.tabs.includes('cooking'),
			tasks: data.tabs.includes('tasks'),
			expenses: data.tabs.includes('expenses')
		}))
	);
	let submitting = $state(false);
</script>

<svelte:head>
	<title>{m.common.pageTitle(m.onboarding.tabs.title)}</title>
</svelte:head>

<Screen>
	<StepHeader step={2} />

	<header>
		<h1>{m.onboarding.tabs.title}</h1>
		<p class="sub">{m.onboarding.tabs.sub}</p>
	</header>

	<form
		method="POST"
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				await update({ reset: false });
				submitting = false;
			};
		}}
	>
		<TabSwitches bind:on name="tab" onPage />
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}

		<div class="cta">
			<Button type="submit" disabled={submitting}>{m.onboarding.start.continue}</Button>
		</div>
	</form>
</Screen>

<style>
	header {
		margin: 14px 0 22px;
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

	form {
		display: flex;
		flex-direction: column;
		flex: 1;
	}

	.error {
		margin: 12px 4px 0;
		font-size: var(--fs-15);
		color: var(--danger-deep);
	}

	.cta {
		margin-top: auto;
		padding-top: 18px;
	}
</style>
