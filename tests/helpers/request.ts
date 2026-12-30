/**
 * A request as a load, an action or an endpoint receives it, without a server
 * (→ docs/TESTING.md "Integration"). Who is asking is what the hook would have
 * put in `locals`; everything else is what came over the wire.
 */
import { isHttpError, isRedirect, type RequestEvent } from '@sveltejs/kit';
import { getHousehold } from '$lib/server/services/household';
import { load as appLoad } from '../../src/routes/(app)/+layout.server';
import { db, memberRow, tables } from './db';

/** Signed out, signed in without a household, or a member of one. */
export type Caller = { userId: string; memberId?: string } | null;

export type Wire = {
	/** `/(app)/tasks`, as SvelteKit names the route. */
	routeId?: string;
	params?: Record<string, string>;
	/** `?list=…`, with the question mark. */
	query?: string;
	method?: string;
	form?: Record<string, string | string[]>;
	json?: unknown;
	sessionId?: string;
	signal?: AbortSignal;
};

export function requestAs(caller: Caller, wire: Wire = {}): RequestEvent {
	const { routeId = null, params = {}, query = '', form, json, signal } = wire;
	const url = new URL(`http://localhost${(routeId ?? '/').replace('/(app)', '')}${query}`);

	let body: BodyInit | undefined;
	if (form) {
		const data = new FormData();
		for (const [name, value] of Object.entries(form)) {
			for (const one of [value].flat()) data.append(name, one);
		}
		body = data;
	} else if (json !== undefined) body = JSON.stringify(json);

	const event = {
		url,
		params,
		route: { id: routeId },
		request: new Request(url, { method: wire.method ?? (body ? 'POST' : 'GET'), body, signal }),
		cookies: { get: () => undefined, set: () => {}, delete: () => {} },
		setHeaders: () => {},
		depends: () => {},
		fetch: async () => {
			throw new Error('a test request reaches no network');
		},
		locals: {
			locale: 'en',
			theme: null,
			user: caller && {
				id: caller.userId,
				name: 'Test',
				email: `${caller.userId}@example.test`,
				emailVerified: true
			},
			member: caller?.memberId ? memberRow(caller.memberId) : null,
			sessionId: wire.sessionId ?? null
		},
		/** What the app layout's load answers, which most pages build on. */
		parent: async () => {
			const layout = appLoad(event as unknown as Parameters<typeof appLoad>[0]);
			return { ...(await layout), household: getHousehold(event.locals.member!.householdId) };
		}
	};
	return event as unknown as RequestEvent;
}

/** A signed-in browser: the row Better Auth writes when somebody signs in. */
export function insertSession(userId: string, expiresAt = new Date(Date.now() + 86_400_000)) {
	const id = crypto.randomUUID();
	db.insert(tables.session).values({ id, userId, token: crypto.randomUUID(), expiresAt }).run();
	return id;
}

/** How a handler answered, a thrown redirect or error included; anything else is rethrown. */
export type Outcome =
	| { kind: 'redirect'; location: string }
	| { kind: 'error'; status: number }
	| { kind: 'answer'; value: unknown };

export async function outcomeOf(run: () => unknown): Promise<Outcome> {
	try {
		return { kind: 'answer', value: await run() };
	} catch (cause) {
		if (isRedirect(cause)) return { kind: 'redirect', location: cause.location };
		if (isHttpError(cause)) return { kind: 'error', status: cause.status };
		throw cause;
	}
}
