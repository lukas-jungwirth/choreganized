/**
 * Housemates' birthdays (→ SPEC §15): a card on Home and one push, both from the
 * day before, or from the last day the shops are open if they are shut then.
 *
 * `utils/birthday.ts` owns the calendar. This file owns who hears about whom:
 * everyone but the birthday person, so a surprise stays one. Two members can
 * share a birthday. The others then get one card and one push naming both, and
 * each of the two hears about the other.
 */
import { and, asc, eq, lt } from 'drizzle-orm';
import { BIRTHDAY_LOOKAHEAD_DAYS, birthdayReminderDay, isBirthdayOn } from '$lib/utils/birthday';
import { addDays, clockIn, type CalendarDate } from '$lib/utils/dates';
import { observesAustrianHolidays } from '$lib/utils/holidays';
import { db } from '../db';
import { birthdayNotices, members } from '../db/schema';
import { DEFAULT_TTL_SECONDS, sendToUser, type PayloadFor } from '../push';

type Roster = ReturnType<typeof rosterOf>;

/** One day's birthdays, as one reader sees them. */
export type BirthdayCard = {
	/** The day it is kept on this year. */
	date: CalendarDate;
	/** Whose it is, in join order. Never the reader, never empty. */
	people: { id: string; displayName: string; color: string }[];
	/** The reader's birthday is the same day. */
	shared: boolean;
};

export type BirthdaySweep = {
	/** Members told, at most once per day of birthdays. */
	notices: number;
	/** Devices that took one. */
	devices: number;
};

/** The birthdays this member's Home shows today, nearest first (→ SPEC §15). */
export function birthdaysFor(
	householdId: string,
	memberId: string,
	timezone: string,
	today: CalendarDate
): BirthdayCard[] {
	const roster = rosterOf(householdId);
	return upcomingDays(roster, timezone, today).flatMap(
		({ date, people }) => cardFor(memberId, date, people) ?? []
	);
}

/**
 * One household's morning sweep, from 08:00 household-local (→ `cron.ts`). There
 * is no push on the birthday itself: the card is enough by then.
 *
 * Being away changes nothing here. Away pauses what the household asks of you,
 * and a birthday is worth knowing about from anywhere.
 *
 * @param today the household-local calendar date
 * @param now the instant `today` was read at, for how long the push may wait
 */
export async function sendBirthdayReminders(
	householdId: string,
	timezone: string,
	today: CalendarDate,
	now: Date = new Date()
): Promise<BirthdaySweep> {
	const roster = rosterOf(householdId);
	const ahead = upcomingDays(roster, timezone, today).filter(({ date }) => date > today);
	if (ahead.length === 0) return { notices: 0, devices: 0 };

	// A birthday that has begun is never announced again. Swept here, the one
	// place that writes the rows, as the closure notices are.
	purgePastNotices(householdId, today);

	const outbox: { userId: string; payload: PayloadFor }[] = [];

	for (const { date, people } of ahead) {
		for (const reader of roster) {
			const card = cardFor(reader.id, date, people);
			if (!card) continue;

			// Claimed before sending, and even when the switch is off: turning it back
			// on at noon shouldn't bring this morning's push. Every pair is claimed,
			// so `filter` and not `some`.
			const news = card.people.filter((person) => claim(householdId, reader.id, person.id, date));
			if (news.length === 0 || !reader.notifyBirthdays) continue;

			outbox.push({ userId: reader.userId, payload: payloadFor(card, timezone, today) });
		}
	}

	// "Tomorrow" is wrong after midnight, so a phone that is off until then gets
	// the card only. `sendToUser` never throws (→ push.ts).
	const ttlSeconds = Math.min(DEFAULT_TTL_SECONDS, secondsLeftToday(timezone, now));
	const delivered = await Promise.all(
		outbox.map(({ userId, payload }) => sendToUser(userId, payload, { ttlSeconds }))
	);

	return {
		notices: outbox.length,
		devices: delivered.reduce((total, count) => total + count, 0)
	};
}

/** Until household midnight; at least the minute the sweep is in. */
function secondsLeftToday(timezone: string, now: Date): number {
	const { hour, minute } = clockIn(timezone, now);
	return (24 * 60 - (hour * 60 + minute)) * 60;
}

function rosterOf(householdId: string) {
	return db
		.select({
			id: members.id,
			userId: members.userId,
			displayName: members.displayName,
			color: members.color,
			birthday: members.birthday,
			notifyBirthdays: members.notifyBirthdays
		})
		.from(members)
		.where(eq(members.householdId, householdId))
		.orderBy(asc(members.joinedAt), asc(members.id))
		.all();
}

/**
 * The days with a birthday whose reminder day has come, today included. By date
 * rather than by person, which is what puts a 29 February birthday together with
 * one on the 28th in the years it is kept there.
 */
function upcomingDays(
	roster: Roster,
	timezone: string,
	today: CalendarDate
): { date: CalendarDate; people: Roster }[] {
	const austrianShops = observesAustrianHolidays(timezone);
	const days: { date: CalendarDate; people: Roster }[] = [];

	for (let offset = 0; offset <= BIRTHDAY_LOOKAHEAD_DAYS; offset++) {
		const date = addDays(today, offset);
		const people = roster.filter((member) => isBirthdayOn(member.birthday, date));
		if (people.length > 0 && birthdayReminderDay(date, austrianShops) <= today) {
			days.push({ date, people });
		}
	}

	return days;
}

/** The day as `memberId` sees it: everybody's birthday but their own, or null. */
function cardFor(memberId: string, date: CalendarDate, people: Roster): BirthdayCard | null {
	const others = people.filter((person) => person.id !== memberId);
	if (others.length === 0) return null;

	return {
		date,
		// Only what the card draws: `birthday` itself never leaves the server.
		people: others.map(({ id, displayName, color }) => ({ id, displayName, color })),
		shared: others.length < people.length
	};
}

/** Take ownership of telling one member about one birthday; false if it is done. */
function claim(
	householdId: string,
	memberId: string,
	celebrantId: string,
	birthdayDate: CalendarDate
): boolean {
	const result = db
		.insert(birthdayNotices)
		.values({ householdId, memberId, celebrantId, birthdayDate })
		.onConflictDoNothing()
		.run();

	return result.changes === 1;
}

function purgePastNotices(householdId: string, today: CalendarDate): void {
	db.delete(birthdayNotices)
		.where(
			and(eq(birthdayNotices.householdId, householdId), lt(birthdayNotices.birthdayDate, today))
		)
		.run();
}

/**
 * The push names everyone whose day it is, not only whoever is news: it replaces
 * an earlier one for the same day (same `tag`), and buzzes again when it does.
 */
function payloadFor(card: BirthdayCard, timezone: string, today: CalendarDate): PayloadFor {
	const { date, people, shared } = card;
	const names = people.map((person) => person.displayName);
	// Sent early because the shops are shut in between, which makes today the last
	// chance. A sweep catching up later in that run has no such thing to say.
	const lastCall =
		date > addDays(today, 1) &&
		today === birthdayReminderDay(date, observesAustrianHolidays(timezone));

	return (m) => ({
		title: m.push.birthday(names, shared, date, today),
		body: m.push.birthdayBody(date, lastCall),
		tag: `birthday-${date}`,
		url: '/home',
		renotify: true
	});
}
