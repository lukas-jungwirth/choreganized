<!-- What to be told about (→ SPEC §1.5b, DECISIONS #369). No frame in the design;
	 the picture is design/sketches/onboarding-notifications.html. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { env } from '$env/dynamic/public';
	import SwitchRow from '$lib/components/settings/SwitchRow.svelte';
	import Screen from '$lib/components/shell/Screen.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Mascot from '$lib/components/ui/Mascot.svelte';
	import RowGroup from '$lib/components/ui/RowGroup.svelte';
	import { messages } from '$lib/i18n';
	import { enablePush } from '$lib/push-client';
	import { pushPrompt } from '$lib/push-prompt.svelte';
	import { notificationsFor } from '$lib/utils/notifications';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const m = messages();

	const shown = $derived(notificationsFor(data.tabs));
	// Seeded once: from here on the switches are the reader's, until they go on.
	let on = $state(untrack(() => ({ ...data.prefs })));
	const any = $derived(shown.some(({ pref }) => on[pref]));

	let busy = $state(false);
	let failed = $state(false);

	const submit: SubmitFunction = () => {
		busy = true;
		failed = false;

		// Asked right here, while the tap still counts: browsers only open their
		// dialog from one. With every switch off there is nothing to ask for, and
		// that is an answer Home's card shouldn't question.
		const asked = any
			? enablePush(env.PUBLIC_VAPID_PUBLIC_KEY ?? '').catch(() => null)
			: Promise.resolve(pushPrompt.dismiss());

		return async ({ result, update }) => {
			const state = await asked;
			busy = false;
			// A laptop's dialog leaves the page usable: whoever took "Later" while it
			// was open has moved on, and isn't fetched back.
			if (page.route.id !== '/onboarding/notifications') return;
			// Allowed, but this device couldn't be registered. The choices are saved;
			// staying here leaves the button for another try and "Later" for none.
			if (state === null && result.type === 'redirect') {
				failed = true;
				return;
			}
			// The dialog was closed without an answer: not again in the same visit.
			if (state === 'prompt') pushPrompt.postponed = true;

			// Replaced, not added to the history (as "Later" does): once answered the
			// step leads on by itself, and SvelteKit follows a redirect met on the way
			// Back without changing the address. Home would stand under this one, and
			// every form on it would post here.
			if (result.type === 'redirect') {
				await goto(result.location, { replaceState: true, invalidateAll: true });
			} else {
				await update({ reset: false });
			}
		};
	};
</script>

<svelte:head>
	<title>{m.common.pageTitle(m.pushStep.heading)}</title>
</svelte:head>

<Screen>
	<header>
		<div class="words">
			<h1>{m.pushStep.heading}</h1>
			<p class="sub">{m.pushStep.sub}</p>
		</div>
		<Mascot name="reminder-upcoming" height={116} class="bell" />
	</header>

	<form method="POST" use:enhance={submit}>
		<div class="switches">
			<RowGroup>
				{#each shown as { pref, copy } (pref)}
					<SwitchRow
						name={pref}
						label={m.settings.prefs[copy]}
						detail={m.settings.prefs[`${copy}Detail`]}
						bind:checked={on[pref]}
						disabled={busy}
					/>
				{/each}
			</RowGroup>
		</div>
		{#each shown as { pref } (pref)}<input type="hidden" name="shown" value={pref} />{/each}
		{#if failed}<p class="error" role="alert">{m.pushStep.failed}</p>{/if}

		<div class="cta">
			<Button type="submit" disabled={busy}>
				{busy && any ? m.pushStep.turningOn : any ? m.pushStep.turnOn : m.onboarding.start.continue}
			</Button>
			{#if any}
				<Button
					href={data.next}
					variant="secondary"
					data-sveltekit-replacestate
					onclick={() => (pushPrompt.postponed = true)}
				>
					{m.install.later}
				</Button>
			{/if}
		</div>
	</form>
</Screen>

<style>
	/* The raccoon stands on the switches and points at them. With large text the
	   words need the line for themselves, and it moves below them. */
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: flex-end;
		margin-top: 14px;
	}

	.words {
		flex: 1 1 9.5rem;
		align-self: flex-start;
		min-width: 0;
		padding-bottom: 22px;
	}

	h1 {
		font-size: var(--fs-30);
		line-height: 1.1;
		/* "heads-up" stays in one piece. */
		text-wrap: balance;
	}

	.sub {
		margin: 8px 0 0;
		font-size: var(--fs-16);
		line-height: 1.45;
		color: var(--text-4);
	}

	/* Its waist is cut flat; the card hides the last 2px (→ DECISIONS #213). */
	header :global(.bell) {
		margin: 0 -8px -2px 0;
	}

	.switches {
		position: relative;
		z-index: 1;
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
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: auto;
		padding-top: 18px;
		/* "Benachrichtigungen" is wider than the button at twice the text size. */
		hyphens: auto;
		hyphenate-limit-chars: 14;
		overflow-wrap: anywhere;
	}
</style>
