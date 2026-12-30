/**
 * The same promise as tenancy-services.test.ts, one layer up: every action, page
 * and endpoint that takes an id, asked as one household with the other's ids.
 * What a route adds between the form and the service (an id trusted because it
 * was on the page, a photo path posted back) is only seen from here.
 *
 * **Added an action and landed here?** Add a line to ACTIONS with the form it
 * takes, `them.ids.…` in every field that holds an id, one entry per id; or to
 * WITHOUT_IDS when it names nothing.
 */
import assert from 'node:assert/strict';
import { afterAll, beforeAll, describe, it, vi } from 'vitest';
import { addDays, todayIn } from '$lib/utils/dates';
import { crossings, pointless, type Probe } from '../helpers/crossing';
import { requestAs, type Wire } from '../helpers/request';
import { fullHousehold, type Tenant } from '../helpers/tenants';

const TODAY = todayIn('Europe/Vienna');
const TOMORROW = addDays(TODAY, 1);

/** What `me` sends, naming things of `them`. */
type Ask = (me: Tenant, them: Tenant) => Wire;
type Form = NonNullable<Wire['form']>;
const post = (form: (me: Tenant, them: Tenant) => Form): Ask =>
	Object.assign((me: Tenant, them: Tenant) => ({ form: form(me, them) }), {
		toString: () => String(form)
	});

const TASK = { name: 'Dishes', points: '5', recurUnit: 'week', recurInterval: '1', dueDate: TODAY };
const RECIPE = { name: 'Soup', servings: '2', ingredient: '1 onion', step: 'Cook it.' };

const expense = (paidById: string, inSplit: string): Form => ({
	description: 'Bread',
	category: 'groceries',
	amount: '10',
	date: TODAY,
	paidById,
	splitMode: 'equal',
	split: JSON.stringify([{ id: inSplit, input: null }])
});
const payment = (fromId: string, toId: string): Form => ({
	fromId,
	toId,
	amount: '5',
	date: TODAY
});
const series = { unit: 'month', interval: '1', nextDate: TOMORROW };
const meal = { date: TOMORROW, slot: 'dinner', title: 'Soup' };

/** By route and name; an action several routes share is listed once, under the first of them. */
const ACTIONS: Record<string, Ask | Ask[]> = {
	/* Cooking */
	'/cooking?/plan': [
		post((me, them) => ({ ...meal, mealId: them.ids.meal })),
		post((me, them) => ({ ...meal, recipeId: them.ids.recipe })),
		post((me, them) => ({ ...meal, cookMemberId: them.ids.member }))
	],
	'/cooking?/addToList': [
		post((me, them) => ({
			recipeId: them.ids.recipe,
			ingredientId: them.ids.ingredient,
			candidateId: them.ids.ingredient
		})),
		post((me, them) => ({
			recipeId: me.ids.recipe,
			ingredientId: them.ids.ingredient,
			candidateId: them.ids.ingredient
		}))
	],
	'/cooking?/remove': post((me, them) => ({ mealId: them.ids.meal })),
	'/cooking/recipes/[id]?/duplicate': (me, them) => ({ params: { id: them.ids.recipe }, form: {} }),
	'/cooking/recipes/[id]?/favourite': (me, them) => ({
		params: { id: them.ids.recipe },
		form: { favourite: '1' }
	}),
	'/cooking/recipes/[id]?/tidy': (me, them) => ({ params: { id: them.ids.recipe }, form: {} }),
	'/cooking/recipes/[id]?/delete': (me, them) => ({ params: { id: them.ids.recipe }, form: {} }),
	'/cooking/recipes/[id]/edit?/save': [
		(me, them) => ({ params: { id: them.ids.recipe }, form: RECIPE }),
		(me, them) => ({ params: { id: them.ids.recipe }, form: { ...RECIPE, removePhoto: '1' } })
	],
	'/cooking/recipes/[id]/tidy?/save': (me, them) => ({
		params: { id: them.ids.recipe },
		form: { ...RECIPE, removePhoto: '1' }
	}),
	'/cooking/recipes/import?/save': [
		post((me, them) => ({ ...RECIPE, importedPhoto: them.imagePath })),
		post((me, them) => ({ ...RECIPE, importedPhoto: them.imagePath, removePhoto: '1' }))
	],
	'/cooking/recipes/sort?/next': post((me, them) => ({
		recipeId: them.ids.untagged,
		tag: 'kind:soup'
	})),

	/* Expenses */
	'/expenses?/save': [
		post((me, them) => ({ ...expense(me.ids.person, me.ids.person), id: them.ids.expense })),
		post((me, them) => expense(them.ids.person, me.ids.person)),
		post((me, them) => expense(me.ids.person, them.ids.person))
	],
	'/expenses?/pay': [
		post((me, them) => ({ ...payment(me.ids.person, me.ids.guest), id: them.ids.payment })),
		post((me, them) => payment(them.ids.person, me.ids.guest)),
		post((me, them) => payment(me.ids.person, them.ids.guest))
	],
	'/expenses?/delete': post((me, them) => ({ id: them.ids.expense })),
	'/expenses?/restore': post((me, them) => ({ id: them.ids.deleted })),
	'/expenses?/splitDefault': post((me, them) => ({
		mode: 'shares',
		split: JSON.stringify([{ id: them.ids.person, input: 3 }])
	})),
	'/expenses?/remind': post((me, them) => ({ personId: them.ids.person })),
	'/expenses?/updateGuest': [
		post((me, them) => ({ guestId: them.ids.guest, name: 'Renamed' })),
		post((me, them) => ({ guestId: them.ids.guest, includeInNew: 'on' }))
	],
	'/expenses?/guestLink': post((me, them) => ({ guestId: them.ids.linkless })),
	'/expenses?/renewGuestLink': post((me, them) => ({ guestId: them.ids.guest })),
	'/expenses?/removeGuest': post((me, them) => ({ guestId: them.ids.guest })),
	'/expenses/[id]?/saveSeries': [
		post((me, them) => ({
			...expense(me.ids.person, me.ids.person),
			...series,
			id: them.ids.series
		})),
		post((me, them) => ({
			...expense(them.ids.person, me.ids.person),
			...series,
			id: me.ids.series
		}))
	],
	'/expenses/recurring?/stop': post((me, them) => ({ id: them.ids.series })),

	/* Home and Tasks */
	...both((route) => ({
		[`${route}?/complete`]: post((me, them) => ({ id: them.ids.task })),
		[`${route}?/doers`]: [
			post((me, them) => ({
				completionId: them.ids.completion,
				memberId: me.ids.member,
				snapshot: JSON.stringify(me.snapshot)
			})),
			post((me, them) => ({
				completionId: me.ids.completion,
				memberId: [me.owner.id, them.ids.member],
				snapshot: JSON.stringify(me.snapshot)
			}))
		],
		[`${route}?/undo`]: [
			post((me, them) => ({
				completionId: them.ids.completion,
				snapshot: JSON.stringify(me.snapshot)
			})),
			post((me, them) => ({
				completionId: me.ids.completion,
				snapshot: JSON.stringify(them.snapshot)
			}))
		],
		[`${route}?/snooze`]: post((me, them) => ({ id: them.ids.task, dueDate: addDays(TODAY, 9) }))
	})),
	'/tasks?/create': post((me, them) => ({ ...TASK, assigneeMemberId: them.ids.member })),
	'/tasks?/update': [
		post((me, them) => ({ ...TASK, id: them.ids.task })),
		post((me, them) => ({ ...TASK, id: me.ids.task, assigneeMemberId: them.ids.member }))
	],
	'/tasks?/delete': post((me, them) => ({ id: them.ids.task })),
	'/tasks?/complete': [
		post((me, them) => ({ id: them.ids.task })),
		post((me, them) => ({ id: me.ids.task, creditMemberId: them.ids.member }))
	],
	'/tasks?/skip': post((me, them) => ({ id: them.ids.task })),
	'/tasks?/reassign': [
		post((me, them) => ({ id: them.ids.task })),
		post((me, them) => ({ id: me.ids.task, assigneeMemberId: them.owner.id }))
	],

	/* Settings */
	'/settings?/removeUnit': post((me, them) => ({ id: them.ids.unit })),
	'/settings?/removeStaple': post((me, them) => ({ id: them.ids.staple })),
	'/settings?/startOver': post((me, them) => ({ household: them.householdId })),
	'/settings/members?/makeOwner': post((me, them) => ({ memberId: them.ids.member })),
	'/settings/members?/remove': post((me, them) => ({ memberId: them.ids.member })),

	/* Lists */
	'/shopping?/add': [
		post((me, them) => ({ name: 'Nails', storeId: them.ids.store })),
		post((me, them) => ({ name: 'Nails', storeId: them.ids.store, quick: '1' }))
	],
	'/shopping?/update': [
		post((me, them) => ({ id: them.ids.item, name: 'Nails' })),
		post((me, them) => ({ id: me.ids.item, name: 'Nails', storeId: them.ids.store }))
	],
	'/shopping?/toggle': post((me, them) => ({ id: them.ids.item, checked: 'true' })),
	'/shopping?/delete': post((me, them) => ({ id: them.ids.item })),
	'/shopping?/reorder': [
		post((me, them) => ({ storeId: them.ids.store, ids: them.ids.item })),
		post((me, them) => ({ storeId: them.ids.store, ids: me.ids.item }))
	],
	'/shopping?/editList': post((me, them) => ({
		id: them.ids.store,
		name: 'Renamed',
		kind: 'checklist'
	})),
	'/shopping?/deleteList': post((me, them) => ({ id: them.ids.store })),
	'/shopping?/resetList': post((me, them) => ({ id: them.ids.checklist })),
	'/shopping?/undoReset': post((me, them) => ({
		id: them.ids.checklist,
		ticks: JSON.stringify([{ id: them.ids.unticked, checkedAt: Date.now(), by: them.ids.member }])
	})),
	'/shopping/stores?/move': post((me, them) => ({ id: them.ids.store, direction: 'down' }))
};

/** Actions that change nothing here even on the caller's own ids, and why. */
const UNPROVEN: Record<string, string> = {
	'/cooking/recipes/[id]?/tidy': 'asks a provider, and a test reaches none',
	'/expenses?/remind': 'only sends',
	'/settings?/startOver': 'closed outside admin mode'
};

/** Actions that name nothing by id: they work on whoever asks, or on their household. */
const WITHOUT_IDS = [
	'/cooking/recipes/import?/fetch',
	'/cooking/recipes/import?/extractText',
	'/cooking/recipes/import?/extractPhotos',
	'/cooking/recipes/new?/save',
	'/cooking/recipes/sort?/suggest',
	'/expenses?/currency',
	'/expenses?/addGuest',
	'/home?/holidayNotice',
	'/home?/woke',
	'/home?/away',
	'/tasks?/away',
	'/shopping?/holidayNotice',
	'/shopping?/createList',
	'/settings?/profile',
	'/settings?/notify',
	'/settings?/language',
	'/settings?/theme',
	'/settings?/away',
	'/settings?/feature',
	'/settings?/tabOrder',
	'/settings?/renameHousehold',
	'/settings?/saveAiConnection',
	'/settings?/removeAiConnection',
	'/settings?/aiModels',
	'/settings?/testAiConnection',
	'/settings?/addUnit',
	'/settings?/addStaple',
	'/settings?/saveAiInstructions',
	'/settings?/sendFeedback',
	'/settings?/leave',
	'/settings?/testNotification',
	'/settings?/enterAdmin',
	'/settings?/leaveAdmin',
	'/settings?/fillTestData',
	'/settings?/emptyTestData',
	'/settings/members?/revokeInvite',
	'/settings/members?/newInvite'
];

function both(actions: (route: string) => Record<string, Ask | Ask[]>) {
	return { ...actions('/home'), ...actions('/tasks') };
}

/** What a page's address holds: every id in it, and the ids its query names. */
const PAGES: Record<string, Ask> = {
	'/cooking/recipes/[id]': (me, them) => ({ params: { id: them.ids.recipe } }),
	'/cooking/recipes/[id]/cook': (me, them) => ({ params: { id: them.ids.recipe } }),
	'/cooking/recipes/[id]/edit': (me, them) => ({ params: { id: them.ids.recipe } }),
	'/cooking/recipes/[id]/tidy': (me, them) => ({
		params: { id: them.ids.recipe },
		query: '?draft=draft'
	}),
	'/cooking/recipes/sort': (me, them) => ({ query: `?skip=${them.ids.untagged}x` }),
	'/expenses': (me, them) => ({ query: `?deleted=${them.ids.deleted}` }),
	'/expenses/[id]': (me, them) => ({ params: { id: them.ids.expense } }),
	'/expenses/history': (me, them) => ({ query: `?payer=${them.ids.person}` }),
	'/shopping/[listId]': (me, them) => ({ params: { listId: them.ids.store } })
};

const ENDPOINTS: Record<string, Ask> = {
	'POST /api/timers': (me, them) => ({
		json: {
			label: 'Rice',
			seconds: 60,
			recipeId: them.ids.recipe,
			stepIndex: 0,
			replaces: them.ids.timer
		}
	}),
	'DELETE /api/timers/[id]': (me, them) => ({ params: { id: them.ids.timer } }),
	'POST /api/timers/[id]/rang': (me, them) => ({ params: { id: them.ids.timer } }),
	'GET /api/uploads/[...path]': (me, them) => ({ params: { path: them.imagePath } }),
	'DELETE /api/push/subscribe': (me, them) => ({ json: { endpoint: them.endpoint } })
};

const OTHER_ENDPOINTS: Record<string, string> = {
	'GET /api/live': 'names nothing; tests/integration/live-stream.test.ts',
	'POST /api/push/subscribe': 'hands a device over on purpose (→ DECISIONS #382)',
	'POST /api/e2e/recurring-expenses': 'names nothing, and is a 404 outside E2E mode',
	'GET /api/health': 'public, names nothing',
	'GET /api/auth/[...all]': 'Better Auth',
	'POST /api/auth/[...all]': 'Better Auth'
};

/* ── What there is ────────────────────────────────────────────────────────── */

type Handler = (event: never) => unknown;
type Page = { load?: Handler; actions?: Record<string, Handler> };

const pages = Object.entries(
	// Parentheses mean something in a glob.
	import.meta.glob<Page>('/src/routes/\\(app\\)/**/+{page,layout}.server.ts', { eager: true })
)
	.map(([path, page]) => ({
		id: path.replace('/src/routes', '').replace(/\/\+\w+\.server\.ts$/, ''),
		page
	}))
	.sort((a, b) => (a.id < b.id ? -1 : 1));
const short = (id: string) => id.replace('/(app)', '');

const actions = new Map<Handler, { name: string; id: string }>();
for (const { id, page } of pages) {
	for (const [name, action] of Object.entries(page.actions ?? {})) {
		if (!actions.has(action)) actions.set(action, { name: `${short(id)}?/${name}`, id });
	}
}

const endpoints = Object.entries(
	import.meta.glob<Record<string, unknown>>('/src/routes/api/**/+server.ts', { eager: true })
).flatMap(([path, module]) => {
	const id = path.replace('/src/routes', '').replace('/+server.ts', '');
	return Object.entries(module)
		.filter(([, value]) => typeof value === 'function')
		.map(([method, handler]) => ({ name: `${method} ${id}`, id, handler: handler as Handler }));
});

/** `ask` sent to `handler` by the owner of `me`. A response is read, so its body counts. */
function sent(handler: Handler, routeId: string, ask: Ask): Probe {
	const probe = async (me: Tenant, them: Tenant) => {
		const caller = { userId: me.owner.userId, memberId: me.owner.id };
		const answer = await handler(requestAs(caller, { routeId, ...ask(me, them) }) as never);
		return answer instanceof Response ? answer.text() : answer;
	};
	return Object.assign(probe, { toString: () => String(ask) });
}

describe('two households, one app', () => {
	let me: Tenant;
	let them: Tenant;
	beforeAll(() => {
		// No action here may reach a provider, whatever key the fixture holds.
		vi.stubGlobal('fetch', async () => {
			throw new Error('a test reaches no network');
		});
		me = fullHousehold('Aaaa');
		them = fullHousehold('Bbbb');
	});
	afterAll(() => vi.unstubAllGlobals());

	it('every action is listed', () => {
		const listed = [...Object.keys(ACTIONS), ...WITHOUT_IDS].sort();
		assert.deepEqual(
			[...actions.values()].map(({ name }) => name).sort(),
			listed,
			'Add the action to ACTIONS in tests/integration/tenancy-routes.test.ts, or to WITHOUT_IDS.'
		);
	});

	it.each(
		[...actions]
			.filter(([, { name }]) => name in ACTIONS)
			.map(([action, at]) => ({ action, ...at }))
	)('$name stays in its own household', async ({ action, id, name }) => {
		for (const ask of [ACTIONS[name]].flat()) {
			const probe = sent(action, id, ask);
			if (!(name in UNPROVEN)) {
				assert.equal(await pointless(probe, them, 'change'), null, `proves nothing: ${ask}`);
			}
			assert.deepEqual(await crossings(probe, me, them), [], String(ask));
		}
	});

	it('every page with an id in its address is listed', () => {
		const missing = pages
			.map(({ id }) => short(id))
			.filter((id) => /\[/.test(id) && !(id in PAGES));
		assert.deepEqual(missing, [], 'Add it to PAGES in tests/integration/tenancy-routes.test.ts.');
	});

	it.each(pages.filter(({ page }) => page.load))(
		'$id shows its own household',
		async ({ id, page }) => {
			const probe = sent(page.load!, id, PAGES[short(id)] ?? (() => ({})));
			// The admin's screen is every household's, and closed to a member.
			if (short(id) !== '/admin') assert.equal(await pointless(probe, them), null);
			assert.deepEqual(await crossings(probe, me, them), []);
		}
	);

	it('every endpoint is listed', () => {
		assert.deepEqual(
			endpoints.map(({ name }) => name).sort(),
			[...Object.keys(ENDPOINTS), ...Object.keys(OTHER_ENDPOINTS)].sort(),
			'Add it to ENDPOINTS in tests/integration/tenancy-routes.test.ts, or to OTHER_ENDPOINTS with the reason.'
		);
	});

	it.each(endpoints.filter(({ name }) => name in ENDPOINTS))(
		'$name stays in its own household',
		async ({ name, id, handler }) => {
			const probe = sent(handler, id, (from, to) => ({
				method: name.split(' ')[0],
				...ENDPOINTS[name](from, to)
			}));
			assert.equal(await pointless(probe, them), null);
			assert.deepEqual(await crossings(probe, me, them), []);
		}
	);
});
