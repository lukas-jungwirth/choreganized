<!--
	All activity [9f] (→ SPEC §11.12): search what it was for, then narrow by
	time, by who paid and by categories (→ `HistoryFilters`: the chips and their
	sheets). The sliders button opens all three together.

	Every filter is in the URL. The search is a GET form carrying the others as
	hidden fields, so it works before JavaScript has loaded; the sheets need it.
	A month or less is grouped by day; anything longer by month, paged by rows.
-->
<script lang="ts">
	import { announceChange } from '$lib/announce.svelte';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import ExpenseRow from '$lib/components/expenses/ExpenseRow.svelte';
	import HistoryFilters from '$lib/components/expenses/HistoryFilters.svelte';
	import ReceiptIcon from '$lib/components/icons/ReceiptIcon.svelte';
	import SubHeader from '$lib/components/shell/SubHeader.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import SearchField from '$lib/components/ui/SearchField.svelte';
	import { messages } from '$lib/i18n';
	import { historyHref, isHistoryFiltered, PAYMENTS_ONLY } from '$lib/utils/expense-history';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const m = messages();
	const h = m.expenses.history;

	let form: HTMLFormElement | undefined = $state();
	let query = $state(untrack(() => data.filters.query));
	let timer: ReturnType<typeof setTimeout> | undefined;

	// Back, forward and "Clear all" change the URL under the field: follow it, so
	// a stale word isn't resubmitted with the next filter. Not while the field
	// has the focus — then the reply to a search sent mid-word would overwrite
	// what has been typed since.
	let field: HTMLElement | undefined = $state();
	$effect(() => {
		const next = data.filters.query;
		untrack(() => {
			if (!field?.contains(document.activeElement)) query = next;
		});
	});

	function onSearch() {
		clearTimeout(timer);
		timer = setTimeout(() => form?.requestSubmit(), 300);
	}

	const names = $derived(Object.fromEntries(data.people.map((person) => [person.id, person.name])));
	const filters = $derived(data.filters);
	const filtered = $derived(isHistoryFiltered(filters));

	// Settle-ups alone are payments; categories without them are expenses.
	const counted = $derived(
		filters.categories.length === 0
			? h.entries(data.count)
			: filters.categories.every((key) => key === PAYMENTS_ONLY)
				? h.payments(data.count)
				: filters.categories.includes(PAYMENTS_ONLY)
					? h.entries(data.count)
					: h.expenses(data.count)
	);

	/** The sliders button's sheet: all three filters at once. */
	let allOpen = $state(false);

	// Typing and tapping a filter change the list, and the focus stays where it is.
	announceChange(() => (data.count === 0 ? h.empty : counted));

	const olderHref = $derived(data.older ? historyHref(filters, data.older) : null);
</script>

<svelte:head>
	<title>{m.common.pageTitle(h.title)}</title>
</svelte:head>

<SubHeader title={h.title} back="/expenses" backLabel={h.back} />

<form
	bind:this={form}
	method="GET"
	class="search-row"
	data-sveltekit-keepfocus
	data-sveltekit-replacestate
	data-sveltekit-noscroll
	aria-label={h.filters}
>
	<div class="search" bind:this={field}>
		<SearchField
			label={h.search}
			placeholder={h.search}
			name="q"
			bind:value={query}
			oninput={onSearch}
		/>
	</div>
	{#if filters.range !== 'all'}<input type="hidden" name="time" value={filters.range} />{/if}
	{#if filters.start}<input type="hidden" name="start" value={filters.start} />{/if}
	{#if filters.end}<input type="hidden" name="end" value={filters.end} />{/if}
	{#if filters.payerId}<input type="hidden" name="payer" value={filters.payerId} />{/if}
	{#each filters.categories as key (key)}<input type="hidden" name="category" value={key} />{/each}
	<button
		type="button"
		class="sliders"
		aria-label={h.allFilters}
		aria-haspopup="dialog"
		onclick={() => (allOpen = true)}
	>
		<SlidersHorizontal size={18} strokeWidth={2} />
	</button>
	<noscript><button type="submit">{m.ui.search}</button></noscript>
</form>

<HistoryFilters
	{filters}
	people={data.people}
	me={data.me}
	today={data.today}
	{counted}
	bind:all={allOpen}
/>

<p class="summary">
	<span>
		{counted}{#if filtered && data.spentMinor > 0}{' · '}<strong
				>{m.expenses.money(data.spentMinor, data.currency)}</strong
			>{/if}
	</span>
	{#if filtered}
		<a href="?" data-sveltekit-replacestate data-sveltekit-noscroll>{h.clearAll}</a>
	{/if}
</p>

{#if data.groups.length === 0 && !data.older}
	<EmptyState title={h.empty}>
		{#snippet icon()}<ReceiptIcon size={38} strokeWidth={1.6} />{/snippet}
		{h.emptyCopy}
	</EmptyState>
{/if}

{#each data.groups as group (group.key)}
	<section>
		{#if data.byDay}
			<h2 class="day">
				<span>{m.date.dayLabel(group.key, data.today)}</span>
				{#if group.spentMinor > 0}
					<span class="day-spent">{m.expenses.money(group.spentMinor, data.currency)}</span>
				{/if}
			</h2>
		{:else}
			<h2 class="month">
				<span class="month-name">{m.date.monthName(group.key, data.today)}</span>
				{#if group.spentMinor > 0}
					<span class="spent">{h.spent(m.expenses.money(group.spentMinor, data.currency))}</span>
				{/if}
			</h2>
		{/if}
		<ul class="clips rows" role="list">
			{#each group.items as item (item.id)}
				<ExpenseRow
					{item}
					me={data.me}
					{names}
					currency={data.currency}
					when={m.date.shortAuto(item.date, data.today)}
					day={data.byDay ? undefined : m.date.shortAuto(item.date, data.today)}
				/>
			{/each}
		</ul>
	</section>
{/each}

{#if olderHref && data.older}
	<a class="older" href={olderHref} data-sveltekit-noscroll data-sveltekit-replacestate>
		{h.loadMore(data.olderCount)}
	</a>
{/if}

<style>
	.search-row {
		display: flex;
		gap: 10px;
		margin-bottom: 12px;
	}

	.search {
		flex: 1;
		min-width: 0;
	}

	.sliders {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 48px;
		border-radius: var(--r-input);
		background: var(--input-surface, var(--card));
		box-shadow: var(--shadow-card);
		color: var(--text-2);
	}

	.sliders:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.summary {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 12px;
		margin: 12px 4px 18px;
		font-size: var(--fs-14);
		color: var(--text-4);
		font-variant-numeric: tabular-nums;
	}

	.summary strong {
		color: var(--ink);
		font-weight: 700;
	}

	.summary a {
		font-weight: 600;
		color: var(--sage-deep);
	}

	.month {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin: 6px 4px 10px;
	}

	.month-name {
		font-family: var(--font-display);
		font-size: var(--fs-22);
		font-weight: 600;
		color: var(--ink);
	}

	.spent {
		font-family: var(--font-body);
		font-size: var(--fs-14);
		font-weight: 500;
		color: var(--text-4);
		font-variant-numeric: tabular-nums;
	}

	.day {
		display: flex;
		justify-content: space-between;
		margin: 6px 4px 8px;
		font-family: var(--font-body);
		font-size: var(--fs-13);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-4);
	}

	.day-spent {
		letter-spacing: 0;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}

	.rows {
		margin: 0 0 20px;
		padding: 0;
		overflow: hidden;
		list-style: none;
		border-radius: var(--r-card);
		background: var(--card);
		box-shadow: var(--shadow-card);
	}

	.older {
		display: block;
		padding: 12px;
		font-size: var(--fs-16);
		font-weight: 600;
		text-align: center;
		color: var(--sage-deep);
	}
</style>
