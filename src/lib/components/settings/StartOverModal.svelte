<!--
	Settings → Start over (→ SPEC §12, DECISIONS #365): delete the test household
	and meet the app from onboarding again. Asks first, unlike the test data:
	this one is for everyone in the household, and what was typed in by hand is
	gone for good.

	What this browser remembers goes too (the dismissed "install the app" and
	"turn on notifications" hints, cook mode's ticks), or the second first visit
	would be missing what the first one showed. Then a whole page load rather than
	a client navigation: timers and the rest of the app's memory start over with it.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '$lib/components/ui/Button.svelte';
	import CenterModal from '$lib/components/ui/CenterModal.svelte';
	import { messages } from '$lib/i18n';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';

	type Props = { householdName: string; onclose: () => void };

	let { householdName, onclose }: Props = $props();

	const m = messages();
	const t = m.settings.testTools.startOver;

	let open = $state(true);
	let submitting = $state(false);
	let failed = $state(false);

	$effect(() => {
		if (!open) onclose();
	});

	function forgetThisBrowser() {
		try {
			localStorage.clear();
			sessionStorage.clear();
		} catch {
			// Storage blocked: then there was nothing remembered either.
		}
	}
</script>

<CenterModal bind:open label={t.row} dismissible={false}>
	<div class="well" aria-hidden="true"><RotateCcw size={28} strokeWidth={1.9} /></div>
	<h2>{t.title}</h2>
	<p class="copy">{t.copy(householdName)}</p>
	<p class="copy">{t.stays}</p>

	{#if failed}<p class="error" role="alert">{t.failed}</p>{/if}

	<form
		method="POST"
		action="?/startOver"
		use:enhance={() => {
			submitting = true;
			failed = false;
			return async ({ result }) => {
				if (result.type === 'redirect') {
					forgetThisBrowser();
					location.assign(result.location);
					return;
				}
				submitting = false;
				failed = true;
			};
		}}
	>
		<Button type="submit" variant="danger" disabled={submitting}>{t.confirm}</Button>
	</form>

	<button type="button" class="cancel" onclick={() => (open = false)}>{m.common.cancel}</button>
</CenterModal>

<style>
	.well {
		display: grid;
		place-items: center;
		width: 60px;
		height: 60px;
		margin: 0 auto 18px;
		border-radius: 50%;
		background: var(--danger-tint);
		color: var(--danger);
	}

	h2 {
		margin-bottom: 10px;
		font-size: var(--fs-24);
	}

	.copy {
		margin: 0 0 12px;
		font-size: var(--fs-16);
		line-height: 1.5;
		color: var(--text-4);
		overflow-wrap: anywhere;
	}

	form {
		margin-top: 24px;
	}

	.error {
		margin: 0;
		font-size: var(--fs-15);
		color: var(--danger-deep);
	}

	.cancel {
		width: 100%;
		padding: 13px;
		font-size: var(--fs-17);
		font-weight: 700;
		color: var(--text-2);
	}
</style>
