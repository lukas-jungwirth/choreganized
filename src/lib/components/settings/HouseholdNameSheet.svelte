<!--
	Rename the household [6a] — owner only, which is why the row that opens this
	is a chevron for them and plain text for everyone else. The service checks
	the role again; this sheet is the affordance, not the guard.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import TextField from '$lib/components/ui/TextField.svelte';
	import { sheetSubmit } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import { HOUSEHOLD_NAME_MAX } from '$lib/utils/household';
	import { untrack } from 'svelte';

	type Props = {
		householdName: string;
		onclose: () => void;
	};

	let { householdName, onclose }: Props = $props();

	const m = messages();

	let open = $state(true);
	let name = $state(untrack(() => householdName));
	const submit = sheetSubmit({ said: m.said.saved, onsuccess: () => (open = false) });
</script>

<BottomSheet
	bind:open
	{onclose}
	title={m.settings.householdName.title}
	eyebrow={m.settings.householdName.eyebrow}
>
	<form method="POST" action="?/renameHousehold" use:enhance={submit.enhance}>
		<TextField
			label={m.common.name}
			name="name"
			bind:value={name}
			error={submit.error}
			placeholder={m.settings.householdName.placeholder}
			maxlength={HOUSEHOLD_NAME_MAX}
			autocomplete="off"
			required
		/>

		<p class="note">{m.settings.householdName.note}</p>

		<Button type="submit" disabled={submit.busy || !name.trim()}>{m.common.saveChanges}</Button>
	</form>
</BottomSheet>

<style>
	.note {
		margin: 12px 2px 22px;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text-4);
	}
</style>
