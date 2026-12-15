/**
 * Where the test tools exist (→ guards.ts `requireTestTools`, SPEC §12). They
 * delete a household, so on the household's own deploy every one of them has
 * to be a 404 for everyone, the admin included. The e2e server always has
 * them, so that half lives here, with the environment as production sets it.
 */
import assert from 'node:assert/strict';
import { isActionFailure, isHttpError } from '@sveltejs/kit';
import { afterEach, describe, it, vi } from 'vitest';
import { db, makeHousehold, memberRow, tables } from '../helpers/db';

const overrides = vi.hoisted(
	() => ({ ADMIN_EMAILS: 'admin@example.test' }) as Record<string, string | undefined>
);

vi.mock('$env/dynamic/private', async (importOriginal) => {
	const { env } = await importOriginal<typeof import('$env/dynamic/private')>();
	return {
		env: new Proxy(env, {
			get: (target, key: string) => (key in overrides ? overrides[key] : target[key])
		})
	};
});
// Vitest runs as a dev server; a deploy doesn't.
vi.mock('$app/environment', async (importOriginal) => ({
	...(await importOriginal<typeof import('$app/environment')>()),
	dev: false
}));

const { actions } = await import('../../src/routes/(app)/settings/+page.server');

const TOOLS = ['fillTestData', 'emptyTestData', 'startOver'] as const;

type Visit = { email?: string; adminCookie?: boolean; confirmed?: string };

/** Press one of the three buttons; the status it was refused with, or null when it worked. */
async function press(
	tool: (typeof TOOLS)[number],
	house: ReturnType<typeof makeHousehold>,
	{ email = 'admin@example.test', adminCookie = true, confirmed = house.householdId }: Visit = {}
): Promise<number | null> {
	const body = new FormData();
	body.set('tab', 'tasks');
	body.set('household', confirmed);
	const event = {
		request: new Request('http://localhost/settings', { method: 'POST', body }),
		cookies: { get: () => (adminCookie ? '1' : undefined) },
		route: { id: '/(app)/settings' },
		locals: {
			locale: 'en',
			user: { id: house.owner.userId, email, emailVerified: true },
			member: house.owner
		}
	} as unknown as Parameters<(typeof actions)[typeof tool]>[0];
	try {
		const result = await actions[tool](event);
		return isActionFailure(result) ? result.status : null;
	} catch (cause) {
		if (isHttpError(cause)) return cause.status;
		// `startOver` ends in a redirect, which is how it says it worked.
		if (cause instanceof Object && 'location' in cause) return null;
		throw cause;
	}
}

describe('the test tools', () => {
	afterEach(() => {
		delete overrides.APP_STAGE;
	});

	it('are a 404 on the household’s deploy, for an admin in admin mode too', async () => {
		const house = makeHousehold();
		const before = db.select().from(tables.tasks).all().length;
		for (const stage of [undefined, '', 'live', 'tset']) {
			overrides.APP_STAGE = stage;
			for (const tool of TOOLS) assert.equal(await press(tool, house), 404, `${stage} ${tool}`);
		}
		assert.equal(db.select().from(tables.tasks).all().length, before);
		assert.ok(memberRow(house.owner.id));
	});

	it('are a 404 on the test environment for anyone not in admin mode', async () => {
		overrides.APP_STAGE = 'test';
		const house = makeHousehold();
		for (const tool of TOOLS) {
			assert.equal(await press(tool, house, { adminCookie: false }), 404, tool);
			assert.equal(await press(tool, house, { email: 'someone@example.test' }), 404, tool);
		}
		assert.ok(memberRow(house.owner.id));
	});

	it('start over only the household the confirm named', async () => {
		overrides.APP_STAGE = 'test';
		const house = makeHousehold();
		// This page was opened before another phone started over.
		assert.equal(await press('startOver', house, { confirmed: 'the-one-before' }), 409);
		assert.ok(memberRow(house.owner.id));
	});

	it('work there for the admin', async () => {
		overrides.APP_STAGE = 'test';
		const house = makeHousehold();
		for (const tool of TOOLS) assert.equal(await press(tool, house), null, tool);
		assert.throws(() => memberRow(house.owner.id), 'started over');
	});
});
