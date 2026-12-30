/**
 * Guessing invite codes (→ DECISIONS #394): through every door a code can be tried at,
 * failed tries run out, and running out is per address, so nobody else notices.
 */
import assert from 'node:assert/strict';
import { isRedirect } from '@sveltejs/kit';
import { describe, it } from 'vitest';
import { MEMBER_COLORS } from '$lib/member-colors';
import * as join from '../../src/routes/onboarding/join/+page.server';
import * as landing from '../../src/routes/j/[code]/+page.server';
import { insertUser, makeHousehold } from '../helpers/db';

type Event = { code: string; from: string; user?: string };

/** What a visitor gets: a page's data, a failed form, or where they are sent. */
type Answer = { status?: number; location?: string } & Record<string, unknown>;

const at =
	(run: (event: never) => unknown) =>
	async ({ code, from, user }: Event): Promise<Answer> => {
		const body = new FormData();
		for (const [key, value] of Object.entries({
			code,
			displayName: 'Eve',
			color: MEMBER_COLORS[1].value
		})) {
			body.set(key, value);
		}
		const url = new URL(`http://localhost/onboarding/join?code=${code}`);
		try {
			const answer = (await run({
				params: { code },
				url,
				request: new Request(url, { method: 'POST', body }),
				cookies: { get: () => undefined, set: () => {}, delete: () => {} },
				locals: { user: user ? { id: user } : null, member: null, locale: 'en' },
				getClientAddress: () => from
			} as never)) as { status?: number; data?: object };
			return { ...answer, ...answer.data };
		} catch (thrown) {
			if (isRedirect(thrown)) return { status: thrown.status, location: thrown.location };
			throw thrown;
		}
	};

const doors = {
	'the invite link': at(landing.load as never),
	'accepting on it': at(landing.actions.default as never),
	'the join screen’s address': at(join.load as never),
	'typing a code': at(join.actions.verify as never),
	'joining with a code': at(join.actions.join as never)
};

const wrong = (n: number) =>
	`ZZ${String(n).padStart(4, '0').replace(/0/g, 'A').replace(/1/g, 'B')}`;

/** Whether an answer gave away that the code is somebody's. */
const found = (answer: Answer) =>
	Boolean(answer.preview) || /code=|notifications/.test(answer.location ?? '');

describe('guessing invite codes', () => {
	const guessed = [
		'the invite link',
		'the join screen’s address',
		'typing a code',
		'joining with a code'
	] as const;
	for (const [at, door] of guessed.entries()) {
		it(`runs out at ${door}, for that address only`, async () => {
			const { inviteCode } = makeHousehold();
			const from = `203.0.113.${at}`;
			const user = insertUser('Eve');

			for (let n = 0; n < 200; n++) await doors[door]({ code: wrong(n), from, user });
			for (const [name, open] of Object.entries(doors)) {
				const answer = await open({ code: inviteCode, from, user: insertUser() });
				assert.ok(!found(answer), `${name} still answers: ${JSON.stringify(answer)}`);
			}

			const other = await doors[door]({ code: inviteCode, from: `198.51.100.${at}`, user });
			assert.ok(found(other), JSON.stringify(other));
		});
	}
});
