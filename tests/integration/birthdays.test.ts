/**
 * Who hears about whose birthday, and when (→ SPEC §15, services/birthdays.ts).
 *
 * The promises: everyone but the birthday person is told, once; members who
 * share a day share one card and one push, and hear about each other; and a
 * Monday's reminder comes while the shops are still open.
 */
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, it, vi } from 'vitest';
import { catalog } from '$lib/i18n';
import type { Outbox, PayloadFor, SendOptions } from '$lib/server/push';
import { birthdaysFor, sendBirthdayReminders } from '$lib/server/services/birthdays';
import { setAway } from '$lib/server/services/away';
import { db, makeHousehold, tables } from '../helpers/db';

const { sent } = vi.hoisted(() => ({
	sent: [] as { userId: string; payload: PayloadFor; options?: SendOptions }[]
}));

vi.mock('$lib/server/push', async (original) => ({
	...(await original<typeof import('$lib/server/push')>()),
	sendAll: async (outbox: Outbox, options?: SendOptions) => {
		sent.push(...outbox.map((notice) => ({ ...notice, options })));
		return outbox.length;
	}
}));

beforeEach(() => void (sent.length = 0));

const FRIDAY = '2026-12-18';
const SATURDAY = '2026-12-19';
const SUNDAY = '2026-12-20';

/** Owner, Anna, Ben and Clara, with the birthdays given. */
function household(birthdays: Record<string, string>, timezone?: string) {
	const home = makeHousehold({ housemates: ['Anna', 'Ben', 'Clara'], timezone });
	const { householdId, members } = home;
	const memberOf = (name: string) => members.find((member) => member.displayName === name)!;

	const setBirthday = (name: string, birthday: string | null) =>
		db
			.update(tables.members)
			.set({ birthday })
			.where(eq(tables.members.id, memberOf(name).id))
			.run();
	for (const [name, birthday] of Object.entries(birthdays)) setBirthday(name, birthday);

	return {
		householdId,
		memberOf,
		setBirthday,
		cards: (reader: string, today: string) =>
			birthdaysFor(householdId, memberOf(reader).id, home.timezone, today).map((card) => ({
				date: card.date,
				names: card.people.map((person) => person.displayName),
				shared: card.shared
			})),
		/** One sweep: reader → what their phone shows, in English. */
		sweep: async (today: string, now?: Date) => {
			sent.length = 0;
			await sendBirthdayReminders(householdId, home.timezone, today, now);
			return Object.fromEntries(
				sent.map(({ userId, payload }) => [
					members.find((member) => member.userId === userId)!.displayName,
					payload(catalog('en'))
				])
			);
		}
	};
}

describe('the birthday card on Home', () => {
	it('is up the day before and on the day, for everyone but the birthday person', () => {
		const { cards } = household({ Anna: '12-19' });
		const card = [{ date: SATURDAY, names: ['Anna'], shared: false }];

		assert.deepEqual(cards('Owner', '2026-12-17'), []);
		assert.deepEqual(cards('Owner', FRIDAY), card);
		assert.deepEqual(cards('Owner', SATURDAY), card);
		assert.deepEqual(cards('Owner', SUNDAY), []);

		assert.deepEqual(cards('Anna', FRIDAY), []);
		assert.deepEqual(cards('Anna', SATURDAY), []);
	});

	it('is one card for a day two share, and each of the two sees the other', () => {
		const { cards } = household({ Anna: '12-19', Ben: '12-19' });

		assert.deepEqual(cards('Owner', FRIDAY), [
			{ date: SATURDAY, names: ['Anna', 'Ben'], shared: false }
		]);
		assert.deepEqual(cards('Anna', FRIDAY), [{ date: SATURDAY, names: ['Ben'], shared: true }]);
		assert.deepEqual(cards('Ben', FRIDAY), [{ date: SATURDAY, names: ['Anna'], shared: true }]);
	});

	it('is a card per day when one is today and one tomorrow, today first', () => {
		const { cards } = household({ Anna: '12-19', Ben: '12-18' });

		assert.deepEqual(cards('Owner', FRIDAY), [
			{ date: FRIDAY, names: ['Ben'], shared: false },
			{ date: SATURDAY, names: ['Anna'], shared: false }
		]);
	});

	it('comes on Saturday for a Monday, and crosses the turn of the year', () => {
		const { cards } = household({ Anna: '12-21', Ben: '01-01' });

		assert.deepEqual(cards('Owner', FRIDAY), []);
		assert.deepEqual(cards('Owner', SATURDAY), [
			{ date: '2026-12-21', names: ['Anna'], shared: false }
		]);
		assert.deepEqual(cards('Owner', '2026-12-31'), [
			{ date: '2027-01-01', names: ['Ben'], shared: false }
		]);
	});

	it('puts 29 February and 28 February on one card in a year without the 29th', () => {
		const { cards } = household({ Anna: '02-28', Ben: '02-29' });

		assert.deepEqual(cards('Owner', '2026-02-27'), [
			{ date: '2026-02-28', names: ['Anna', 'Ben'], shared: false }
		]);
		// 2028 has one: two days, two cards (the 28th is a Monday).
		assert.deepEqual(
			cards('Owner', '2028-02-28').map((card) => card.names),
			[['Anna'], ['Ben']]
		);
	});

	it('never shows another household’s', () => {
		household({ Anna: '12-19' });
		const other = household({});
		assert.deepEqual(other.cards('Owner', FRIDAY), []);
	});
});

describe('the birthday push', () => {
	it('tells the others once, the day before, and nobody on the day', async () => {
		const { sweep } = household({ Anna: '12-19' });

		const first = await sweep(FRIDAY);
		assert.deepEqual(Object.keys(first).sort(), ['Ben', 'Clara', 'Owner']);
		assert.equal(first.Owner.title, '🎂 Tomorrow is Anna’s birthday');
		assert.equal(first.Owner.body, 'Saturday, December 19');
		assert.equal(first.Owner.url, '/home');

		assert.deepEqual(await sweep(FRIDAY), {}, 'a second tick');
		assert.deepEqual(await sweep(SATURDAY), {}, 'the birthday itself');
	});

	it('is one push for a shared day, and the two hear about each other', async () => {
		const { sweep } = household({ Anna: '12-19', Ben: '12-19' });
		const told = await sweep(FRIDAY);

		assert.equal(sent.length, 4);
		assert.equal(told.Owner.title, '🎂 Tomorrow is Anna and Ben’s birthday');
		assert.equal(told.Anna.title, '🎂 Tomorrow is Ben’s birthday too');
		assert.equal(told.Ben.title, '🎂 Tomorrow is Anna’s birthday too');
	});

	it('announces a birthday added after the morning’s push went out', async () => {
		const { sweep, setBirthday } = household({ Anna: '12-19' });
		await sweep(FRIDAY);

		setBirthday('Ben', '12-19');
		const told = await sweep(FRIDAY);
		assert.deepEqual(Object.keys(told).sort(), ['Anna', 'Clara', 'Owner']);
		// It replaces the earlier one (same tag), so it names both and buzzes again.
		assert.equal(told.Owner.renotify, true);
		assert.equal(told.Owner.title, '🎂 Tomorrow is Anna and Ben’s birthday');
		assert.deepEqual(await sweep(FRIDAY), {});
	});

	it('is gone by midnight, when "tomorrow" stops being true', async () => {
		const ttlAt = async (utc: string) => {
			const { sweep } = household({ Anna: '12-19' });
			await sweep(FRIDAY, new Date(utc));
			return sent[0].options?.ttlSeconds;
		};
		// Vienna is an hour ahead: 08:00, then 22:30.
		assert.equal(await ttlAt('2026-12-18T07:00:00Z'), 12 * 60 * 60);
		assert.equal(await ttlAt('2026-12-18T21:30:00Z'), 90 * 60);
	});

	it('goes out on Saturday for a Monday, saying why', async () => {
		const { sweep } = household({ Anna: '12-21' });
		const told = await sweep(SATURDAY);

		assert.equal(told.Owner.title, '🎂 Monday is Anna’s birthday');
		assert.match(told.Owner.body!, /closed until then/);
		assert.deepEqual(await sweep(SUNDAY), {}, 'not again on Sunday');
	});

	it('catches up on Sunday if the server slept through Saturday', async () => {
		const { sweep } = household({ Anna: '12-21' });
		const told = await sweep(SUNDAY);
		assert.equal(told.Owner.title, '🎂 Tomorrow is Anna’s birthday');
		assert.equal(told.Owner.body, 'Monday, December 21');
	});

	it('is always the day before outside Austria', async () => {
		const { sweep } = household({ Anna: '12-21' }, 'America/New_York');
		assert.deepEqual(await sweep(SATURDAY), {});
		assert.equal((await sweep(SUNDAY)).Owner.title, '🎂 Tomorrow is Anna’s birthday');
	});

	it('stays quiet for whoever switched it off, also once they switch it on again', async () => {
		const { memberOf, sweep, cards } = household({ Anna: '12-19' });
		const notify = (on: boolean) =>
			db
				.update(tables.members)
				.set({ notifyBirthdays: on })
				.where(eq(tables.members.id, memberOf('Ben').id))
				.run();

		notify(false);
		assert.deepEqual(Object.keys(await sweep(FRIDAY)).sort(), ['Clara', 'Owner']);
		assert.equal(cards('Ben', FRIDAY).length, 1, 'the card stays');
		notify(true);
		assert.deepEqual(await sweep(FRIDAY), {});
	});

	it('reaches a member who is away', async () => {
		const { householdId, memberOf, sweep } = household({ Anna: '12-19' });
		setAway(householdId, memberOf('Ben').id, '2026-12-27', FRIDAY);
		assert.ok('Ben' in (await sweep(FRIDAY)));
	});

	it('forgets a birthday that is over, and tells it again next year', async () => {
		const { householdId, sweep } = household({ Anna: '12-19', Ben: '12-28' });
		const rows = () =>
			db
				.select()
				.from(tables.birthdayNotices)
				.where(eq(tables.birthdayNotices.householdId, householdId))
				.all();

		await sweep(FRIDAY);
		assert.equal(rows().length, 3);
		// Ben's reminder, on Christmas Eve, clears Anna's.
		await sweep('2026-12-24');
		assert.ok(rows().every((row) => row.birthdayDate === '2026-12-28'));
		assert.equal(Object.keys(await sweep('2027-12-18')).length, 3);
	});

	it('says it in German as a sentence', () => {
		const { push } = catalog('de');
		const title = (names: string[], shared: boolean, date = SATURDAY) =>
			push.birthday(names, shared, date, date === SATURDAY ? FRIDAY : SATURDAY);
		assert.equal(title(['Anna'], false), '🎂 Anna hat morgen Geburtstag');
		assert.equal(title(['Anna', 'Ben'], false), '🎂 Anna und Ben haben morgen Geburtstag');
		assert.equal(title(['Ben'], true), '🎂 Ben hat morgen auch Geburtstag');
		assert.equal(title(['Anna'], false, '2026-12-21'), '🎂 Anna hat am Montag Geburtstag');
	});
});
