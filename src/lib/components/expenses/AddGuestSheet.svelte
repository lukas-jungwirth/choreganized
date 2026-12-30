<!--
	Add a guest [G2] (→ SPEC §11.15): a name is all it takes, and the app picks
	the colour. Opened from the split sheet's last row [G1], the payer picker's
	"Someone else…" and Expense settings [G4]; after "Add Jonas" the sheet that
	opened it gets the new person's id, to tick them in or make them the payer.

	Mounted over whichever sheet opened it, and never inside that sheet's form:
	this is a form of its own, and forms don't nest.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import TextField from '$lib/components/ui/TextField.svelte';
	import { sheetSubmit } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import { DISPLAY_NAME_MAX } from '$lib/utils/household';

	type Props = {
		/** The guest exists: their person id. The sheet closes itself after. */
		onadded?: (guestId: string) => void;
		/** Closed, added or not. */
		onclose: () => void;
	};

	let { onadded, onclose }: Props = $props();

	const m = messages();

	let open = $state(true);
	let name = $state('');
	// The page has reloaded by now, so the guest is among the people the opener
	// ticks them into.
	const submit = sheetSubmit({
		said: () => m.said.added(name.trim()),
		onsuccess: ({ guestId }) => {
			if (typeof guestId !== 'string') return;
			onadded?.(guestId);
			open = false;
		}
	});
</script>

<BottomSheet
	bind:open
	{onclose}
	title={m.expenses.guests.addTitle}
	subtitle={m.expenses.guests.addSubtitle}
>
	<form method="POST" action="?/addGuest" use:enhance={submit.enhance}>
		<!-- The sheet opens to type the name: the focus is the point. -->
		<!-- svelte-ignore a11y_autofocus -->
		<TextField
			label={m.expenses.guests.name}
			name="name"
			bind:value={name}
			maxlength={DISPLAY_NAME_MAX}
			autocomplete="off"
			autocapitalize="words"
			autofocus
			required
			error={submit.error}
		/>
		<p class="caption">{m.expenses.guests.addCaption}</p>
		<Button type="submit" disabled={!name.trim() || submit.busy}>
			{m.expenses.guests.addNamed(name.trim())}
		</Button>
	</form>
</BottomSheet>

<style>
	form {
		display: flex;
		flex-direction: column;
		--input-surface: var(--field);
	}

	.caption {
		margin: 8px 4px 18px;
		font-size: var(--fs-14);
		line-height: 1.45;
		color: var(--text-4);
	}
</style>
