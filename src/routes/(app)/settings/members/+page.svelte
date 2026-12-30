<!--
	Members [6b] — who lives here, the invite that's live, and a way to add
	someone. The owner gets a ••• per housemate [6c]; everybody else gets the
	same list without it, because any member can invite but only the owner
	changes roles (→ DECISIONS #10).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { announce } from '$lib/announce.svelte';
	import ManageMemberSheet from '$lib/components/settings/ManageMemberSheet.svelte';
	import MemberRow from '$lib/components/settings/MemberRow.svelte';
	import SubHeader from '$lib/components/shell/SubHeader.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormError from '$lib/components/ui/FormError.svelte';
	import RowGroup from '$lib/components/ui/RowGroup.svelte';
	import { messages } from '$lib/i18n';
	import type { MemberProfile } from '$lib/server/services/household';
	import Plus from '@lucide/svelte/icons/plus';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const m = messages();

	/** "Elisabeth still owes €12.00 — settle up first?" for a housemate who isn't square. */
	function balanceNote(memberId: string): string | null {
		const balance = data.balances[memberId] ?? 0;
		if (balance === 0) return null;
		const name = data.roster.find((row) => row.id === memberId)?.displayName ?? '';
		return m.expenses.leaveBalance(
			name,
			balance < 0,
			m.expenses.money(Math.abs(balance), data.currency)
		);
	}

	/** "Rent and Netflix will stop repeating." for a housemate in a recurring expense. */
	function seriesNote(memberId: string): string | null {
		const names = data.series[memberId] ?? [];
		return names.length > 0 ? m.expenses.leaveSeries(names) : null;
	}

	let managing = $state<MemberProfile | null>(null);
	let working = $state(false);

	const inviteState = $derived(
		data.formattedCode
			? m.settings.roster.code(data.formattedCode)
			: m.settings.roster.nobodyCanJoin
	);

	const owner = $derived(data.currentMember.role === 'owner');
	const error = $derived(form && 'error' in form ? form.error : undefined);
</script>

<svelte:head>
	<title>{m.common.pageTitle(m.settings.roster.title)}</title>
</svelte:head>

<SubHeader
	title={m.settings.roster.title}
	subtitle={data.household.name}
	back="/settings"
	backLabel={m.settings.roster.back}
/>

<RowGroup list>
	{#each data.roster as member (member.id)}
		<MemberRow
			{member}
			you={member.id === data.currentMember.id}
			manageable={owner && member.id !== data.currentMember.id}
			today={data.today}
			onmanage={() => (managing = member)}
		/>
	{/each}
</RowGroup>

<!-- The pending-invite row [6b]. Anyone can read the code and pass it on; only
	 the owner can retire it or mint a new one (→ DECISIONS #10). -->
<div class="invite">
	<RowGroup>
		<div class="pending">
			<Avatar empty size={40}><Plus size={16} strokeWidth={2} /></Avatar>
			<div class="what">
				<p class="title">
					{data.formattedCode ? m.settings.roster.pendingInvite : m.settings.roster.noInvite}
				</p>
				<p class="detail">{inviteState}</p>
			</div>

			{#if owner}
				<form
					method="POST"
					action={data.inviteCode ? '?/revokeInvite' : '?/newInvite'}
					use:enhance={() => {
						working = true;
						return async ({ result, update }) => {
							await update({ reset: false });
							// The code itself, or that there is none any more.
							if (result.type === 'success') announce(inviteState);
							working = false;
						};
					}}
				>
					<button type="submit" class="link" class:danger={data.inviteCode} disabled={working}>
						{data.inviteCode ? m.settings.roster.revoke : m.settings.roster.newCode}
					</button>
				</form>
			{/if}
		</div>
	</RowGroup>
</div>

<FormError message={error} margin="0 4px 16px" />

<!-- The invite screen is [5d], reached from onboarding and from here; `from`
	 tells it to close with "Done" rather than go on to the install step (→ DECISIONS #28). -->
<Button href="/onboarding/invite?from=members">
	<Plus size={18} strokeWidth={2.2} />{m.settings.roster.invite}
</Button>

<p class="help">
	{owner ? m.settings.roster.helpOwner : m.settings.roster.helpMember}
</p>

{#if managing}
	{@const member = managing}
	<ManageMemberSheet
		{member}
		points={data.points[member.id] ?? 0}
		today={data.today}
		balanceNote={balanceNote(member.id)}
		seriesNote={seriesNote(member.id)}
		linksNote={data.guestLinks.length > 0 ? m.settings.manage.guestLinks(data.guestLinks) : null}
		onclose={() => (managing = null)}
	/>
{/if}

<style>
	.invite {
		margin: 16px 0 20px;
	}

	.pending {
		display: flex;
		align-items: center;
		gap: 13px;
		padding: 14px 16px;
	}

	.what {
		flex: 1;
		min-width: 0;
	}

	.title {
		margin: 0;
		font-size: var(--fs-17);
		font-weight: 600;
		color: var(--text-4);
	}

	.detail {
		margin: 1px 0 0;
		font-size: var(--fs-14);
		color: var(--text-disabled);
		/* The code is the point of this row — keep it readable at 390px. */
		letter-spacing: 0.02em;
	}

	.link {
		flex: none;
		padding: 6px 2px;
		font-size: var(--fs-14);
		font-weight: 700;
		color: var(--sage);
	}

	.link.danger {
		color: var(--danger);
	}

	.link:disabled {
		opacity: 0.55;
		cursor: default;
	}

	.help {
		margin: 16px 0 0;
		padding: 0 6px;
		font-size: var(--fs-14);
		line-height: 1.5;
		color: var(--text-5);
	}
</style>
