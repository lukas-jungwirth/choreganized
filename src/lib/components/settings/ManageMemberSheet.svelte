<!--
	Manage a housemate [6c] — the owner's two decisions about someone else, each
	behind its own confirm because neither can be taken back with a tap:
	"Make owner" hands over every permission this sheet is gated on, and
	"Remove" ends their access.

	Both confirms are raised from *inside* this sheet, which is the composition
	BottomSheet and ConfirmModal were built around (→ DECISIONS #36).
-->
<script lang="ts">
	import CrownIcon from '$lib/components/icons/CrownIcon.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
	import RowGroup from '$lib/components/ui/RowGroup.svelte';
	import { sheetSubmit } from '$lib/form-submit.svelte';
	import { messages } from '$lib/i18n';
	import type { MemberProfile } from '$lib/server/services/household';
	import type { CalendarDate } from '$lib/utils/dates';
	import UserRoundX from '@lucide/svelte/icons/user-round-x';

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
	/** The question on screen. */
	let asking = $state<'owner' | 'remove' | null>(null);

	const joined = $derived(m.date.shortAuto(member.joined, today));

	/**
	 * [6c] writes "210 pts" flat, but points here are this month's — the same
	 * number the points board shows (→ DECISIONS #9) — so the line says which month it
	 * is talking about.
	 */
	const meta = $derived(m.settings.manage.meta(joined, points));

	/** Both actions retire this sheet: the row it belongs to is about to change. */
	const submit = sheetSubmit({
		said: () => (asking === 'remove' ? m.said.removed(member.displayName) : m.said.saved),
		fallback: m.settings.manage.failed,
		onsuccess: () => {
			asking = null;
			open = false;
		}
	});

	function ask(question: 'owner' | 'remove') {
		submit.clear();
		asking = question;
	}
</script>

<BottomSheet bind:open {onclose} title={member.displayName} subtitle={meta}>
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

	{#if asking === 'remove'}
		<ConfirmModal
			onclose={() => (asking = null)}
			label={m.settings.manage.removeLabel}
			title={m.settings.manage.removeConfirm(member.displayName)}
			copy={m.settings.manage.removeCopy}
			confirm={m.settings.manage.remove}
			action="?/remove"
			fields={{ memberId: member.id }}
			enhance={submit.enhance}
			busy={submit.busy}
			error={submit.error}
		>
			{#snippet icon()}<UserRoundX size={26} strokeWidth={1.9} />{/snippet}
			{#if balanceNote}<p class="balance">{balanceNote}</p>{/if}
			{#if seriesNote}<p class="note">{seriesNote}</p>{/if}
			{#if linksNote}<p class="note">{linksNote}</p>{/if}
		</ConfirmModal>
	{:else if asking === 'owner'}
		<ConfirmModal
			onclose={() => (asking = null)}
			label={m.settings.manage.makeOwner}
			title={m.settings.manage.ownerConfirm(member.displayName)}
			copy={m.settings.manage.ownerCopy}
			tone="calm"
			confirm={m.settings.manage.makeOwner}
			action="?/makeOwner"
			fields={{ memberId: member.id }}
			enhance={submit.enhance}
			busy={submit.busy}
			error={submit.error}
		>
			{#snippet icon()}<CrownIcon size={28} />{/snippet}
		</ConfirmModal>
	{/if}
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

	.note {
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

	/* [6c] draws the sheet's Cancel as a filled row of its own. */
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
</style>
