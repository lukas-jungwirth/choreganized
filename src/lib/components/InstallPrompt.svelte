<!--
	"Add Haushaltsheld to your home screen" — the install nudge on Home
	(→ plan 11). Like `PushPrompt` beside it, it renders *nothing* until the
	browser says the app is actually installable, and it can be waved away for
	good. Settings → This device keeps the way back (→ DECISIONS #366).

	Only where the browser hands over its dialog (Chromium). An iPhone has no
	such offer, and steps to follow are too much for a card: those are in
	onboarding and in Settings (→ InstallSteps).
-->
<script lang="ts">
	import Banner from '$lib/components/ui/Banner.svelte';
	import { messages } from '$lib/i18n';
	import { install } from '$lib/install.svelte';
	import { dismiss, isDismissed } from '$lib/remembered';
	import HousePlus from '@lucide/svelte/icons/house-plus';

	const m = messages();

	/** True until storage is read, so the card can't flash before we know. */
	let dismissed = $state(true);

	$effect(() => {
		dismissed = isDismissed('install');
	});

	const visible = $derived(install.way === 'offer' && !dismissed && !install.postponed);

	function waveAway() {
		dismissed = true;
		dismiss('install');
	}
</script>

{#if visible}
	<Banner
		variant="info"
		title={m.install.title}
		detail={m.install.detail}
		action={install.asking ? m.install.opening : m.install.add}
		disabled={install.asking}
		onclick={() => install.ask()}
		ondismiss={waveAway}
		dismissLabel={m.install.notNow}
	>
		{#snippet icon()}<HousePlus size={18} strokeWidth={1.9} />{/snippet}
	</Banner>
{/if}
