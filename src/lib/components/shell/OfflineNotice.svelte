<!--
	Why a tap did nothing while offline: the change can't be made now, or the
	screen isn't saved on this phone (→ `$lib/connection.svelte`). The undo
	toast's pill in the undo toast's place, and over it: this is the newer news.

	Over an open sheet too: a refused Save in a sheet has to say so on top of it.
-->
<script lang="ts">
	import ToastShell from '$lib/components/ui/ToastShell.svelte';
	import { connection } from '$lib/connection.svelte';
	import { messages } from '$lib/i18n';
	import CloudOff from '@lucide/svelte/icons/cloud-off';

	const m = messages();
</script>

{#if connection.notice}
	<ToastShell message={m.offline.refused[connection.notice]} overSheets>
		{#snippet icon()}<CloudOff size={19} strokeWidth={2} aria-hidden="true" />{/snippet}
	</ToastShell>
{/if}
