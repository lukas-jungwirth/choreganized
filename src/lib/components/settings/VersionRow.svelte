<!--
	The version, one tap away from the clipboard: a report has to name the build,
	and it would otherwise be read off the screen (→ #7).

	Seven taps in a row, none more than two seconds apart, ask the server for admin
	mode (→ plan 34). The server decides: for anyone it doesn't list the answer is a
	404, and this side then does nothing at all, so the taps look like what they are
	for everyone else, copying the version.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { announceWhen } from '$lib/announce.svelte';
	import { copier } from '$lib/copy.svelte';
	import { messages } from '$lib/i18n';
	import Info from '@lucide/svelte/icons/info';
	import { onDestroy } from 'svelte';
	import SettingsRow from './SettingsRow.svelte';

	type Props = {
		version: string;
		/** On already: the taps only copy. */
		adminMode: boolean;
	};

	let { version, adminMode }: Props = $props();

	const m = messages();

	/** What the row says for two seconds instead of the number: "Copied", or this. */
	let entered = $state(false);
	let enteredTimer: ReturnType<typeof setTimeout>;
	const clipboard = copier();
	const said = $derived(
		entered ? m.admin.entered : clipboard.copied ? m.settings.version.copied : null
	);

	const ADMIN_TAPS = 7;
	let taps = 0;
	let tapTimer: ReturnType<typeof setTimeout>;
	let form: HTMLFormElement;

	onDestroy(() => {
		clearTimeout(enteredTimer);
		clearTimeout(tapTimer);
	});

	function tap() {
		void clipboard.copy(version);
		if (adminMode) return;

		clearTimeout(tapTimer);
		taps += 1;
		tapTimer = setTimeout(() => (taps = 0), 2000);

		if (taps >= ADMIN_TAPS) {
			taps = 0;
			form.requestSubmit();
		}
	}

	announceWhen(() => said);
</script>

<SettingsRow
	icon={Info}
	label={m.settings.version.row}
	value={said ?? version}
	chevron={false}
	onclick={tap}
/>

<!-- The seventh tap's request. Only success is acted on: a 404 (not an admin)
	 is swallowed rather than rendered as the error page. -->
<form
	bind:this={form}
	method="POST"
	action="?/enterAdmin"
	hidden
	use:enhance={() =>
		async ({ result, update }) => {
			if (result.type !== 'success') return;
			entered = true;
			enteredTimer = setTimeout(() => (entered = false), 2000);
			await update();
		}}
></form>
