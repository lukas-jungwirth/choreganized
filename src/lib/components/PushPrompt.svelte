<!--
	"Want a heads-up?" — the card on Home that leads to the notifications step
	(→ SPEC §1.5b, DECISIONS #369). For whoever onboarding couldn't ask: an iPhone
	before the app was installed, a second device, or after "Later". Renders
	nothing unless this device could get notifications and hasn't answered, and
	can be waved away for good.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { env } from '$env/dynamic/public';
	import Banner from '$lib/components/ui/Banner.svelte';
	import { messages } from '$lib/i18n';
	import { readPushState } from '$lib/push-client';
	import { pushPrompt } from '$lib/push-prompt.svelte';
	import Bell from '@lucide/svelte/icons/bell';

	const m = messages();

	/** Only the browser knows, so nothing shows until it has been asked. */
	let available = $state(false);

	$effect(() => {
		if (pushPrompt.dismissed()) return;
		readPushState(env.PUBLIC_VAPID_PUBLIC_KEY ?? '').then(
			(state) => (available = state === 'prompt'),
			// A browser that won't even answer the question can't be subscribed.
			() => (available = false)
		);
	});

	function dismiss() {
		available = false;
		pushPrompt.dismiss();
	}
</script>

{#if available && !pushPrompt.postponed}
	<Banner
		variant="info"
		title={m.pushStep.heading}
		detail={m.pushStep.cardDetail}
		action={m.pushStep.choose}
		onclick={() => goto('/onboarding/notifications?from=home')}
		ondismiss={dismiss}
		dismissLabel={m.pushStep.notNow}
	>
		{#snippet icon()}<Bell size={18} strokeWidth={1.9} />{/snippet}
	</Banner>
{/if}
