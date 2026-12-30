<!--
	Settings → Start over (→ SPEC §12, DECISIONS #365): delete the test household
	and meet the app from onboarding again. Asks first, unlike the test data:
	this one is for everyone in the household, and what was typed in by hand is
	gone for good.

	What this browser remembers goes too (the dismissed "install the app" and
	"turn on notifications" hints, cook mode's ticks, folded lists), or the second first visit
	would be missing what the first one showed. Then a whole page load rather than
	a client navigation: timers and the rest of the app's memory start over with it.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
	import { failureMessage } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import { UNFOLD_ALL_COOKIE } from '$lib/utils/lists';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import type { SubmitFunction } from '@sveltejs/kit';

	type Props = {
		/** The household this confirm is about; the server deletes no other. */
		household: { id: string; name: string };
		/** Whether there is an AI key to take along. */
		hasAiKey: boolean;
		onclose: () => void;
	};

	let { household, hasAiKey, onclose }: Props = $props();

	const m = messages();
	const t = m.settings.testTools.startOver;

	let submitting = $state(false);
	let error = $state<string | undefined>();

	function forgetThisBrowser() {
		try {
			localStorage.clear();
			sessionStorage.clear();
		} catch {
			// Storage blocked: then there was nothing remembered either.
		}
		document.cookie = UNFOLD_ALL_COOKIE;
	}

	const startOver: SubmitFunction = () => {
		submitting = true;
		error = undefined;
		return async ({ result }) => {
			if (result.type === 'redirect') {
				// Anywhere else is the sign-in page, with the household still there.
				if (result.location === '/onboarding') forgetThisBrowser();
				location.assign(result.location);
				return;
			}
			submitting = false;
			error = failureMessage(result, t.failed);
		};
	};
</script>

<ConfirmModal
	{onclose}
	label={t.row}
	title={t.title}
	copy={t.copy(household.name)}
	confirm={t.confirm}
	action="?/startOver"
	fields={{ household: household.id }}
	enhance={startOver}
	busy={submitting}
	{error}
>
	{#snippet icon()}<RotateCcw size={28} strokeWidth={1.9} />{/snippet}
	<p class="stays">
		{t.stays}{#if hasAiKey}{' '}{t.aiKey}{/if}
	</p>
</ConfirmModal>

<style>
	/* The copy's second paragraph: 12px under the first. */
	.stays {
		margin: -12px 0 24px;
		font-size: var(--fs-16);
		line-height: 1.5;
		color: var(--text-4);
	}
</style>
