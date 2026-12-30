/**
 * Nothing in the app answers somebody who isn't in a household: every load and
 * every action, found by itself rather than listed, called signed out and called
 * by an account without a household. `tests/conventions/guards.test.ts` reads the
 * source for the word `requireMember`; this one asks, so an action added to a
 * file whose other actions are guarded can't slip through (→ DECISIONS #20).
 */
import assert from 'node:assert/strict';
import { beforeAll, describe, it } from 'vitest';
import { insertUser, migrateOnce } from '../helpers/db';
import { outcomeOf, requestAs, type Caller } from '../helpers/request';

type Handler = (event: never) => unknown;
type RouteFile = { load?: Handler; actions?: Record<string, Handler> };

/** Endpoints for anybody, or for a signed-in user who may have no household. */
const PUBLIC: Record<string, string> = {
	'/api/auth/[...all]': 'Better Auth: signing in is what it is for',
	'/api/health': 'the uptime check',
	'/api/e2e/recurring-expenses': 'a 404 for everybody outside E2E mode'
};
const FOR_ANY_USER: Record<string, string> = {
	'/api/push/subscribe': 'a device is a person’s, not a household’s'
};
/** Refuses with a redirect, like the page its pictures are on. */
const LIKE_A_PAGE = '/api/uploads/[...path]';

const idOf = (path: string) => path.replace('/src/routes', '').replace(/\/\+[\w.]+$/, '');

// Parentheses mean something in a glob, so the group's are escaped.
const app = Object.entries(
	import.meta.glob<RouteFile>('/src/routes/\\(app\\)/**/+{page,layout}.server.ts', { eager: true })
).flatMap(([path, file]) => {
	const routeId = idOf(path);
	const screen = `${routeId.replace('/(app)', '')}/`;
	return [
		...(file.load ? [{ name: screen, routeId, handler: file.load, method: 'GET' }] : []),
		...Object.entries(file.actions ?? {}).map(([action, handler]) => ({
			name: `${screen}?/${action}`,
			routeId,
			handler,
			method: 'POST'
		}))
	];
});

const endpoints = Object.entries(
	import.meta.glob<Record<string, unknown>>('/src/routes/api/**/+server.ts', { eager: true })
).flatMap(([path, module]) =>
	Object.entries(module)
		.filter(([, handler]) => typeof handler === 'function')
		.map(([method, handler]) => ({
			name: `${method} ${idOf(path)}`,
			routeId: idOf(path),
			handler: handler as Handler,
			method
		}))
);

/** Any id will do: nobody here gets far enough for it to matter. */
const PARAMS = { id: 'x', listId: 'x', path: 'x' };

/** Its form can't be read: a guard that comes after that comes after 20 MB of it. */
function ask(caller: Caller, { routeId, handler, method }: (typeof app)[number]) {
	const wire = { routeId, method, params: PARAMS, ...(method === 'GET' ? {} : { form: {} }) };
	const event = requestAs(caller, wire);
	event.request.formData = async () => {
		throw new Error('the form was read before the guard');
	};
	return outcomeOf(() => handler(event as never));
}

describe('without a household', () => {
	let homeless: Caller;
	beforeAll(() => {
		migrateOnce();
		homeless = { userId: insertUser() };
	});

	it('finds the routes', () => {
		assert.ok(app.length > 80, `${app.length} loads and actions`);
		assert.ok(endpoints.length > 5, `${endpoints.length} endpoints`);
	});

	it.each([...app, ...endpoints.filter(({ routeId }) => routeId === LIKE_A_PAGE)])(
		'$name sends them away',
		async (route) => {
			assert.deepEqual(await ask(null, route), { kind: 'redirect', location: '/login' });
			assert.deepEqual(await ask(homeless, route), { kind: 'redirect', location: '/onboarding' });
		}
	);

	it.each(endpoints.filter(({ routeId }) => !(routeId in PUBLIC) && routeId !== LIKE_A_PAGE))(
		'$name refuses them',
		async (endpoint) => {
			assert.deepEqual(await ask(null, endpoint), { kind: 'error', status: 401 });
			if (endpoint.routeId in FOR_ANY_USER) return;
			assert.deepEqual(await ask(homeless, endpoint), { kind: 'error', status: 403 });
		}
	);
});
