/**
 * What `hooks.server.ts` does with a body before anything else sees it (→ DECISIONS
 * #396): how much of one is taken, and whose membership counts once it is there.
 */
import assert from 'node:assert/strict';
import type { RequestEvent } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, it, vi } from 'vitest';
import { db, makeHousehold, tables } from '../helpers/db';

const signedIn = vi.hoisted(() => ({ userId: null as string | null }));
const authSaw = vi.hoisted(() => [] as string[]);

vi.mock('$lib/server/auth', () => ({
	auth: {
		options: {},
		api: {
			getSession: async () =>
				signedIn.userId && { user: { id: signedIn.userId }, session: { id: 'one' } }
		}
	}
}));
vi.mock('better-auth/svelte-kit', () => ({
	isAuthPath: (url: string) => new URL(url).pathname.startsWith('/api/auth/'),
	svelteKitHandler: async ({ event }: { event: RequestEvent }) => {
		authSaw.push(await event.request.text());
		return new Response('answered');
	}
}));

const { handle } = await import('../../src/hooks.server');

const MB = 1024 * 1024;

type Resolve = (event: RequestEvent) => Promise<Response>;

/** One request through the hook; `resolve` stands for the action behind it. */
function send(path: string, init: RequestInit & { duplex?: 'half' }, resolve?: Resolve) {
	const url = new URL(path, 'http://localhost');
	const event = {
		url,
		request: new Request(url, { method: 'POST', ...init }),
		locals: {},
		cookies: { get: () => undefined },
		getClientAddress: () => '192.0.2.1'
	} as unknown as RequestEvent;
	return handle({ event, resolve: (resolve ?? (async () => new Response('done'))) as never });
}

/** A body that names no length, in pieces, and how much of it was asked for. */
function endless(piece = 64 * 1024) {
	const taken = { bytes: 0 };
	const body = new ReadableStream({
		pull(controller) {
			taken.bytes += piece;
			if (taken.bytes > 50 * MB) controller.close();
			else controller.enqueue(new Uint8Array(piece).fill(97));
		}
	});
	return { body, taken };
}

beforeEach(() => {
	signedIn.userId = null;
	authSaw.length = 0;
});

describe('signing in takes a small body only', () => {
	it('turns a big one away before it is read', async () => {
		const body = JSON.stringify({ email: 'a'.repeat(5 * MB), type: 'sign-in' });
		const answer = await send('/api/auth/email-otp/send-verification-otp', {
			body,
			headers: { 'content-length': String(body.length) }
		});
		assert.equal(answer.status, 413);
		assert.deepEqual(authSaw, []);
	});

	it('and stops reading one that never said how long it is', async () => {
		const { body, taken } = endless();
		const answer = await send('/api/auth/sign-in/email-otp', { body, duplex: 'half' });
		assert.equal(answer.status, 413);
		assert.ok(taken.bytes < MB, `${taken.bytes} bytes were read`);
	});

	it('hands an ordinary one on whole', async () => {
		const body = JSON.stringify({ email: 'someone@example.test', type: 'sign-in' });
		assert.equal((await send('/api/auth/sign-in/email-otp', { body })).status, 200);
		assert.deepEqual(authSaw, [body]);
	});

	it('answers nothing the app has no use for', async () => {
		for (const path of ['update-user', 'delete-user', 'change-email', 'list-sessions']) {
			assert.equal((await send(`/api/auth/${path}`, { body: '{}' })).status, 404, path);
		}
		assert.deepEqual(authSaw, []);
	});
});

describe('a member’s form', () => {
	it('is refused past what a form holds, except where photos go', async () => {
		signedIn.userId = makeHousehold().owner.userId;
		const big = { body: 'a'.repeat(5 * MB) };
		const read: Resolve = async ({ request }) =>
			new Response(String((await request.text()).length));

		assert.equal((await send('/shopping?/add', big, read)).status, 413);
		const photo = await send('/cooking/recipes/new?/save', big, read);
		assert.equal(await photo.text(), String(5 * MB));
	});

	it('says so to a form in the words an action answers in', async () => {
		signedIn.userId = makeHousehold().owner.userId;
		const answer = await send('/shopping?/add', {
			body: 'a'.repeat(5 * MB),
			headers: { 'x-sveltekit-action': 'true' }
		});
		const { type, error } = await answer.json();
		assert.equal(type, 'error');
		assert.ok(error.message);
	});

	it('keeps its fields, a file included', async () => {
		signedIn.userId = makeHousehold().owner.userId;
		const form = new FormData();
		form.set('name', 'Müsli');
		form.set('photo', new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' }));
		await send('/cooking/recipes/new?/save', { body: form }, async ({ request }) => {
			const got = await request.formData();
			assert.equal(got.get('name'), 'Müsli');
			assert.equal((got.get('photo') as File).size, 3);
			return new Response();
		});
	});

	it('does nothing in a household they were removed from while it was arriving', async () => {
		const { owner } = makeHousehold();
		signedIn.userId = owner.userId;
		let finish!: () => void;
		const body = new ReadableStream({
			start(controller) {
				controller.enqueue(new TextEncoder().encode('name='));
				finish = () => {
					controller.enqueue(new TextEncoder().encode('x'));
					controller.close();
				};
			}
		});
		let member: unknown = 'not asked';
		const answer = send('/shopping?/add', { body, duplex: 'half' }, async (event) => {
			// As every action does: the guard first, then the form.
			member = event.locals.member;
			await event.request.text();
			return new Response();
		});
		await new Promise((done) => setTimeout(done, 20));
		db.delete(tables.members).where(eq(tables.members.id, owner.id)).run();
		finish();
		await answer;
		assert.equal(member, null);
	});
});
