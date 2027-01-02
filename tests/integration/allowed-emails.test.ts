/**
 * `ALLOWED_EMAILS` at every way in (→ allowed-emails.ts, DECISIONS #399): the
 * mailed code, Google, and a session somebody already had. Better Auth and the
 * request hook are the real ones; only the mail and Google's two answers are faked.
 */
import assert from 'node:assert/strict';
import type { RequestEvent } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, it, vi } from 'vitest';
import type { MailMessage } from '$lib/server/mail';
import { db, migrateOnce, tables } from '../helpers/db';

const overrides = vi.hoisted(() => ({}) as Record<string, string | undefined>);
const sent = vi.hoisted(() => [] as MailMessage[]);

vi.mock('$env/dynamic/private', async (importOriginal) => {
	const { env } = await importOriginal<typeof import('$env/dynamic/private')>();
	return {
		env: new Proxy(env, {
			get: (target, key: string) => (key in overrides ? overrides[key] : target[key])
		})
	};
});
vi.mock('$lib/server/mail', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/server/mail')>()),
	sendMail: async (message: MailMessage) => void sent.push(message)
}));
vi.mock('$app/server', async (importOriginal) => ({
	...(await importOriginal<typeof import('$app/server')>()),
	getRequestEvent: () => undefined
}));

const { auth } = await import('$lib/server/auth');
const { handle } = await import('../../src/hooks.server');

const ORIGIN = new URL((await auth.$context).baseURL).origin;

const fresh = (who: string) => `${who}-${crypto.randomUUID().slice(0, 8)}@example.test`;

const userBy = (email: string) =>
	db.select().from(tables.user).where(eq(tables.user.email, email)).get();
const sessionsOf = (userId: string) =>
	db.select().from(tables.session).where(eq(tables.session.userId, userId)).all();

function makeUser(email: string): string {
	const id = crypto.randomUUID();
	db.insert(tables.user).values({ id, name: 'Somebody', email, emailVerified: true }).run();
	return id;
}

let ip = 0;
function call(path: string, body?: unknown, cookie = ''): Promise<Response> {
	return auth.handler(
		new Request(`${ORIGIN}/api/auth${path}`, {
			method: body ? 'POST' : 'GET',
			headers: {
				'content-type': 'application/json',
				origin: ORIGIN,
				'x-forwarded-for': `10.1.0.${++ip}`,
				...(cookie && { cookie })
			},
			body: body ? JSON.stringify(body) : undefined
		})
	);
}

const cookiesOf = (response: Response) =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(';')[0])
		.join('; ');

const askForCode = (email: string) =>
	call('/email-otp/send-verification-otp', { email, type: 'sign-in' });

const codeIn = (mail: MailMessage | undefined) => mail?.text.match(/\b\d{6}\b/)?.[0] ?? '';

/** The whole round trip, with Google answering that this is `email`. Where it ends. */
async function throughGoogle(
	email: string,
	verified = true
): Promise<{ to: string; cookie: string }> {
	const start = await call('/sign-in/social', {
		provider: 'google',
		callbackURL: '/',
		errorCallbackURL: '/login'
	});
	const { url } = (await start.json()) as { url: string };
	const state = new URL(url).searchParams.get('state');

	const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
	const idToken = [
		part({ alg: 'none' }),
		part({ sub: `google-${email}`, email, email_verified: verified, name: 'Google Person' }),
		'x'
	].join('.');
	vi.stubGlobal('fetch', async () =>
		Response.json({ access_token: 'a', id_token: idToken, token_type: 'Bearer', expires_in: 3600 })
	);

	const back = await call(`/callback/google?code=c&state=${state}`, undefined, cookiesOf(start));
	return { to: back.headers.get('location') ?? '', cookie: cookiesOf(back) };
}

beforeAll(() => migrateOnce());
beforeEach(() => {
	sent.length = 0;
	delete overrides.ALLOWED_EMAILS;
});
afterEach(() => vi.unstubAllGlobals());

describe('a code by email', () => {
	it('is not even mailed to an address off the list', async () => {
		overrides.ALLOWED_EMAILS = fresh('friend');
		const stranger = fresh('stranger');

		const answer = await askForCode(stranger);

		assert.equal(answer.status, 403);
		assert.equal(((await answer.json()) as { code: string }).code, 'EMAIL_NOT_ALLOWED');
		assert.equal(sent.length, 0);
	});

	it('signs in an address on it, however it is typed', async () => {
		const friend = fresh('friend');
		overrides.ALLOWED_EMAILS = `other@example.test, ${friend.toUpperCase()}`;

		assert.equal((await askForCode(friend)).status, 200);
		const answer = await call('/sign-in/email-otp', { email: friend, otp: codeIn(sent[0]) });

		assert.equal(answer.status, 200);
		assert.ok(userBy(friend));
	});

	it('is worth nothing once the address is off the list', async () => {
		const email = fresh('former');
		await askForCode(email);
		overrides.ALLOWED_EMAILS = fresh('friend');

		const answer = await call('/sign-in/email-otp', { email, otp: codeIn(sent[0]) });

		assert.equal(answer.status, 403);
		assert.equal(userBy(email), undefined);
	});
});

describe('Google', () => {
	it('makes no account for an address off the list, and the login page hears why', async () => {
		overrides.ALLOWED_EMAILS = fresh('friend');
		const stranger = fresh('stranger');

		const { to } = await throughGoogle(stranger);

		const landed = new URL(to, ORIGIN);
		assert.equal(landed.pathname, '/login');
		assert.equal(landed.searchParams.get('error'), 'EMAIL_NOT_ALLOWED');
		assert.equal(userBy(stranger), undefined);
	});

	it('does not take an address on the list that Google has not verified', async () => {
		const friend = fresh('friend');
		overrides.ALLOWED_EMAILS = friend;

		const { to } = await throughGoogle(friend, false);

		assert.equal(new URL(to, ORIGIN).searchParams.get('error'), 'EMAIL_NOT_ALLOWED');
		assert.equal(userBy(friend), undefined);
	});

	it('asks which account when the login page wants it to', async () => {
		const answer = await call('/sign-in/social', {
			provider: 'google',
			callbackURL: '/',
			additionalParams: { prompt: 'select_account' }
		});
		const { url } = (await answer.json()) as { url: string };
		assert.equal(new URL(url).searchParams.get('prompt'), 'select_account');
	});

	it('gives no session to an account that was there before the list', async () => {
		const email = fresh('former');
		const id = makeUser(email);
		overrides.ALLOWED_EMAILS = fresh('friend');

		const { to } = await throughGoogle(email);

		assert.equal(new URL(to, ORIGIN).searchParams.get('error'), 'EMAIL_NOT_ALLOWED');
		assert.deepEqual(sessionsOf(id), []);
	});

	it('signs in an address on it, and everybody while there is no list', async () => {
		const friend = fresh('friend');
		overrides.ALLOWED_EMAILS = friend;
		assert.equal((await throughGoogle(friend)).to, '/');
		assert.equal(sessionsOf(userBy(friend)!.id).length, 1);

		delete overrides.ALLOWED_EMAILS;
		const anybody = fresh('anybody');
		assert.equal((await throughGoogle(anybody)).to, '/');
		assert.ok(userBy(anybody));
	});
});

describe('a session from before', () => {
	/** Who the app takes the holder of `cookie` for. */
	async function whoIs(cookie: string): Promise<string | null> {
		const url = new URL('/home', ORIGIN);
		const event = {
			url,
			request: new Request(url, { headers: { cookie } }),
			locals: {},
			cookies: { get: () => undefined },
			getClientAddress: () => '192.0.2.1'
		} as unknown as RequestEvent;
		await handle({ event, resolve: (async () => new Response('')) as never });
		return event.locals.user?.email ?? null;
	}

	it('ends when its address is taken off the list', async () => {
		const email = fresh('former');
		const { cookie } = await throughGoogle(email);
		assert.equal(await whoIs(cookie), email);

		overrides.ALLOWED_EMAILS = fresh('friend');
		assert.equal(await whoIs(cookie), null);

		overrides.ALLOWED_EMAILS = email;
		assert.equal(await whoIs(cookie), email);
	});
});
