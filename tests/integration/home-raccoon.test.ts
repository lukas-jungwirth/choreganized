/**
 * Home's everyday raccoon is the reader's own draw (→ DECISIONS #232): seeded
 * by the member and the date, so housemates meet their own raccoons and fill
 * their own raccoon albums. Someone opening Home for the first time is waved at
 * by the welcome raccoon first (→ DECISIONS #238).
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { listMembers } from '$lib/server/services/household';
import { getHomeSummary, wakeRaccoon } from '$lib/server/services/home';
import { createTask } from '$lib/server/services/tasks';
import { listSightings, recordSighting } from '$lib/server/services/raccoons';
import { addDays } from '$lib/utils/dates';
import {
	everydayRaccoon,
	MIDNIGHT_RACCOON,
	SURPRISE_VISITORS,
	surpriseVisitor,
	WELCOME_RACCOON
} from '$lib/utils/raccoon';

/**
 * The raccoon an ordinary slot shows: the member's draw, unless one of the
 * surprise visitors took it (1% each, and member ids are random).
 */
const drawn = (today: string, hour: number, seed: string) =>
	surpriseVisitor(today, hour, seed) ?? everydayRaccoon(today, hour, seed);
import { makeHousehold } from '../helpers/db';

const TODAY = '2036-06-18';

/** A Wednesday in Vienna, no special day; 12:00Z is 14:00 there. */
function at(instant: string) {
	vi.setSystemTime(new Date(instant));
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	at('2036-06-18T12:00:00Z');
});
afterEach(() => vi.useRealTimers());

function household(housemates: string[] = []) {
	const { householdId, timezone, members } = makeHousehold({ housemates });
	const context = { timezone, today: TODAY, members: listMembers(householdId), overdue: [] };
	const home = (member: (typeof members)[number]) =>
		getHomeSummary(householdId, { ...context, member });
	/** Opening Home: what the page's load does with the summary. */
	const visit = (member: (typeof members)[number]) => {
		const summary = home(member);
		recordSighting(householdId, member.id, summary.raccoon, TODAY, summary.slot);
		return summary.raccoon;
	};
	return { householdId, members, home, visit };
}

describe("Home's everyday raccoon", () => {
	it('is drawn for each member by their own id', () => {
		const { householdId, members, home } = household(['Mia', 'Jo']);
		for (const member of members) {
			// Met one in the morning, so this afternoon is no first visit.
			recordSighting(householdId, member.id, 'reading', TODAY, `${TODAY}#0`);
			assert.equal(home(member).raccoon, drawn(TODAY, 14, member.id), member.displayName);
		}
	});
});

describe("a member's first visit", () => {
	it('is the welcome raccoon, for the rest of that slot, then the draw', () => {
		const { members, visit } = household();
		const [me] = members;

		assert.equal(visit(me), WELCOME_RACCOON);
		// A reload in the same afternoon still waves.
		at('2036-06-18T14:30:00Z');
		assert.equal(visit(me), WELCOME_RACCOON);
		// The evening is the next slot: the day's own draw.
		at('2036-06-18T16:00:00Z');
		assert.equal(visit(me), drawn(TODAY, 18, me.id));
	});

	it('is each member’s own: a housemate who joins later is welcomed too', () => {
		const { members, visit } = household(['Mia']);
		const [me, mia] = members;
		at('2036-06-18T06:00:00Z');
		visit(me);
		at('2036-06-18T12:00:00Z');
		assert.equal(visit(me), drawn(TODAY, 14, me.id));
		assert.equal(visit(mia), WELCOME_RACCOON);
	});

	it('waves even at night', () => {
		const { members, visit } = household();
		at('2036-06-18T21:00:00Z'); // 23:00 in Vienna
		assert.equal(visit(members[0]), WELCOME_RACCOON);
	});

	it('is nobody’s first visit who has met another raccoon already', () => {
		const { householdId, members, home } = household();
		const [me] = members;
		recordSighting(householdId, me.id, 'sleeping', '2036-06-17', '2036-06-17#n');
		assert.equal(home(me).raccoon, drawn(TODAY, 14, me.id));
	});
});

describe('after midnight', () => {
	it('is the midnight raccoon on some of a member’s nights, and it goes in their album', () => {
		const { householdId, members } = household();
		const [me] = members;
		recordSighting(householdId, me.id, 'reading', TODAY, `${TODAY}#0`);

		const shown: string[] = [];
		let first: string | null = null;
		for (let night = 0; night < 30; night++) {
			const today = addDays('2036-07-01', night);
			at(`${addDays(today, -1)}T22:30:00Z`); // 00:30 in Vienna
			const summary = getHomeSummary(householdId, {
				timezone: 'Europe/Vienna',
				today,
				members: listMembers(householdId),
				overdue: [],
				member: me
			});
			shown.push(summary.raccoon);
			if (summary.raccoon === MIDNIGHT_RACCOON && !first) {
				first = today;
				recordSighting(householdId, me.id, summary.raccoon, today, summary.slot);
				assert.ok(
					listSightings(householdId, me.id).some((seen) => seen.raccoon === MIDNIGHT_RACCOON)
				);
			}
		}
		assert.ok(first, 'met it within a month of late nights');
		assert.ok(shown.includes('sleeping'), 'and not every night');
		assert.deepEqual([...new Set(shown)].sort(), [MIDNIGHT_RACCOON, 'sleeping'].sort());
	});
});

describe('one legendary raccoon a day (→ DECISIONS #359)', () => {
	const HOURS = [8, 14, 20];
	const isVisitor = (name: string) => (SURPRISE_VISITORS as readonly string[]).includes(name);

	/** A June day (Vienna, UTC+2) on which this member's rolls bring these slots a visitor. */
	function dayWith(seed: string, fits: (visits: boolean[]) => boolean) {
		for (let day = 0; day < 200_000; day++) {
			const today = addDays('2036-06-01', day);
			if (today.slice(5, 7) !== '06') continue;
			if (fits(HOURS.map((hour) => surpriseVisitor(today, hour, seed) !== null))) return today;
		}
		throw new Error('no such day');
	}

	/** Opens Home at that household hour and meets whoever is there. */
	function visitor() {
		const { householdId, members } = makeHousehold({ housemates: ['Mia'] });
		const [me, mia] = members;
		recordSighting(householdId, me.id, 'reading', '2036-05-01', '2036-05-01#0');
		const visit = (today: string, hour: number) => {
			at(`${today}T${String(hour - 2).padStart(2, '0')}:00:00Z`);
			const { raccoon, slot } = getHomeSummary(householdId, {
				timezone: 'Europe/Vienna',
				today,
				members: listMembers(householdId),
				overdue: [],
				member: me
			});
			recordSighting(householdId, me.id, raccoon, today, slot);
			return raccoon;
		};
		return { householdId, me, mia, visit };
	}

	it('gives the second surprise visitor’s slot to the everyday raccoon', () => {
		const { me, visit } = visitor();
		const today = dayWith(me.id, ([, afternoon, evening]) => afternoon && evening);

		const first = visit(today, 14);
		assert.ok(isVisitor(first), first);
		assert.equal(visit(today, 15), first, 'a reload in the same slot keeps it');
		assert.equal(visit(today, 20), everydayRaccoon(today, 20, me.id));
	});

	it('still brings the second one to someone who missed the first', () => {
		const { me, visit } = visitor();
		const today = dayWith(me.id, ([, afternoon, evening]) => afternoon && evening);
		assert.equal(visit(today, 20), surpriseVisitor(today, 20, me.id));
	});

	it('counts the midnight raccoon, met in the first hours of the same day', () => {
		const { householdId, me, visit } = visitor();
		const today = dayWith(me.id, ([morning]) => morning);
		const night = `${addDays(today, -1)}#n`;
		recordSighting(householdId, me.id, MIDNIGHT_RACCOON, today, night);
		assert.equal(visit(today, 8), everydayRaccoon(today, 8, me.id));
	});

	it('starts afresh the next day, and is each member’s own', () => {
		const { householdId, me, mia, visit } = visitor();
		const today = dayWith(me.id, ([morning]) => morning);
		const yesterday = addDays(today, -1);
		recordSighting(householdId, me.id, 'halloween', yesterday, `${yesterday}#2`);
		recordSighting(householdId, mia.id, 'thief', today, `${yesterday}#n`);
		assert.equal(visit(today, 8), surpriseVisitor(today, 8, me.id));
	});
});

describe('poking the sleeping raccoon awake (→ DECISIONS #261)', () => {
	const woken = (householdId: string, memberId: string) =>
		listSightings(householdId, memberId).find((seen) => seen.raccoon === 'woken');

	it('puts the woken raccoon in the album, once a night however often it is woken', () => {
		const { householdId, members } = household();
		const [me] = members;
		recordSighting(householdId, me.id, 'reading', TODAY, `${TODAY}#0`);

		at('2036-06-18T21:30:00Z'); // 23:30 in Vienna: asleep
		assert.equal(wakeRaccoon(householdId, me, 'Europe/Vienna', TODAY), true);
		assert.equal(wakeRaccoon(householdId, me, 'Europe/Vienna', TODAY), true);
		at('2036-06-19T01:00:00Z'); // 03:00, the same night
		assert.equal(wakeRaccoon(householdId, me, 'Europe/Vienna', '2036-06-19'), true);
		assert.equal(woken(householdId, me.id)?.seenCount, 1);

		at('2036-06-19T21:30:00Z'); // the next night counts again
		wakeRaccoon(householdId, me, 'Europe/Vienna', '2036-06-19');
		assert.equal(woken(householdId, me.id)?.seenCount, 2);
	});

	it('records nothing while Home shows anyone but the sleeping raccoon', () => {
		const { householdId, members } = household();
		const [me] = members;
		recordSighting(householdId, me.id, 'reading', TODAY, `${TODAY}#0`);

		// The afternoon: an everyday pose, so a hand-made request does nothing.
		assert.equal(wakeRaccoon(householdId, me, 'Europe/Vienna', TODAY), false);

		// Night, but a chore due today: the bell beats sleeping, so there is no one to wake.
		createTask(
			householdId,
			me.id,
			{
				name: 'Bins',
				points: 5,
				recurUnit: 'week',
				recurInterval: 1,
				dueDate: TODAY,
				assigneeMemberId: me.id,
				rotate: false
			},
			TODAY
		);
		at('2036-06-18T21:30:00Z');
		assert.equal(wakeRaccoon(householdId, me, 'Europe/Vienna', TODAY), false);
		assert.equal(woken(householdId, me.id), undefined);
	});
});
