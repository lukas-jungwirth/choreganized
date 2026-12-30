<!--
	Leave household [6d] — one confirm with three things to say, because leaving
	means something different depending on who you are (→ SPEC §7):

	- **blocked** — the owner, with housemates. Somebody has to be able to manage
		members, so this one doesn't offer a way out; it points at "Make owner".
	- **last** — the only member. There is nothing left to belong to the
		household, so leaving deletes it, and the copy says so plainly rather than
		promising that "your points stay with the household".
	- **leave** — everyone else, with the design's own words.
-->
<script lang="ts">
	import CrownIcon from '$lib/components/icons/CrownIcon.svelte';
	import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
	import { sheetSubmit } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import LogOut from '@lucide/svelte/icons/log-out';

	type Props = {
		householdName: string;
		mode: 'leave' | 'last' | 'blocked';
		/** "You still owe €12.00 — settle up first?" — said, never blocking (→ SPEC §11.13). */
		balanceNote?: string | null;
		/** "Rent and Netflix will stop repeating." (→ SPEC §11.13). */
		seriesNote?: string | null;
		onclose: () => void;
	};

	let { householdName, mode, balanceNote = null, seriesNote = null, onclose }: Props = $props();

	const m = messages();

	// A success is a redirect to onboarding, which the submit follows.
	const submit = sheetSubmit({ said: null, fallback: m.settings.leave.failed });
</script>

{#if mode === 'blocked'}
	<ConfirmModal
		{onclose}
		label={m.settings.leave.label}
		title={m.settings.leave.blockedTitle}
		copy={m.settings.leave.blockedCopy(householdName)}
		tone="calm"
		confirm={m.settings.leave.goToMembers}
		href="/settings/members"
	>
		{#snippet icon()}<CrownIcon size={30} />{/snippet}
	</ConfirmModal>
{:else}
	<!-- `mode` is what this confirm promised. The service only deletes a household
		 when the screen said it would (→ DECISIONS #79). -->
	<ConfirmModal
		{onclose}
		label={m.settings.leave.label}
		title={m.settings.leave.title(householdName)}
		copy={mode === 'last' ? m.settings.leave.lastCopy(householdName) : m.settings.leave.copy}
		confirm={mode === 'last' ? m.settings.leave.deleteAndLeave : m.settings.leave.label}
		action="?/leave"
		fields={{ mode }}
		enhance={submit.enhance}
		busy={submit.busy}
		error={submit.error}
	>
		{#snippet icon()}<LogOut size={28} strokeWidth={1.9} />{/snippet}
		{#if balanceNote && mode === 'leave'}<p class="balance">{balanceNote}</p>{/if}
		{#if seriesNote && mode === 'leave'}<p class="series">{seriesNote}</p>{/if}
	</ConfirmModal>
{/if}

<style>
	.balance {
		margin: -8px 0 16px;
		font-size: var(--fs-16);
		font-weight: 600;
		line-height: 1.45;
		text-align: center;
		color: var(--owe);
	}

	.series {
		margin: -8px 0 16px;
		font-size: var(--fs-15);
		line-height: 1.45;
		text-align: center;
		color: var(--text-3);
	}
</style>
