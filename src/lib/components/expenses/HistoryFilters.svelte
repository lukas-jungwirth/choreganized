<!--
	All activity's filters [9f] (→ SPEC §11.12): three chips that each name their
	value, and the sheets behind them. A chip opens its own sheet and a pick applies
	at once: Time and Paid by close on it, Category stays open for the next tick.
	`all` is the sheet with the three together, opened by the page's sliders
	button. A set chip turns sage, and its × clears it.

	A pick is a new address (→ `utils/expense-history` `historyHref`), so the page's
	`load` does the filtering.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import CategoryIcon from '$lib/components/expenses/CategoryIcon.svelte';
	import Avatar from '$lib/components/ui/Avatar.svelte';
	import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import Chip from '$lib/components/ui/Chip.svelte';
	import DateField from '$lib/components/ui/DateField.svelte';
	import { messages } from '$lib/i18n';
	import type { ExpensePerson } from '$lib/server/services/expenses';
	import type { CalendarDate } from '$lib/utils/dates';
	import {
		HISTORY_CATEGORIES,
		HISTORY_RANGES,
		historyHref,
		historyPeriod,
		NO_HISTORY_FILTERS,
		PAYMENTS_ONLY,
		rangeInWords,
		toggleHistoryCategory,
		type HistoryCategory,
		type HistoryFilters
	} from '$lib/utils/expense-history';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LayoutGrid from '@lucide/svelte/icons/layout-grid';
	import Users from '@lucide/svelte/icons/users';
	import X from '@lucide/svelte/icons/x';
	import { untrack, type Snippet } from 'svelte';

	type Props = {
		/** As the address has them. */
		filters: HistoryFilters;
		/** Everyone who can have paid. */
		people: ExpensePerson[];
		/** Which of them is the reader. */
		me: string;
		today: CalendarDate;
		/** How many are left, in words: the button that leads back to them says it. */
		counted: string;
		/** The sheet with all three filters. */
		all?: boolean;
	};

	let { filters, people, me, today, counted, all = $bindable(false) }: Props = $props();

	const m = messages();
	const h = m.expenses.history;

	type Patch = Partial<HistoryFilters>;

	/** Back on the first page: the older months belong to the filters they were loaded for. */
	const hrefFor = (patch: Patch) => historyHref({ ...filters, ...patch });

	function apply(patch: Patch) {
		return goto(hrefFor(patch), { replaceState: true, noScroll: true, keepFocus: true });
	}

	/* ── What each chip says ──────────────────────────────────────────────── */

	const names = $derived(Object.fromEntries(people.map((person) => [person.id, person.name])));
	const others = $derived(people.filter((person) => person.id !== me));
	const myColor = $derived(people.find((person) => person.id === me)?.color);

	const customLabel = $derived(
		h.customRange(
			filters.start && m.date.shortAuto(filters.start, today),
			filters.end && m.date.shortAuto(filters.end, today)
		)
	);

	const timeLabel = $derived(
		filters.range === 'all'
			? h.ranges.all
			: filters.range === 'custom'
				? customLabel
				: filters.range === 'last3Months'
					? h.ranges.last3Months
					: (rangeInWords(filters.range, today, m.date) ?? h.ranges[filters.range])
	);

	const payerLabel = $derived(
		!filters.payerId
			? h.anyPayer
			: h.paidByChip(filters.payerId === me ? null : (names[filters.payerId] ?? null))
	);

	/** CategoryIcon's key: a settle-up has no category, and gets the list's arrows. */
	const iconFor = (key: HistoryCategory) => (key === PAYMENTS_ONLY ? null : key);

	const categoryName = (key: HistoryCategory) =>
		key === PAYMENTS_ONLY ? h.paymentsCategory : m.expenses.categories[key];

	const categoryLabel = $derived(
		filters.categories.length === 0
			? h.allCategories
			: h.categoryChip(categoryName(filters.categories[0]), filters.categories.length - 1)
	);

	/* ── Sheets ───────────────────────────────────────────────────────────── */

	let timeOpen = $state(false);
	let payerOpen = $state(false);
	let categoryOpen = $state(false);

	// "Pick dates" is an option like the presets: choosing it moves the radio
	// there and opens two fields under it, filled with what's set. Time and All
	// filters both show it, so opening either starts from the URL again.
	let picking = $state(false);
	let start = $state('');
	let end = $state('');
	$effect(() => {
		if (!timeOpen && !all) return;
		untrack(() => {
			picking = filters.range === 'custom';
			start = filters.start ?? '';
			end = filters.end ?? '';
		});
	});

	async function pick(patch: Patch, close: () => void) {
		close();
		await apply(patch);
	}

	function applyDates() {
		if (start || end) apply({ range: 'custom', start: start || null, end: end || null });
	}
</script>

{#snippet filterChip(label: string, set: boolean, open: () => void, clear: Patch)}
	<span class="chip" class:on={set}>
		<button type="button" class="open" aria-haspopup="dialog" onclick={open}>
			{label}
			{#if !set}<ChevronDown size={12} strokeWidth={2.4} aria-hidden="true" />{/if}
		</button>
		{#if set}
			<a
				class="clear"
				href={hrefFor(clear)}
				aria-label={h.clear(label)}
				data-sveltekit-keepfocus
				data-sveltekit-replacestate
				data-sveltekit-noscroll
			>
				<X size={14} strokeWidth={2.6} aria-hidden="true" />
			</a>
		{/if}
	</span>
{/snippet}

<div class="chips">
	{@render filterChip(timeLabel, filters.range !== 'all', () => (timeOpen = true), {
		range: 'all',
		start: null,
		end: null
	})}
	{@render filterChip(payerLabel, filters.payerId !== null, () => (payerOpen = true), {
		payerId: null
	})}
	{@render filterChip(categoryLabel, filters.categories.length > 0, () => (categoryOpen = true), {
		categories: []
	})}
</div>

<!-- ── One filter at a time ─────────────────────────────────────────────── -->

{#snippet option(
	selected: boolean,
	label: string,
	onpick: () => void,
	hint?: string,
	lead?: Snippet,
	mark: 'radio' | 'checkbox' = 'radio'
)}
	<button
		type="button"
		role={mark === 'checkbox' ? 'checkbox' : undefined}
		aria-checked={mark === 'checkbox' ? selected : undefined}
		aria-pressed={mark === 'radio' ? selected : undefined}
		class="option"
		onclick={onpick}
	>
		{#if lead}{@render lead()}{/if}
		<span class="option-text">
			<span class="option-label">{label}</span>
			{#if hint}<span class="option-hint">{hint}</span>{/if}
		</span>
		<span class={mark} class:on={selected} aria-hidden="true">
			{#if mark === 'checkbox' && selected}<Check size={15} strokeWidth={3} />{/if}
		</span>
	</button>
{/snippet}

<!-- The Time sheet applies them with a button and closes; All filters as each is set. -->
{#snippet dateFields(live: boolean)}
	<div class="dates">
		<DateField label={h.from} bind:value={start} onchange={live ? applyDates : undefined} />
		<DateField label={h.to} bind:value={end} onchange={live ? applyDates : undefined} />
		{#if !live}
			<Button
				disabled={!start && !end}
				onclick={() =>
					pick(
						{ range: 'custom', start: start || null, end: end || null },
						() => (timeOpen = false)
					)}
			>
				{h.apply}
			</Button>
		{/if}
	</div>
{/snippet}

<BottomSheet bind:open={timeOpen} title={h.time}>
	<div class="options" role="group" aria-label={h.time}>
		{#each HISTORY_RANGES.filter((range) => range !== 'custom') as range (range)}
			{@render option(
				!picking && filters.range === range,
				h.ranges[range],
				() => pick({ range, start: null, end: null }, () => (timeOpen = false)),
				h.rangeHint(rangeInWords(range, today, m.date), historyPeriod(range, today).byDay)
			)}
		{/each}
		{@render option(
			picking,
			h.ranges.custom,
			() => (picking = true),
			filters.range === 'custom' ? customLabel : undefined
		)}
	</div>
	{#if picking}{@render dateFields(false)}{/if}
</BottomSheet>

<BottomSheet bind:open={payerOpen} title={h.paidBy}>
	<div class="options" role="group" aria-label={h.paidBy}>
		{#snippet anyIcon()}
			<span class="option-icon" aria-hidden="true"><Users size={16} strokeWidth={2} /></span>
		{/snippet}
		{@render option(
			filters.payerId === null,
			h.anyPayer,
			() => pick({ payerId: null }, () => (payerOpen = false)),
			undefined,
			anyIcon
		)}
		{#snippet meAvatar()}<Avatar name={names[me]} color={myColor} size={32} />{/snippet}
		{@render option(
			filters.payerId === me,
			h.you,
			() => pick({ payerId: me }, () => (payerOpen = false)),
			undefined,
			meAvatar
		)}
		{#each others as person (person.id)}
			{#snippet avatar()}<Avatar
					name={person.name}
					color={person.color}
					guest={person.guest}
					size={32}
				/>{/snippet}
			{@render option(
				filters.payerId === person.id,
				person.name,
				() => pick({ payerId: person.id }, () => (payerOpen = false)),
				undefined,
				avatar
			)}
		{/each}
	</div>
</BottomSheet>

<!-- Several can be ticked, so each tick applies and the sheet stays open.
     Each row wears the icon its entries have in the list. -->
<BottomSheet bind:open={categoryOpen} title={h.category}>
	<div class="options" role="group" aria-label={h.category}>
		{#snippet allIcon()}
			<span class="option-icon" aria-hidden="true"><LayoutGrid size={16} strokeWidth={2} /></span>
		{/snippet}
		{@render option(
			filters.categories.length === 0,
			h.allCategories,
			() => apply({ categories: [] }),
			undefined,
			allIcon,
			'checkbox'
		)}
		{#each HISTORY_CATEGORIES as key (key)}
			{#snippet icon()}<CategoryIcon category={iconFor(key)} size={32} />{/snippet}
			{@render option(
				filters.categories.includes(key),
				categoryName(key),
				() => apply({ categories: toggleHistoryCategory(filters.categories, key) }),
				undefined,
				icon,
				'checkbox'
			)}
		{/each}
	</div>
	<div class="show">
		<Button onclick={() => (categoryOpen = false)}>{h.show(counted)}</Button>
	</div>
</BottomSheet>

<!-- ── All three at once: each pick applies, the sheet stays for the next ── -->

<BottomSheet bind:open={all} title={h.allFilters}>
	{#snippet action()}
		<button type="button" class="sheet-clear" onclick={() => apply(NO_HISTORY_FILTERS)}
			>{h.clearAll}</button
		>
	{/snippet}
	<h3 class="micro-label group">{h.time}</h3>
	<div class="pills">
		{#each HISTORY_RANGES.filter((range) => range !== 'custom') as range (range)}
			<Chip
				selected={!picking && filters.range === range}
				onclick={() => {
					picking = false;
					apply({ range, start: null, end: null });
				}}
			>
				{h.ranges[range]}
			</Chip>
		{/each}
		<Chip class="dashed" selected={picking} onclick={() => (picking = true)}>
			{filters.range === 'custom' ? customLabel : h.ranges.custom}
		</Chip>
	</div>
	<!-- In place, so the other filters stay in view. -->
	{#if picking}<div class="all-dates">{@render dateFields(true)}</div>{/if}

	<h3 class="micro-label group">{h.paidBy}</h3>
	<div class="pills">
		<Chip selected={filters.payerId === null} onclick={() => apply({ payerId: null })}>
			{h.anyPayer}
		</Chip>
		<Chip selected={filters.payerId === me} color={myColor} onclick={() => apply({ payerId: me })}>
			<Avatar name={names[me]} color={myColor} size={20} />
			{h.you}
		</Chip>
		{#each others as person (person.id)}
			<Chip
				selected={filters.payerId === person.id}
				color={person.color}
				onclick={() => apply({ payerId: person.id })}
			>
				<Avatar name={person.name} color={person.color} guest={person.guest} size={20} />
				{person.name}
			</Chip>
		{/each}
	</div>

	<h3 class="micro-label group">{h.category}</h3>
	<div class="pills">
		<Chip selected={filters.categories.length === 0} onclick={() => apply({ categories: [] })}>
			{h.allCategories}
		</Chip>
		{#each HISTORY_CATEGORIES as key (key)}
			<Chip
				class={key === PAYMENTS_ONLY ? 'dashed' : undefined}
				selected={filters.categories.includes(key)}
				onclick={() => apply({ categories: toggleHistoryCategory(filters.categories, key) })}
			>
				<CategoryIcon category={iconFor(key)} size={15} bare />
				{categoryName(key)}
			</Chip>
		{/each}
	</div>

	<div class="show">
		<Button onclick={() => (all = false)}>{h.show(counted)}</Button>
	</div>
</BottomSheet>

<style>
	/* Wraps rather than scrolls: a scroller clips the focus ring, and three
	   chips naming their values don't fit one line at 390px. */
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.chip {
		display: inline-flex;
		align-items: stretch;
		border: 1.5px solid var(--border);
		border-radius: var(--r-chip);
		background: var(--card);
		color: var(--text-2);
		font-size: var(--fs-15);
		font-weight: 600;
		white-space: nowrap;
	}

	.chip.on {
		border-color: var(--sage);
		background: var(--sage);
		color: var(--on-sage);
	}

	/* The whole chip is the target, not just its words. */
	.open {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-height: 36px;
		padding: 0 12px;
		border-radius: var(--r-chip);
		color: inherit;
	}

	.on .open {
		padding-right: 2px;
	}

	/* 36 × 36: the × gets a thumb-sized target of its own, apart from the label. */
	.clear {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		border-radius: var(--r-chip);
		color: inherit;
	}

	.open:focus-visible,
	.clear:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.options {
		display: flex;
		flex-direction: column;
		margin: -6px 0 0;
	}

	.option {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 0;
		border-bottom: 1px solid var(--divider);
		text-align: left;
		color: var(--ink);
	}

	.option:last-child {
		border-bottom: none;
	}

	.option-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.option-label {
		font-size: var(--fs-17);
		font-weight: 600;
	}

	.option-hint {
		font-size: var(--fs-14);
		color: var(--text-4);
	}

	.option-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--divider);
		color: var(--text-3);
	}

	.radio {
		flex: none;
		width: 22px;
		height: 22px;
		border: 1.5px solid var(--control-border);
		border-radius: 50%;
	}

	.radio.on {
		border: 2px solid var(--sage);
		background: radial-gradient(circle, var(--sage) 0 5px, transparent 5.5px);
	}

	.checkbox {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 22px;
		height: 22px;
		border: 1.5px solid var(--control-border);
		border-radius: 6px;
	}

	.checkbox.on {
		border-color: var(--sage);
		background: var(--sage);
		color: var(--on-sage);
	}

	.dates {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-top: 14px;
	}

	.all-dates {
		margin: -6px 0 20px;
	}

	.all-dates .dates {
		margin-top: 0;
	}

	.group {
		margin: 0 0 10px;
	}

	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 20px;
	}

	.pills :global(.dashed:not(.selected)) {
		border-style: dashed;
	}

	.sheet-clear {
		padding: 6px 0;
		font-size: var(--fs-16);
		font-weight: 600;
		color: var(--sage-deep);
	}

	.show {
		margin-top: 8px;
	}

	.show :global(.button) {
		width: 100%;
	}
</style>
