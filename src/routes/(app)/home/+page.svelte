<!--
	Home [8b] — greeting, the one chore that's on you, then whatever else the
	household currently has to say. Every card below the header is conditional: a
	fresh household sees the greeting, the invitation to plan dinner, and two
	zeroes (→ SPEC §2).

	Reading order is urgency: what you can do something about right now first,
	the summaries after it, and what the house has already done last.

	One raccoon, sitting on the first card's top edge right of the greeting
	(→ DECISIONS #213, #216, #219). The server picks it (`utils/raccoon`): your
	birthday, then a special day, then the reminder pose for the first chore on
	you (a bell on the day it's due, an alarm clock once it's late), then asleep after
	23:00, and otherwise an everyday pose that fits the month, a new one each
	morning, afternoon and evening. Poke it six times and it ducks away for a
	few seconds (→ `RaccoonPoke`, DECISIONS #223); poke the sleeping one three
	times and it wakes up for a moment, which counts in the album (#261). In admin mode a tap opens
	the raccoon picker instead (→ `RaccoonPicker`, plan 34). Meeting one puts it
	in your raccoon album, and the album's card under the counts says so until
	you go and look (→ `AlbumCard`, DECISIONS #244).
-->
<script lang="ts">
	import EnablePush from '$lib/components/EnablePush.svelte';
	import HolidayNotice from '$lib/components/HolidayNotice.svelte';
	import InstallPrompt from '$lib/components/InstallPrompt.svelte';
	import ActivityCard from '$lib/components/home/ActivityCard.svelte';
	import AlbumCard from '$lib/components/home/AlbumCard.svelte';
	import BirthdayCard from '$lib/components/home/BirthdayCard.svelte';
	import DinnerCard from '$lib/components/home/DinnerCard.svelte';
	import NextChoreStack from '$lib/components/home/NextChoreStack.svelte';
	import RaccoonPoke from '$lib/components/home/RaccoonPoke.svelte';
	import { raccoonPlacement } from '$lib/components/home/raccoon-placement';
	import StandingsStrip from '$lib/components/home/StandingsStrip.svelte';
	import StatTile from '$lib/components/home/StatTile.svelte';
	import BalanceLine from '$lib/components/home/BalanceLine.svelte';
	import BasketIcon from '$lib/components/icons/BasketIcon.svelte';
	import ChecklistIcon from '$lib/components/icons/ChecklistIcon.svelte';
	import SnoozeSheet from '$lib/components/tasks/SnoozeSheet.svelte';
	import TaskDoneModal from '$lib/components/tasks/TaskDoneModal.svelte';
	import AvatarStack from '$lib/components/ui/AvatarStack.svelte';
	import Banner from '$lib/components/ui/Banner.svelte';
	import RoundButton from '$lib/components/ui/RoundButton.svelte';
	import { MASCOTS } from '$lib/assets/mascot';
	import { messages } from '$lib/i18n';
	import type { NextChore } from '$lib/server/services/home';
	import type { CompletionResult } from '$lib/server/services/tasks';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Bell from '@lucide/svelte/icons/bell';
	import Settings from '@lucide/svelte/icons/settings';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const m = messages();

	// You lead the stack — the design puts whoever is looking first [8b] [4e].
	const stack = $derived([
		data.currentMember,
		...data.members.filter((member) => member.id !== data.currentMember.id)
	]);

	/**
	 * A card about a tab the household turned off goes with it (→ SPEC §14). What
	 * the Tasks tab asks of you (chore cards, banner) the server already left out.
	 */
	const lists = $derived(data.tabs.includes('shopping'));
	const tasks = $derived(data.tabs.includes('tasks'));
	const names = $derived(stack.map((member) => member.displayName).join(', '));

	const tasksLabel = $derived(m.home.stats.tasksDue(data.tasksDueCount));

	/** Home shows its raccoon 136px tall. */
	const RACCOON_HEIGHT = 136;
	/** Placed by its body, not its edge (→ `raccoon-placement`, DECISIONS #224). */
	const placement = $derived(raccoonPlacement(MASCOTS[data.raccoon], RACCOON_HEIGHT));

	/**
	 * Admin mode's raccoon picker, fetched on the first tap: nobody else's Home
	 * carries it (→ plan 34). The server still decides whether a pick applies.
	 */
	let Picker = $state<typeof import('$lib/components/home/RaccoonPicker.svelte').default | null>(
		null
	);

	async function openPicker() {
		Picker = (await import('$lib/components/home/RaccoonPicker.svelte')).default;
	}

	/**
	 * Poking the sleeping raccoon awake puts the woken one in the album (→
	 * DECISIONS #261): a form, so the server decides whether it counts, and the
	 * reload after it brings the album card's "New raccoon!" with it.
	 */
	let wakeForm = $state<HTMLFormElement>();
	const woke: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });

	/** Ticked but not yet confirmed — that card goes quiet before the server agrees. */
	let pendingId = $state<string | null>(null);
	/**
	 * The chore the snooze sheet is about, not a flag: a successful snooze moves
	 * the task out of the card's window, and the sheet has to survive its own
	 * closing animation after the data underneath it has already changed.
	 */
	let snoozing = $state<NextChore | null>(null);
	let done = $state<{ completion: CompletionResult } | null>(null);

	/**
	 * The same handler shape the to-do list gives every check circle [4a], so
	 * ticking a chore off here raises the same celebration it does there.
	 */
	const complete: SubmitFunction = ({ formData }) => {
		pendingId = String(formData.get('id'));

		return async ({ result, update }) => {
			await update({ reset: false });
			pendingId = null;

			if (result.type !== 'success') return;
			const completed = result.data?.completed as typeof done;
			if (completed) done = completed;
		};
	};
</script>

<svelte:head>
	<title>{m.common.pageTitle(m.home.title)}</title>
</svelte:head>

<header style:--raccoon-right="{placement.right}px" style:--raccoon-reach="{placement.reach}px">
	<div class="who">
		<p class="household">{data.household.name}</p>
		<h1>
			{m.home.greeting(data.greeting)},<br /><span class="name"
				>{data.currentMember.displayName}</span
			>
		</h1>
		<!-- The household's faces: a picture of who lives here, not a button, on the
			 page itself (→ DECISIONS #266). Named as one image, since Home is the only
			 screen that says who the housemates are. -->
		<span class="faces" role="img" aria-label={m.home.householdFaces(names)}>
			<AvatarStack members={stack} size={28} />
		</span>
	</div>
	<!-- Home's one way into Settings, whose back chevron [6a] returns here: the
		 corner above the raccoon's ears, the one free spot in the header
		 (→ DECISIONS #266, amending #57, #81 and #214). -->
	<RoundButton href="/settings" class="gear" aria-label={m.home.openSettings}>
		<Settings size={19} strokeWidth={1.9} aria-hidden="true" />
	</RoundButton>
	<RaccoonPoke
		name={data.raccoon}
		height={RACCOON_HEIGHT}
		class="raccoon"
		onpick={data.adminMode ? openPicker : undefined}
		wakesAs={data.raccoon === 'sleeping' ? 'woken' : undefined}
		onwake={() => wakeForm?.requestSubmit()}
	/>
	<form bind:this={wakeForm} method="POST" action="?/woke" use:enhance={woke} hidden></form>
</header>

{#if Picker}
	<Picker current={data.raccoon} today={data.todaysRaccoon} onclose={() => (Picker = null)} />
{/if}

<div class="stack">
	<!-- A housemate's birthday, from the day before until it is over (→ SPEC §15).
		 Above the chores: it is a handful of days a year, and the one thing here
		 that can't be done tomorrow. -->
	{#each data.birthdays as birthday (birthday.date)}
		<BirthdayCard {birthday} today={data.today} />
	{/each}

	<!-- The one thing on this screen you can finish from this screen: one card,
		 or a stack to swipe when more than one chore is on you. -->
	<NextChoreStack
		chores={data.nextChores}
		more={data.moreChores}
		today={data.today}
		{pendingId}
		{complete}
		onsnooze={(chore) => (snoozing = chore)}
	/>

	<!-- Null when every overdue chore is already a card above (→ `getHomeSummary`). -->
	{#if data.overdue}
		{@const overdue = data.overdue}
		<Banner
			title={m.home.overdue.count(overdue.count)}
			detail={m.home.overdue.detail(overdue.oldestName, overdue.mine)}
			action={m.home.overdue.view}
			href="/tasks"
		>
			{#snippet icon()}<Bell size={20} strokeWidth={2} />{/snippet}
		</Banner>
	{/if}

	<!-- A dozen days a year, and only for the three before one: the shops are
		 about to shut and there is still time to do something about it
		 (→ SPEC §3.6). Above the standing prompts below, which have no deadline. -->
	{#if data.holidayNotice}
		<HolidayNotice notice={data.holidayNotice} today={data.today} />
	{/if}

	<!-- Renders nothing unless push is genuinely available and unanswered on this
		 device; asks once, then never again. -->
	<EnablePush variant="prompt" />

	<!-- Same shape: shows only when the browser reports the app is installable and
		 not already installed, and can be dismissed for good. -->
	<InstallPrompt />

	{#if data.tabs.includes('cooking')}
		<DinnerCard dinner={data.dinner} />
	{/if}

	{#if lists || tasks}
		<div class="stats">
			{#if lists}
				<StatTile
					href="/shopping"
					value={data.shoppingCount}
					label={m.home.stats.shopping}
					color="var(--sage)"
				>
					{#snippet icon()}<BasketIcon size={22} strokeWidth={1.8} />{/snippet}
				</StatTile>
			{/if}
			{#if tasks}
				<StatTile
					href="/tasks"
					value={data.tasksDueCount}
					label={tasksLabel}
					color="var(--terracotta)"
				>
					{#snippet icon()}<ChecklistIcon size={22} strokeWidth={1.8} />{/snippet}
				</StatTile>
			{/if}
		</div>
	{/if}

	<AlbumCard album={data.album} />

	{#if data.balance && data.tabs.includes('expenses')}
		<BalanceLine balance={data.balance} />
	{/if}

	{#if tasks && data.standings}
		<StandingsStrip standings={data.standings} members={data.members} />
	{/if}

	<!-- Last: nice to see, never the reason you opened the app. -->
	{#if tasks && data.activity.length > 0}
		<ActivityCard entries={data.activity} />
	{/if}
</div>

{#if snoozing}
	<SnoozeSheet
		task={snoozing}
		today={data.today}
		awayUntil={data.currentMember.awayUntil}
		onclose={() => (snoozing = null)}
	/>
{/if}

{#if done}
	<TaskDoneModal
		completion={done.completion}
		members={data.members}
		currentMemberId={data.currentMember.id}
		onclose={() => (done = null)}
	/>
{/if}

<style>
	/* Greeting and the household's faces on the left; the raccoon owns the right,
	   its flat-cut waist on the first card's top edge so it reads as sitting on
	   it. 182px, not 170: the raccoon (136px, 2px below the header) then starts
	   10px under the gear's bottom edge when the greeting is short. The gap has
	   to come from here, since some poses' art reaches the top of the picture
	   right under the gear (→ DECISIONS #266). */
	header {
		position: relative;
		min-height: 182px;
		padding: 8px 0 20px;
	}

	/* Above the raccoon, in the corner over its ears. */
	header :global(.gear) {
		position: absolute;
		top: 0;
		right: 0;
		z-index: 2;
		color: var(--text-3);
	}

	/* Display names are free text up to 20 characters, so without min-width a
	   long one pushes the whole page sideways; the max keeps the greeting clear
	   of the raccoon — 150px, or as far as this pose reaches (→ DECISIONS #221,
	   #224). */
	.who {
		min-width: 0;
		max-width: calc(100% - max(150px, var(--raccoon-reach) + 6px));
	}

	header :global(.raccoon) {
		position: absolute;
		right: var(--raccoon-right);
		bottom: -2px;
	}

	.faces {
		display: flex;
		width: fit-content;
		margin-top: 14px;
	}

	.household,
	h1 {
		/* "Elisabeth-Charlotte" and "Sonnengasse 12/4/17" have nowhere to break. */
		overflow-wrap: anywhere;
	}

	.household {
		margin: 0 0 6px;
		font-size: var(--fs-13);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--text-5);
	}

	h1 {
		font-size: var(--fs-30);
		line-height: 1.05;
	}

	/* One long word as a name breaks with a hyphen where the language allows it
	   ("Bartholo-mäus"), by `<html lang>`; `anywhere` stays the last resort. The
	   name only: the greeting's own words wrap whole ("Good / afternoon,", not
	   "Good after- / noon,"). */
	.name {
		hyphens: auto;
	}

	/* Above the greeting raccoon, which tucks in behind the first card. */
	.stack {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.stats {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}

	/* One of the two tabs is off: its neighbour takes the row. */
	.stats > :global(:only-child) {
		grid-column: 1 / -1;
	}
</style>
