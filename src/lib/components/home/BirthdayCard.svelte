<!--
	A housemate's birthday on Home (→ SPEC §15): plain from the day before, dressed
	up on the day with a party hat on every face and confetti along the top. One
	card per day, however many people share it, and never about the reader.

	It only tells you something, so there is nothing to tap and nothing to dismiss;
	it is gone the day after. Built to design/sketches/birthday-reminders.html.
-->
<script lang="ts">
	import AvatarStack from '$lib/components/ui/AvatarStack.svelte';
	import Card from '$lib/components/ui/Card.svelte';
	import { messages } from '$lib/i18n';
	import type { BirthdayCard } from '$lib/server/services/birthdays';
	import type { CalendarDate } from '$lib/utils/dates';

	type Props = {
		birthday: BirthdayCard;
		/** The household's today. */
		today: CalendarDate;
	};

	let { birthday, today }: Props = $props();

	const m = messages();

	const isToday = $derived(birthday.date === today);
	const names = $derived(birthday.people.map((person) => person.displayName));

	/** Faces drawn before the rest is counted in a "+N" disc. */
	const FACES = 3;

	/** Along the top edge, clear of the words: x, y, colour, turn. */
	const CONFETTI = [
		[92, 8, 'var(--gold)', 20],
		[336, 14, 'var(--terracotta)', -30],
		[312, 22, 'var(--sage)', 40],
		[262, 9, 'var(--member-blue)', 15],
		[206, 12, 'var(--member-plum)', -20],
		[150, 8, 'var(--sage)', 50],
		[12, 12, 'var(--member-blue)', -40],
		[290, 12, 'var(--member-amber)', 80]
	] as const;
</script>

<Card>
	<div class="birthday" class:today={isToday}>
		{#if isToday}
			<svg class="confetti" width="346" height="32" viewBox="0 0 346 32" aria-hidden="true">
				{#each CONFETTI as [x, y, color, turn] (x)}
					<rect
						x={x - 4}
						y={y - 2}
						width="8"
						height="4"
						rx="1.5"
						fill={color}
						transform="rotate({turn} {x} {y})"
					/>
				{/each}
			</svg>
		{/if}

		<AvatarStack
			members={birthday.people}
			size={birthday.people.length > 2 ? 44 : 52}
			ringColor={isToday ? 'var(--terracotta-tint)' : 'var(--card)'}
			hats={isToday}
			max={FACES}
		/>

		<div class="text">
			<p class="eyebrow">{m.birthday.when(birthday.date, today)}</p>
			<h2>{m.birthday.title(names, birthday.shared)}</h2>
			<p class="detail">
				{birthday.shared ? m.birthday.shared : m.birthday.date(birthday.date)}
			</p>
		</div>
	</div>
</Card>

<style>
	/* Wraps, so at a large text size the words move under the faces instead of
	   breaking inside a name beside them. */
	.birthday {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 16px;
		padding: 18px;
		border-radius: var(--r-card-lg);
		overflow: hidden;
	}

	/* The extra room at the top is the hats'. */
	.today {
		padding: 24px 18px 20px;
		background: var(--terracotta-tint);
	}

	.confetti {
		position: absolute;
		top: 0;
		right: 0;
	}

	.text {
		position: relative;
		flex: 1 1 calc(var(--fs-20) * 8);
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.eyebrow {
		margin: 0 0 4px;
		font-size: var(--fs-12);
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--terracotta);
	}

	h2 {
		margin: 0;
		font-size: var(--fs-20);
		line-height: 1.15;
	}

	.detail {
		margin: 4px 0 0;
		font-size: var(--fs-14);
		color: var(--text-4);
	}

	.today .eyebrow,
	.today .detail {
		color: var(--terracotta-deep);
	}
</style>
