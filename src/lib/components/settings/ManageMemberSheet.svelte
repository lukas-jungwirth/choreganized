<!--
	Manage a housemate [6c] — the owner's two decisions about someone else, each
	behind its own confirm because neither can be taken back with a tap:
	"Make owner" hands over every permission this sheet is gated on, and
	"Remove" ends their access.

	Both confirms are raised from *inside* this sheet, which is the composition
	BottomSheet and CenterModal were built around (→ DECISIONS #36).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import CrownIcon from '$lib/components/icons/CrownIcon.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import CenterModal from '$lib/components/ui/CenterModal.svelte';
	import RowGroup from '$lib/components/ui/RowGroup.svelte';
	import { messages } from '$lib/i18n';
	import type { MemberProfile } from '$lib/server/services/household';
	import type { CalendarDate } from '$lib/utils/dates';
	import UserRoundX from '@lucide/svelte/icons/user-round-x';
	import type { SubmitFunction } from '@sveltejs/kit';

	type Props = {
		member: MemberProfile;
		/** Their points this household-local month — the leaderboard's number. */
		points: number;
		today: CalendarDate;
		/** What removing them would leave on the ledger, if anything (→ SPEC §11.13). */
		balanceNote?: string | null;
		/** "Rent and Netflix will stop repeating." — their series end with them (→ SPEC §11.13). */
		seriesNote?: string | null;
		/** Which guests' links the removal closes (→ SPEC §11.13). */
		linksNote?: string | null;
		onclose: () => void;
	};

	let {
		member,
		points,
		today,
		balanceNote = null,
		seriesNote = null,
		linksNote = null,
		onclose
	}: Props = $props();

	const m = messages();

	let open = $state(true);
	/** Which question is being asked; `confirmOpen` is whether it's on screen. */
	let confirming = $state<'owner' | 'remove'>('owner');
	let confirmOpen = $state(false);
	let submitting = $state(false);
	let error = $state<string | undefined>();

	function ask(question: 'owner' | 'remove') {
		confirming = question;
		error = undefined;
		confirmOpen = true;
	}

	$effect(() => {
		if (!open) onclose();
	});

	const joined = $derived(m.date.shortAuto(member.joined, today));

	/**
	 * [6c] writes "210 pts" flat, but points here are this month's — the same
	 * number the podium shows (→ DECISIONS #9) — so the line says which month it
	 * is talking about.
	 */
	const meta = $derived(m.settings.manage.meta(joined, points));

	/** Both actions retire this sheet: the row it belongs to is about to change. */
	const closeOnSuccess: SubmitFunction = () => {
		submitting = true;
		error = undefined;
		return async ({ result, update }) => {
			await update({ reset: false });
			submitting = false;
			// A refusal keeps the question on screen with the reason under it.
			if (result.type === 'failure') {
				error =
					typeof result.data?.error === 'string' ? result.data.error : m.settings.manage.failed;
				return;
			}
			if (result.type === 'success') {
				confirmOpen = false;
				open = false;
			}
		};
	};
</script>

<BottomSheet bind:open title={member.displayName} subtitle={meta}>
	{#snippet lead()}
		<Avatar name={member.displayName} color={member.color} size={52} />
	{/snippet}

	<RowGroup surface="sunken">
		<button type="button" class="item" onclick={() => ask('owner')}>
			<span class="glyph" aria-hidden="true"><CrownIcon size={20} /></span>
			<span class="what">
				<span class="title">{m.settings.manage.makeOwner}</span>
				<span class="detail">{m.settings.manage.makeOwnerDetail}</span>
			</span>
		</button>

		<button type="button" class="item danger" onclick={() => ask('remove')}>
			<span class="glyph" aria-hidden="true"><UserRoundX size={20} strokeWidth={1.7} /></span>
			<span class="what">
				<span class="title">{m.settings.manage.remove}</span>
				<span class="detail">{m.settings.manage.removeDetail}</span>
			</span>
		</button>
	</RowGroup>

	<button type="button" class="cancel" onclick={() => (open = false)}>{m.common.cancel}</button>

	<CenterModal
		bind:open={confirmOpen}
		label={confirming === 'remove' ? m.settings.manage.removeLabel : m.settings.manage.makeOwner}
		dismissible={false}
	>
		{#if confirming === 'remove'}
			<div class="well" aria-hidden="true"><UserRoundX size={26} strokeWidth={1.9} /></div>
			<h3>{m.settings.manage.removeConfirm(member.displayName)}</h3>
			<p class="copy">{m.settings.manage.removeCopy}</p>
			{#if balanceNote}<p class="balance">{balanceNote}</p>{/if}
			{#if seriesNote}<p class="series">{seriesNote}</p>{/if}
			{#if linksNote}<p class="series">{linksNote}</p>{/if}
		{:else}
			<div class="well calm" aria-hidden="true"><CrownIcon size={28} /></div>
			<h3>{m.settings.manage.ownerConfirm(member.displayName)}</h3>
			<p class="copy">{m.settings.manage.ownerCopy}</p>
		{/if}

		{#if error}<p class="error">{error}</p>{/if}

		<form
			method="POST"
			action={confirming === 'remove' ? '?/remove' : '?/makeOwner'}
			use:enhance={closeOnSuccess}
		>
			<input type="hidden" name="memberId" value={member.id} />
			<Button
				type="submit"
				variant={confirming === 'remove' ? 'danger' : 'primary'}
				disabled={submitting}
			>
				{confirming === 'remove' ? m.settings.manage.remove : m.settings.manage.makeOwner}
			</Button>
		</form>

		<button type="button" class="plain-cancel" onclick={() => (confirmOpen = false)}>
			{m.common.cancel}
		</button>
	</CenterModal>
</BottomSheet>

<style>
	.balance {
		margin: -6px 0 16px;
		font-size: var(--fs-16);
		font-weight: 600;
		line-height: 1.45;
		text-align: center;
		color: var(--owe);
	}

	.series {
		margin: -6px 0 16px;
		font-size: var(--fs-15);
		line-height: 1.45;
		text-align: center;
		color: var(--text-3);
	}

	/* The rows of [6c]'s sunken block; `RowGroup surface="sunken"` is the block. */
	.item {
		display: flex;
		align-items: center;
		gap: 13px;
		width: 100%;
		padding: 16px;
		text-align: left;
		color: var(--text-2);
	}

	.item:active {
		background: var(--sunken-2);
	}

	.glyph {
		display: flex;
		flex: none;
		color: var(--text-3);
	}

	.what {
		flex: 1;
		min-width: 0;
	}

	.title {
		display: block;
		font-size: var(--fs-17);
		font-weight: 600;
	}

	.detail {
		display: block;
		margin-top: 1px;
		font-size: var(--fs-14);
		color: var(--text-4);
	}

	.danger .glyph,
	.danger .title {
		color: var(--danger);
	}

	.danger .detail {
		color: var(--danger-soft);
	}

	/* [6c] draws the sheet's Cancel as a filled row of its own… */
	.cancel {
		width: 100%;
		margin-top: 14px;
		padding: 15px;
		border-radius: var(--r-input);
		background: var(--field);
		font-size: var(--fs-17);
		font-weight: 700;
		color: var(--text-2);
	}

	/* …while a confirm's is the quiet text link every other confirm uses. */
	.plain-cancel {
		width: 100%;
		padding: 13px;
		font-size: var(--fs-17);
		font-weight: 700;
		color: var(--text-2);
	}

	.well {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 60px;
		height: 60px;
		margin: 0 auto 18px;
		border-radius: 50%;
		background: var(--danger-tint);
		color: var(--danger);
	}

	.well.calm {
		background: var(--sage-tint);
		color: var(--sage);
	}

	h3 {
		margin-bottom: 10px;
		font-size: var(--fs-24);
		overflow-wrap: anywhere;
	}

	.copy {
		margin: 0 0 24px;
		font-size: var(--fs-16);
		line-height: 1.5;
		color: var(--text-4);
	}

	.error {
		margin: -14px 0 20px;
		font-size: var(--fs-15);
		color: var(--danger-deep);
	}
</style>
