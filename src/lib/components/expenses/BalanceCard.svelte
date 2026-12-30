<!--
	The one thing the tab is for [10a]: are we square? Answered as a sentence,
	the way you would say it — "Elisabeth owes you €24.50", "You owe Marco
	€12.00" — with the amount in the colour of the answer: sage when you are
	owed, terracotta when you owe. A plain card with a quiet check when nobody
	owes you anything, and nothing you owe.

	Built from the payments that would settle the whole house (→ SPEC §11.6):
	- one of them yours: the sentence names them, with one primary action —
	  Mark as paid (owed) or Settle up (owe) — and a gentle Remind when the
	  money is coming to you;
	- several [10a · 2] [10a · 3]: one sentence for the total, then a row per
	  person with Settle up either way, and Remind everyone under them;
	- four or more [10a · 4]: the sentence counts instead of naming, and only the
	  two largest rows show until expanded.
	Payments between the others follow the sentence as a quiet line each
	("Elisabeth also owes Marco €8.40"), still a tap away from being recorded.

	Every Mark as paid / Settle up opens the settle-up sheet [9d] filled in for that
	payment, so a partial payment stays one edit away.

	A guest (→ SPEC §11.15) stands here like anyone else [G3], outlined. They
	have no phone in the app, so Remind never targets them; instead their name
	in a row, or a quiet "Jonas's page" in Remind's place on a one-person card,
	opens their sheet [G5].
-->
<script lang="ts">
	import { applyAction, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { announceWhen } from '$lib/announce.svelte';
	import Bell from '@lucide/svelte/icons/bell';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import AvatarStack from '$lib/components/ui/AvatarStack.svelte';
	import RichText from '$lib/components/ui/RichText.svelte';
	import { messages } from '$lib/i18n';
	import type { ExpensePerson } from '$lib/server/services/expenses';
	import type { Payment } from '$lib/utils/money';

	type Props = {
		/** The reader's balance; positive = owed. */
		balance: number;
		payments: Payment[];
		people: ExpensePerson[];
		me: string;
		currency: string;
		onsettle: (payment: Payment) => void;
		/** A guest's name or avatar was tapped: open their sheet [G5]. */
		onguest?: (personId: string) => void;
	};

	let { balance, payments, people, me, currency, onsettle, onguest }: Props = $props();

	const m = messages();

	/** Rows beyond this many fold away until "Show N more" [10a · 4]. */
	const FOLDED = 2;
	const FOLD_FROM = 4;

	const byId = $derived(new Map(people.map((person) => [person.id, person])));
	const name = (id: string) => (id === me ? null : (byId.get(id)?.name ?? '?'));
	const money = (minor: number) => m.expenses.money(minor, currency);
	const mine = $derived(
		payments
			.filter((payment) => payment.from === me || payment.to === me)
			.sort((a, b) => b.amountMinor - a.amountMinor)
	);
	const others = $derived(payments.filter((payment) => payment.from !== me && payment.to !== me));
	const tone = $derived(
		mine.length === 0 ? 'settled' : balance > 0 ? 'owed' : balance < 0 ? 'owe' : 'settled'
	);
	/** The other end of each of your payments. */
	const counterparts = $derived(
		mine.map((payment) => byId.get(payment.from === me ? payment.to : payment.from))
	);
	const total = $derived(money(Math.abs(balance)));
	const sentence = $derived(
		(tone === 'owed' ? m.expenses.balance.owedBy : m.expenses.balance.youOwe)(
			counterparts.map((person) => person?.name ?? '?'),
			total
		)
	);

	let expanded = $state(false);
	const rows = $derived(mine.length >= FOLD_FROM && !expanded ? mine.slice(0, FOLDED) : mine);

	/** Someone who has left can't hear a nudge; Remind shows only for those who can. */
	const remindable = $derived(
		tone === 'owed' && counterparts.some((person) => person?.memberId != null)
	);
	/** Who the last Remind reached — `everyone` for Remind everyone. */
	let reminded = $state<{ target: string | null; reached: string[] } | null>(null);
	/** A nudge on its way: a second tap would send a second push. */
	let reminding = $state(false);
	const remindedDone = (target: string | null) =>
		reminded !== null && reminded.target === target && reminded.reached.length > 0;
	const remindMissed = $derived(
		reminded !== null && reminded.reached.length === 0
			? m.expenses.balance.remindOff(reminded.target ? name(reminded.target) : null)
			: null
	);
	announceWhen(() => remindMissed ?? (reminded ? m.expenses.balance.reminded : null));
	// Who a nudge was about is only true of the debts it was sent over: once the
	// payments change (a settle-up, a new expense), the card starts fresh.
	$effect(() => {
		void payments;
		reminded = null;
	});

	const lineLabel = (payment: Payment) =>
		m.expenses.balance.lineLabel(name(payment.from), name(payment.to), money(payment.amountMinor));
</script>

{#snippet between(also: boolean)}
	{#each others as payment (`${payment.from}-${payment.to}`)}
		<button
			type="button"
			class="between"
			aria-label={m.expenses.balance.settleLabel(m.expenses.balance.settleUp, lineLabel(payment))}
			onclick={() => onsettle(payment)}
		>
			<RichText
				parts={m.expenses.balance.between(
					name(payment.from) ?? '?',
					name(payment.to) ?? '?',
					money(payment.amountMinor),
					also
				)}
			/>
		</button>
	{/each}
{/snippet}

{#snippet remind(target: string | null, label: string, className: string)}
	<form
		method="POST"
		action="?/remind"
		class="remind-form"
		use:enhance={() => {
			reminding = true;
			return async ({ result }) => {
				reminding = false;
				// A lapsed session redirects to sign-in, an error shows the error page.
				if (result.type !== 'success') return applyAction(result);
				// Nobody owes any more: the card was out of date (a payment recorded on
				// another phone). Redraw it from the ledger rather than blame anyone's
				// notifications.
				if (result.data?.owing === 0) return invalidateAll();
				const reached = result.data?.reminded;
				reminded = { target, reached: Array.isArray(reached) ? reached : [] };
			};
		}}
	>
		{#if target}<input type="hidden" name="personId" value={target} />{/if}
		<button
			type="submit"
			class={className}
			disabled={reminding || remindedDone(target)}
			aria-label={target && !remindedDone(target)
				? m.expenses.balance.remindLabel(name(target) ?? '')
				: undefined}
		>
			{#if remindedDone(target)}
				<Check size={14} strokeWidth={2.6} aria-hidden="true" />
				{m.expenses.balance.reminded}
			{:else}
				<Bell size={14} strokeWidth={2.2} aria-hidden="true" />
				{label}
			{/if}
		</button>
	</form>
{/snippet}

{#if tone === 'settled'}
	<section class="card settled" data-testid="balance-card">
		<span class="check" aria-hidden="true"><Check size={18} strokeWidth={2.2} /></span>
		<div class="settled-text">
			<h2 class="settled-title">{m.expenses.balance.settled}</h2>
			{#if others.length > 0}
				{@render between(false)}
			{:else}
				<p class="settled-detail">{m.expenses.balance.settledDetail}</p>
			{/if}
		</div>
	</section>
{:else}
	<section class="card {tone}" data-testid="balance-card">
		{#if mine.length > 1}
			<span class="stack">
				<AvatarStack
					members={counterparts.map((person, index) => ({
						id: person?.id ?? String(index),
						displayName: person?.name ?? '?',
						color: person?.color ?? 'var(--member-sage)',
						guest: person?.guest
					}))}
					size={24}
					ringColor="var(--card)"
				/>
			</span>
		{/if}
		<h2 class="sentence"><RichText parts={sentence} /></h2>
		{@render between(true)}

		{#if mine.length === 1}
			{@const payment = mine[0]}
			<div class="actions">
				<button
					type="button"
					class="primary"
					aria-label={m.expenses.balance.settleLabel(
						tone === 'owed' ? m.expenses.balance.markPaid : m.expenses.balance.settleUp,
						lineLabel(payment)
					)}
					onclick={() => onsettle(payment)}
				>
					{tone === 'owed' ? m.expenses.balance.markPaid : m.expenses.balance.settleUp}
				</button>
				{#if remindable}
					{@render remind(payment.from, m.expenses.balance.remind, 'soft')}
				{:else if counterparts[0]?.guest && onguest}
					{@const guest = counterparts[0]}
					<button type="button" class="soft" onclick={() => onguest(guest.id)}>
						{m.expenses.guests.page(guest.name)}
					</button>
				{/if}
			</div>
		{:else}
			<ul class="rows">
				{#each rows as payment (`${payment.from}-${payment.to}`)}
					{@const person = byId.get(payment.from === me ? payment.to : payment.from)}
					<li class="row">
						{#if person?.guest && onguest}
							<button type="button" class="row-who" onclick={() => onguest(person.id)}>
								<Avatar name={person.name} color={person.color} guest size={28} />
								<span class="row-name">{person.name}</span>
								<span class="sr-only">{m.expenses.guests.open}</span>
								<ChevronRight size={15} strokeWidth={2.2} aria-hidden="true" />
							</button>
						{:else}
							<Avatar name={person?.name} color={person?.color} guest={person?.guest} size={28} />
							<span class="row-name">{person?.name ?? '?'}</span>
						{/if}
						<span class="row-amount">{money(payment.amountMinor)}</span>
						<button
							type="button"
							class="chip"
							aria-label={m.expenses.balance.settleLabel(
								m.expenses.balance.settleUp,
								lineLabel(payment)
							)}
							onclick={() => onsettle(payment)}
						>
							{m.expenses.balance.settleUp}
						</button>
					</li>
				{/each}
			</ul>
			{#if mine.length >= FOLD_FROM}
				<button
					type="button"
					class="more"
					class:open={expanded}
					aria-expanded={expanded}
					onclick={() => (expanded = !expanded)}
				>
					{expanded
						? m.expenses.balance.showLess
						: m.expenses.balance.showMore(mine.length - FOLDED)}
					<ChevronDown size={15} strokeWidth={2.2} aria-hidden="true" />
				</button>
			{/if}
			{#if remindable}
				{@render remind(null, m.expenses.balance.remindEveryone, 'soft wide')}
			{/if}
		{/if}

		{#if remindMissed}
			<p class="missed">{remindMissed}</p>
		{/if}
	</section>
{/if}

<style>
	.card {
		margin-bottom: 26px;
		padding: 22px 20px 20px;
		border-radius: var(--r-card-lg);
		background: var(--card);
		box-shadow: var(--shadow-card);
	}

	.owed {
		--tone: var(--owed);
		--fill: var(--sage);
		--soft: var(--sage-tint);
		--soft-ink: var(--sage-deep);
	}

	.owe {
		--tone: var(--owe);
		--fill: var(--terracotta);
		--soft: var(--terracotta-tint);
		--soft-ink: var(--terracotta-deep);
	}

	.stack {
		display: flex;
		margin-bottom: 12px;
	}

	.sentence {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--fs-30);
		font-weight: 600;
		line-height: 1.2;
		color: var(--ink);
		text-wrap: pretty;
	}

	.sentence :global(strong) {
		font-weight: 600;
		color: var(--tone);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.between {
		display: block;
		margin-top: 6px;
		padding: 0;
		font-size: var(--fs-16);
		text-align: left;
		color: var(--text-4);
	}

	.between :global(strong) {
		font-weight: 600;
		color: var(--text-2);
		font-variant-numeric: tabular-nums;
	}

	.sentence + .between {
		margin-top: 8px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 18px;
	}

	.actions button,
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		border-radius: var(--r-chip);
		font-weight: 700;
		white-space: nowrap;
	}

	.actions button {
		padding: 8px 15px;
		font-size: var(--fs-16);
	}

	.primary {
		background: var(--fill);
		color: var(--on-sage);
	}

	.soft,
	.chip {
		background: var(--soft);
		color: var(--soft-ink);
	}

	.soft:disabled {
		cursor: default;
	}

	.rows + .remind-form .wide {
		margin-top: 6px;
	}

	.rows {
		margin: 16px 0 0;
		padding: 0;
		list-style: none;
	}

	/* At twice the text size the amount and Settle up no longer fit beside a
	   name: the button wraps under the row rather than push the page sideways. */
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 11px;
		padding: 11px 0;
		border-top: 1px solid var(--divider);
	}

	/* At least a few letters: on a 320px screen the button wraps instead. */
	.row-name {
		flex: 1;
		min-width: 4.5em;
		overflow: hidden;
		font-size: var(--fs-17);
		font-weight: 500;
		color: var(--ink);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* A guest's avatar and name, one button to their sheet [G3]. */
	.row-who {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 0;
		text-align: left;
		color: var(--text-5);
	}

	.row-who .row-name {
		flex: 0 1 auto;
	}

	/* The chevron belongs to the name [G3], closer than the avatar is. */
	.row-who :global(svg) {
		flex: none;
		margin-left: -8px;
	}

	.row-amount {
		flex: none;
		font-size: var(--fs-17);
		font-weight: 700;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}

	.chip {
		flex: none;
		margin-left: 4px;
		padding: 6px 13px;
		font-size: var(--fs-15);
		font-weight: 600;
	}

	/* A quiet text toggle, so it never reads as part of the Remind button under it. */
	.more {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		width: 100%;
		padding: 12px 0 2px;
		border-top: 1px solid var(--divider);
		font-size: var(--fs-15);
		font-weight: 600;
		color: var(--text-4);
	}

	.more :global(svg) {
		transition: transform 0.15s ease;
	}

	.more.open :global(svg) {
		transform: rotate(180deg);
	}

	/* Remind everyone: a real button of its own, set off from the rows above. */
	.wide {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 100%;
		margin-top: 14px;
		padding: 11px 15px;
		border-radius: var(--r-chip);
		font-size: var(--fs-16);
		font-weight: 700;
	}

	.wide:disabled {
		color: var(--text-4);
	}

	.missed {
		margin: 10px 0 0;
		font-size: var(--fs-14);
		color: var(--text-4);
	}

	.settled {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 20px 18px;
	}

	.check {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 50%;
		background: var(--sunken);
		color: var(--text-3);
	}

	.settled-text {
		min-width: 0;
	}

	.settled-title {
		margin: 0;
		font-family: var(--font-display);
		font-size: var(--fs-28);
		font-weight: 600;
		line-height: 1.1;
	}

	.settled-text .between {
		margin-top: 3px;
		font-size: var(--fs-15);
	}

	.settled-detail {
		margin: 3px 0 0;
		font-size: var(--fs-15);
		color: var(--text-4);
	}

	@media (prefers-reduced-motion: reduce) {
		.more :global(svg) {
			transition: none;
		}
	}
</style>
