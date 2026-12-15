/**
 * `npm test` — the day the housemates are reminded of a birthday (→ SPEC §15).
 * What a birthday *is* (`isBirthday`, 29 February) is tested beside the raccoon
 * that read it first, in `raccoon.test.ts`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { BIRTHDAY_LOOKAHEAD_DAYS, birthdayReminderDay } from './birthday.ts';
import { addDays, daysBetween } from './dates.ts';

describe('birthdayReminderDay', () => {
	it('is the day before', () => {
		// A Saturday, so a Friday.
		assert.equal(birthdayReminderDay('2026-12-19', true), '2026-12-18');
		// A Sunday birthday: the shops are open the day before.
		assert.equal(birthdayReminderDay('2026-12-20', true), '2026-12-19');
	});

	it('is the last shopping day when the shops are shut the day before', () => {
		// Monday → Saturday, over the Sunday.
		assert.equal(birthdayReminderDay('2026-12-21', true), '2026-12-19');
		// The Tuesday after Easter → Saturday, over Sunday and Easter Monday.
		assert.equal(birthdayReminderDay('2026-04-07', true), '2026-04-04');
		// The Monday after Christmas 2026 (Friday, Saturday, Sunday) → Thursday.
		assert.equal(birthdayReminderDay('2026-12-28', true), '2026-12-24');
	});

	it('is always the day before where Austria’s shop hours don’t apply', () => {
		assert.equal(birthdayReminderDay('2026-12-21', false), '2026-12-20');
	});

	it('never falls outside the days the service looks ahead', () => {
		for (let date = '2026-01-01'; date < '2040-01-01'; date = addDays(date, 1)) {
			const ahead = daysBetween(birthdayReminderDay(date, true), date);
			assert.ok(ahead >= 1 && ahead <= BIRTHDAY_LOOKAHEAD_DAYS, `${date}: ${ahead}`);
		}
	});
});
