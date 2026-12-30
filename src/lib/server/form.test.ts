/** The readers every action uses (→ DECISIONS #410): absent, readable, or refused with a sentence. */
import assert from 'node:assert/strict';
import { isActionFailure, redirect, type RequestEvent } from '@sveltejs/kit';
import { describe, it } from 'vitest';
import { catalog } from '$lib/i18n';
import {
	BadField,
	formAction,
	ID_MAX,
	readDate,
	readId,
	readIds,
	readJson,
	readNumber,
	readOneOf,
	readRows,
	readText
} from './form';

const m = catalog('en');
const FILE = new File(['x'], 'x.txt');

function form(...values: (string | File)[]): FormData {
	const data = new FormData();
	for (const value of values) data.append('f', value);
	return data;
}

/** The sentence a reader refuses with. */
function refusal(read: () => unknown): string {
	try {
		read();
	} catch (cause) {
		assert.ok(cause instanceof BadField, String(cause));
		assert.equal(cause.field, 'f');
		return cause.say(m);
	}
	assert.fail('it was read');
}

describe('readText', () => {
	const read = (...values: (string | File)[]) => readText(form(...values), 'f', { max: 5 });

	it('is null for nothing, and for nothing anybody could see', () => {
		for (const value of ['', '  ', '\u200b\u202e']) assert.equal(read(value), null);
		assert.equal(read(), null);
	});

	it('cleans, and counts what is left', () => {
		assert.equal(read('  a\u0000  b\n'), 'a b');
		assert.equal(read('12345'), '12345');
		assert.equal(
			refusal(() => read('123456')),
			m.errors.keepUnder(5)
		);
		assert.equal(readText(form('a\r\nb'), 'f', { max: 5, lines: true }), 'a\nb');
	});

	it('refuses 50,000 characters before it looks at them, and a file', () => {
		assert.equal(
			refusal(() => read(' '.repeat(50_000))),
			m.errors.keepUnder(5)
		);
		assert.equal(
			refusal(() => read(FILE)),
			m.errors.unreadable
		);
	});

	it('takes the first of a field sent twice', () => assert.equal(read('one', 'two'), 'one'));
});

describe('readId and readIds', () => {
	it('is empty for none, and refuses what no id could be', () => {
		assert.equal(readId(form(), 'f'), '');
		assert.equal(readId(form(' a '), 'f'), 'a');
		assert.equal(
			refusal(() => readId(form('x'.repeat(ID_MAX + 1)), 'f')),
			m.errors.unreadable
		);
	});

	it('reads a field per id or one with commas, each id once', () => {
		assert.deepEqual(readIds(form('a', 'b', 'a', ''), 'f', { max: 9 }), ['a', 'b']);
		assert.deepEqual(readIds(form('a,b,,a'), 'f', { max: 9 }), ['a', 'b']);
		assert.deepEqual(readIds(form(), 'f', { max: 9 }), []);
		for (const bad of [
			form('a', 'b', 'c'),
			form('a,b,c'),
			form(FILE),
			form('x'.repeat(ID_MAX + 1))
		]) {
			refusal(() => readIds(bad, 'f', { max: 2 }));
		}
	});

	it('keeps rows in their place, empty and repeated ones too', () => {
		assert.deepEqual(readRows(form('a', '', 'a'), 'f'), ['a', '', 'a']);
		refusal(() => readRows(form('a', FILE), 'f'));
	});
});

describe('readNumber', () => {
	const read = (value: string, whole = false) =>
		readNumber(form(value), 'f', { min: -1, max: 99, whole });

	it('reads a comma like a point, and nothing as null', () => {
		assert.deepEqual(
			['1,5', '1.5', ' 7 ', '.5', ''].map((v) => read(v)),
			[1.5, 1.5, 7, 0.5, null]
		);
		assert.ok(Object.is(read('-0'), 0));
	});

	it('refuses other notations, and what is out of range', () => {
		for (const value of ['0x10', '1e1', 'NaN', 'Infinity', '1 000', '1,5,5', '100', '-2', '.']) {
			assert.equal(
				refusal(() => read(value)),
				m.errors.numberBetween(-1, 99, false),
				value
			);
		}
		refusal(() => read('1,5', true));
	});
});

describe('readDate', () => {
	const range = { today: '2026-06-15', back: 1, ahead: 1 };
	const read = (value: string, keep?: string) => readDate(form(value), 'f', { ...range, keep });

	it('reads the range and its ends', () => {
		for (const day of ['2026-06-14', '2026-06-16']) assert.equal(read(day), day);
		assert.equal(read(''), null);
	});

	it('refuses a day outside it or on no calendar, and says the range', () => {
		for (const day of ['2026-06-13', '2026-06-17', '2026-02-31', 'today', '99999-01-01']) {
			assert.match(
				refusal(() => read(day)),
				/Jun 14, 2026 .*Jun 16, 2026/,
				day
			);
		}
	});

	it('leaves the one day that is already there', () => {
		assert.equal(read('2020-01-01', '2020-01-01'), '2020-01-01');
		refusal(() => read('2020-01-02', '2020-01-01'));
	});
});

it('readOneOf knows its words, and refuses the rest', () => {
	assert.equal(readOneOf(form('a'), 'f', ['a', 'b']), 'a');
	assert.equal(readOneOf(form(''), 'f', ['a', 'b']), null);
	refusal(() => readOneOf(form('constructor'), 'f', ['a', 'b']));
});

it('readJson gives nothing for what is no JSON, or too much of it', () => {
	assert.deepEqual(readJson(form('[1]'), 'f', { maxChars: 10 }), [1]);
	for (const bad of [form(), form('[1'), form(FILE), form('[1,2,3,4,5,6]')]) {
		assert.equal(readJson(bad, 'f', { maxChars: 10 }), undefined);
	}
});

describe('formAction', () => {
	const event = { locals: { locale: 'de' } } as RequestEvent;

	it('answers an unreadable field with a 400 in the reader’s language, under the key', async () => {
		const answer = await formAction(() => {
			throw new BadField('f');
		}, 'aiError')(event);
		assert.ok(isActionFailure(answer as unknown));
		assert.equal(answer.status, 400);
		assert.deepEqual(answer.data, { aiError: catalog('de').errors.unreadable });
	});

	it('lets everything else through: a redirect, a bug', async () => {
		await assert.rejects(async () => formAction(() => redirect(303, '/'))(event), { status: 303 });
		await assert.rejects(
			async () =>
				formAction(() => {
					throw new TypeError('a bug');
				})(event),
			TypeError
		);
	});
});
