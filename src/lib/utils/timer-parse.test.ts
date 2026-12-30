/**
 * `npm test` — Vitest (→ docs/TESTING.md; born as `node --test` in plan 08).
 *
 * Worth having as tests rather than as a walkthrough: the whole point of the
 * parser is the sentences it must *not* find a timer in, and the only way to
 * see those in a running app is to type each one into a recipe.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import {
	DEFAULT_TIMER_MINUTES,
	MAX_TIMER_SECONDS,
	openingMinutes,
	formatDuration,
	formatOvertime,
	parseStepDuration,
	stepDurations,
	timerHref
} from './timer-parse.ts';

describe('parseStepDuration', () => {
	it('reads the spellings a recipe uses', () => {
		assert.equal(parseStepDuration('Sauté for 8 min'), 480);
		assert.equal(parseStepDuration('Sauté for 8 minutes'), 480);
		assert.equal(parseStepDuration('Sauté for 8 mins'), 480);
		assert.equal(parseStepDuration('Rest 30 seconds'), 30);
		assert.equal(parseStepDuration('Rest 30 secs'), 30);
		assert.equal(parseStepDuration('Chill for 1 h'), 3600);
		assert.equal(parseStepDuration('Chill for 1 hour'), 3600);
		assert.equal(parseStepDuration('Chill for 2 hrs'), 7200);
	});

	it('does not need a space before the unit', () => {
		assert.equal(parseStepDuration('Simmer 20min, stirring'), 1200);
		assert.equal(parseStepDuration('Prove 2h in a warm place'), 7200);
	});

	it('takes the first value of a range', () => {
		assert.equal(parseStepDuration('Sauté 8–10 min'), 480);
		assert.equal(parseStepDuration('Sauté 8-10 minutes'), 480);
		assert.equal(parseStepDuration('Sauté 8 to 10 minutes'), 480);
		assert.equal(parseStepDuration('Bake 25 or 30 min'), 1500);
	});

	it('reads a clock face', () => {
		assert.equal(parseStepDuration('Set a 8:00 timer'), 480);
		assert.equal(parseStepDuration('Steam for 2:30'), 150);
		assert.equal(parseStepDuration('Boil 12:00 exactly'), 720);
	});

	it('takes whichever duration comes first', () => {
		assert.equal(parseStepDuration('Set 8:00, then rest 5 min'), 480);
		assert.equal(parseStepDuration('Bake 20 min (a 20:00 timer)'), 1200);
	});

	it('adds minutes that follow hours immediately', () => {
		assert.equal(parseStepDuration('Braise 1 h 30 min'), 5400);
		assert.equal(parseStepDuration('Braise 1 hour and 30 minutes'), 5400);
	});

	it('keeps two instructions apart', () => {
		// A comma is a second instruction, not the tail of the first.
		assert.equal(parseStepDuration('Chill 1 hour, then bake 30 minutes'), 3600);
		// Minutes take no tail at all — "30" here is a weight.
		assert.equal(parseStepDuration('Simmer 8 min 30 g butter'), 480);
	});

	it('handles decimals written either way', () => {
		assert.equal(parseStepDuration('Rest 1.5 hours'), 5400);
		assert.equal(parseStepDuration('Rest 1,5 h'), 5400);
	});

	it('says nothing when the step is just cooking', () => {
		assert.equal(parseStepDuration('Season well and serve'), null);
		assert.equal(parseStepDuration(''), null);
		// A bare number is never a duration.
		assert.equal(parseStepDuration('Cut into 8 pieces'), null);
		assert.equal(parseStepDuration('Serves 4'), null);
	});

	it('does not mistake an oven for a timer', () => {
		assert.equal(parseStepDuration('Preheat the oven to 200°C'), null);
		assert.equal(parseStepDuration('Bake at 350°F for 25 minutes'), 1500);
	});

	it('does not read a single letter as a unit', () => {
		// `m` and `s` are lengths and typos far more often than durations.
		assert.equal(parseStepDuration('Roll to 5 m'), null);
		assert.equal(parseStepDuration('Add 2 s'), null);
		// …and `h` only counts as its own word.
		assert.equal(parseStepDuration('Mix 3 handfuls of spinach'), null);
	});

	it('is not fooled by a ratio', () => {
		assert.equal(parseStepDuration('Mix 1:1 flour and water'), null);
	});

	it('refuses durations outside a cooking day', () => {
		assert.equal(parseStepDuration('Ferment for 24 hours'), null);
		assert.equal(parseStepDuration('Rest 3 seconds'), null);
		assert.equal(parseStepDuration('Prove for 12 h'), MAX_TIMER_SECONDS);
	});
});

describe('parseStepDuration — German', () => {
	// Before plan 21 every one of these was `null`: "minutes?" matched "Minute"
	// and the word boundary then broke on the "n" of "Minuten".
	it('reads the spellings a German recipe uses', () => {
		assert.equal(parseStepDuration('Die Nudeln 10 Minuten kochen'), 600);
		assert.equal(parseStepDuration('1 Minute ruhen lassen'), 60);
		assert.equal(parseStepDuration('Ca. 5 Min. anbraten'), 300);
		assert.equal(parseStepDuration('1 Stunde gehen lassen'), 3600);
		assert.equal(parseStepDuration('2 Stunden schmoren'), 7200);
		assert.equal(parseStepDuration('1 Std. kühlen'), 3600);
		assert.equal(parseStepDuration('30 Sekunden mixen'), 30);
		assert.equal(parseStepDuration('45 Sek. pürieren'), 45);
	});

	it('reads German ranges and decimals, taking the first value', () => {
		assert.equal(parseStepDuration('5–10 Minuten köcheln'), 300);
		assert.equal(parseStepDuration('8 bis 10 Minuten backen'), 480);
		assert.equal(parseStepDuration('20 oder 25 Min. backen'), 1200);
		assert.equal(parseStepDuration('1,5 Stunden ruhen'), 5400);
	});

	it('adds German minutes that follow hours immediately', () => {
		assert.equal(parseStepDuration('1 Stunde und 30 Minuten schmoren'), 5400);
		assert.equal(parseStepDuration('1 Std. 30 Min. garen'), 5400);
		assert.equal(parseStepDuration('1 Stunde kühlen, dann 30 Minuten backen'), 3600);
	});

	it('does not read words that merely start like a unit', () => {
		assert.equal(parseStepDuration('2 Minzeblätter zupfen'), null);
		assert.equal(parseStepDuration('3 Stangen Lauch putzen'), null);
		assert.equal(parseStepDuration('2 Stück Butter'), null);
		assert.equal(parseStepDuration('Mit 1 Sekt aufgießen'), null);
		assert.equal(parseStepDuration('Den Ofen auf 180 °C vorheizen'), null);
	});
});

describe('parseStepDuration — fractions', () => {
	it('reads a fraction glyph, with or without a whole number before it', () => {
		assert.equal(parseStepDuration('1½ Std. schmoren'), 5400);
		assert.equal(parseStepDuration('1 ½ Stunden ziehen lassen'), 5400);
		assert.equal(parseStepDuration('½ Stunde rasten lassen'), 1800);
		assert.equal(parseStepDuration('¾ hour'), 2700);
	});

	it('lets a timer the model read off "1½ Std." pass the gate', () => {
		assert.deepEqual(stepDurations('1½ Std. schmoren'), [5400]);
	});
});

describe('stepDurations', () => {
	it('lists every stated duration, both ends of a range included', () => {
		assert.deepEqual(stepDurations('8–10 Minuten braten').sort(), [480, 600]);
		assert.deepEqual(stepDurations('Bake 20 min, then rest 5 min').sort(), [1200, 300].sort());
		assert.deepEqual(stepDurations('1 Std. 30 Min. garen, 2:00 ruhen').sort(), [120, 5400].sort());
	});

	it('is empty for a step that names no time — so no timer can be read into it', () => {
		assert.deepEqual(stepDurations('Mit Salz abschmecken'), []);
		assert.deepEqual(stepDurations('Preheat the oven to 200°C'), []);
	});

	it('leaves out what a timer could never be', () => {
		assert.deepEqual(stepDurations('Über Nacht, mindestens 24 Stunden, marinieren'), []);
	});
});

describe('formatDuration', () => {
	it('writes seconds as a clock', () => {
		assert.equal(formatDuration(480), '8:00');
		assert.equal(formatDuration(347), '5:47');
		assert.equal(formatDuration(7), '0:07');
		assert.equal(formatDuration(0), '0:00');
	});

	it('grows an hours column when it needs one', () => {
		assert.equal(formatDuration(3600), '1:00:00');
		assert.equal(formatDuration(5400), '1:30:00');
	});

	it('never counts past zero', () => {
		assert.equal(formatDuration(-3), '0:00');
	});
});

describe('timerHref', () => {
	it('counts the step from one, the way the screen does', () => {
		assert.equal(timerHref('r1', 2), '/cooking/recipes/r1/cook?step=3');
		assert.equal(timerHref('r1', 0), '/cooking/recipes/r1/cook?step=1');
	});

	it('opens cook mode on wherever it left off when no step is named', () => {
		assert.equal(timerHref('r1', null), '/cooking/recipes/r1/cook');
	});

	it('falls back to the week once the recipe is gone', () => {
		// `recipe_id` is ON DELETE set null, and the push's `payloadFor` makes the
		// same fallback — the two have to agree on where a widowed timer points.
		assert.equal(timerHref(null, 4), '/cooking');
		assert.equal(timerHref(null, null), '/cooking');
	});
});

describe('formatOvertime', () => {
	it('reads as a clock past zero, rounded down', () => {
		assert.equal(formatOvertime(0), '−0:00');
		assert.equal(formatOvertime(999), '−0:00');
		assert.equal(formatOvertime(1000), '−0:01');
		assert.equal(formatOvertime(754_000), '−12:34');
		assert.equal(formatOvertime(3_753_000), '−1:02:33');
	});

	it('never goes the wrong way when the clocks disagree', () => {
		assert.equal(formatOvertime(-500), '−0:00');
	});
});

describe('openingMinutes', () => {
	it('counts whole minutes, never none, and falls back when nothing names a time', () => {
		assert.equal(openingMinutes(20 * 60), 20);
		assert.equal(openingMinutes(90), 2);
		assert.equal(openingMinutes(10), 1);
		assert.equal(openingMinutes(null), DEFAULT_TIMER_MINUTES);
	});
});
