<!-- Settings → This device → Install app, where there is no dialog to open. -->
<script lang="ts">
	import InstallSteps from '$lib/components/InstallSteps.svelte';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import { messages } from '$lib/i18n';

	type Props = { way: 'ios' | 'menu'; onclose: () => void };

	let { way, onclose }: Props = $props();

	const m = messages();

	let open = $state(true);

	$effect(() => {
		if (!open) onclose();
	});
</script>

<BottomSheet bind:open eyebrow={m.settings.thisDevice} title={m.install.heading}>
	<InstallSteps {way} />
</BottomSheet>
