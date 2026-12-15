/**
 * Dev seed — demo household data so the later plans have something to render.
 *
 *   npm run db:seed -- you@example.com
 *   npm run db:seed -- you@example.com --full-house
 *   npm run db:seed -- you@example.com --history
 *   npm run db:seed -- you@example.com --guests
 *   npm run db:seed -- you@example.com --long-step
 *   npm run db:seed -- you@example.com --full-house --birthdays
 *
 * `--birthdays` gives the housemates birthdays around the day it runs: the first
 * two today, the third tomorrow, so Home shows both of its cards (→ SPEC §15).
 * With the one ordinary housemate that is one card; add `--full-house` for both.
 *
 * `--long-step` adds a risotto whose second step is a 400-character paragraph,
 * the longest step cook mode is built to fit on one screen (→ plan 47).
 *
 * `--full-house` fills the household to as many members as the app allows —
 * one per colour in the member palette, since two members can't share one —
 * with stub housemates who each have a task done, so the avatar stacks, the
 * leaderboard and the expense split are seen at their widest. Off by default:
 * the browser tests and screenshots are taken of the two-person household.
 *
 * `--history` adds about fourteen months of older spending behind that week —
 * the weekly shop, the monthly bills, evenings out, a trip, a settle-up a
 * month — so All activity [9f] has months and a last year to page and filter
 * through. Off by default for the same reason.
 *
 * `--guests` spends the week differently: the weekend in Südtirol with Jonas,
 * a guest (→ plan 38, design/sketches/expense-guests.html), in place of the
 * ordinary week and its monthly series, so the balance card reads the
 * sketch's "Elisabeth and Jonas owe you €299.80" [G3].
 *
 * The email is the Google account you signed in with: the seed binds the demo
 * household to that existing user, so **sign in once before running it**. If you
 * already have a household (plan 01 onboarding), the demo data is added to that
 * one instead of creating a second.
 *
 * Re-running is safe. Every seeded row has a deterministic id and is inserted
 * with ON CONFLICT DO NOTHING: nothing is duplicated, and nothing you changed in
 * the app is overwritten. Deleting a seeded row in the app and re-running brings
 * it back — that's the intended "reset my demo data" workflow.
 *
 * Standalone by design: SvelteKit's virtual modules ($lib, $env) don't resolve
 * outside Vite, so this opens its own connection with the same pragmas as
 * src/lib/server/db/index.ts. Run with Node's native TypeScript support.
 */
import Database from 'better-sqlite3';
import { asc, eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
	expenseRecurrenceShares,
	expenseRecurrences,
	expenseShares,
	expenses,
	households,
	ledgerPeople,
	meals,
	members,
	raccoonSightings,
	recipeIngredients,
	recipeStepIngredients,
	recipeSteps,
	recipeTags,
	recipes,
	shoppingItems,
	shoppingSuggestions,
	stores,
	taskCompletions,
	tasks,
	user
} from '../src/lib/server/db/schema.ts';
// Relative and extensioned for the same reason the schema import is, and worth
// importing rather than retyping: it is the key the unique index is built on.
import { suggestionKey } from '../src/lib/utils/shopping.ts';
import { readRecipeTags } from '../src/lib/utils/recipe-tags.ts';
import { addRepeat } from '../src/lib/utils/dates.ts';
import { MEMBER_COLORS } from '../src/lib/member-colors.ts';
import {
	SEED_EXTRA_MEMBER_NAMES,
	SEED_HOUSEHOLD_NAME,
	SEED_GUEST_TOKEN,
	SEED_HOUSEMATE_NAME,
	SEED_COOKBOOK,
	SEED_LASAGNE,
	SEED_LONG_STEP,
	SEED_RECIPE_NAMES,
	SEED_UNTAGGED,
	SEED_CHECKLIST_ITEMS,
	SEED_CHECKLIST_NAME,
	SEED_STORE_NAMES,
	SEED_TIMEZONE
} from './seed-data.ts';

/* ── Calendar helpers ────────────────────────────────────────────────────────
 * Household-local 'YYYY-MM-DD' strings. Plan 04 builds the real
 * src/lib/utils/dates.ts; this script stays standalone, so it keeps its own
 * two-line copy. `en-CA` formats as YYYY-MM-DD; the arithmetic runs entirely in
 * UTC so it never round-trips a local date through a timezone offset.
 */
function todayIn(timezone: string): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
}

function addDays(date: string, days: number): string {
	const [year, month, day] = date.split('-').map(Number);
	return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Instant N days ago at a plausible hour — clamped to the past, so seeding at
 * 07:00 never stamps a task as completed at 10:00 "today".
 */
function daysAgo(days: number, hour: number): Date {
	const at = new Date();
	at.setDate(at.getDate() - days);
	at.setHours(hour, 12, 0, 0);
	const now = Date.now();
	return at.getTime() > now ? new Date(now - days * 86_400_000 - 90 * 60_000) : at;
}

/**
 * When the two seeded items were "just bought": an hour and a half ago, whatever
 * the hour. The nightly cleanup clears items checked over 12 h before it runs,
 * and a fresh server runs it on its first tick after 03:30, so "today at 09:12"
 * was gone on any server started after 21:12. That emptied "Recently bought" on
 * the Shopping screenshot for every late-evening CI run (→ DECISIONS #155).
 */
const JUST_BOUGHT = new Date(Date.now() - 90 * 60_000);

/* ── Connect ─────────────────────────────────────────────────────────────── */

const args = process.argv.slice(2);
const fullHouse = args.includes('--full-house');
const history = args.includes('--history');
const guests = args.includes('--guests');
const cookbook = args.includes('--cookbook');
const longStep = args.includes('--long-step');
const birthdays = args.includes('--birthdays');
const email = args.find((arg) => !arg.startsWith('--'));

if (!email) {
	console.error(
		'Usage: npm run db:seed -- you@example.com [--full-house] [--history] [--guests] [--cookbook] [--long-step] [--birthdays]'
	);
	process.exit(1);
}

const databasePath = process.env.DATABASE_PATH ?? './data/choreganized.db';
mkdirSync(dirname(databasePath), { recursive: true });

const sqlite = new Database(databasePath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 5000');
sqlite.pragma('foreign_keys = ON');

const db = drizzle(sqlite);
migrate(db, { migrationsFolder: 'src/lib/server/db/migrations' });

const owner = db.select().from(user).where(eq(user.email, email)).get();

if (!owner) {
	console.error(
		`No user with email ${email} in ${databasePath}.\n` +
			'Start the app, sign in with Google once, then run this again.'
	);
	process.exit(1);
}

/* ── Household & members ─────────────────────────────────────────────────── */

/**
 * Every timestamp the seed writes hangs off this one instant, and the rows it
 * writes together are spaced apart on purpose: two rows inserted in the same
 * millisecond tie on `createdAt`/`joinedAt` and fall through to their id, so a
 * list's order would depend on how fast the transaction ran (→ plan 17).
 */
const seededAt = new Date();

/**
 * Stamp rows a minute apart in array order. A store group's open items sort
 * by `createdAt`, and two seeded in the same millisecond fell through to their
 * ids and swapped places between two visual runs (Shampoo / Cotton pads,
 * → plan 18). An explicit `createdAt` on a row still wins.
 */
function spaced<T extends { createdAt?: Date }>(rows: T[]): T[] {
	return rows.map((row, index) => ({
		createdAt: new Date(seededAt.getTime() - (rows.length - index) * 60_000),
		...row
	}));
}
const MEMBER_SAGE = '#5F8D72';
const MEMBER_TERRACOTTA = '#C67C51';

/** Same shape as the real one plan 01 builds: 6 chars, no ambiguous glyphs. */
function inviteCode(): string {
	const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
	return Array.from(
		crypto.getRandomValues(new Uint8Array(6)),
		(byte) => alphabet[byte % alphabet.length]
	).join('');
}

const existingMembership = db.select().from(members).where(eq(members.userId, owner.id)).get();

const householdId = existingMembership?.householdId ?? crypto.randomUUID();

/** Deterministic id for a seeded row — the whole idempotency story. */
const sid = (kind: string, name: string) => `seed:${householdId}:${kind}:${name}`;

/**
 * Rows actually written. SQLite counts every row an INSERT touches on this
 * connection, and ON CONFLICT DO NOTHING skips don't count — so the delta across
 * the transaction is exactly "what was new this run".
 */
const rowsWritten = () => sqlite.prepare('select total_changes()').pluck().get() as number;
const before = rowsWritten();

const seeded = db.transaction((tx) => {
	if (!existingMembership) {
		tx.insert(households)
			.values({
				id: householdId,
				name: SEED_HOUSEHOLD_NAME,
				inviteCode: inviteCode(),
				timezone: SEED_TIMEZONE
			})
			.onConflictDoNothing()
			.run();

		tx.insert(members)
			.values({
				id: sid('member', 'owner'),
				householdId,
				userId: owner.id,
				displayName: owner.name.split(' ')[0] || 'You',
				color: MEMBER_SAGE,
				role: 'owner'
			})
			.onConflictDoNothing()
			.run();
	}

	// A second member makes assignees, avatars and the leaderboard meaningful.
	// The user row is a stub: no account row, so it can never be signed in to.
	// Skipped once a real housemate has joined.
	const memberCount = tx
		.select({ id: members.id })
		.from(members)
		.where(eq(members.householdId, householdId))
		.all().length;

	if (memberCount < 2) {
		// Per household, not one fixed id: a user has at most one membership
		// (`members_user_unique`), so a shared stub user would give the second
		// seeded household no housemate at all — silently, under DO NOTHING.
		const housemateUserId = sid('user', 'housemate');

		tx.insert(user)
			.values({
				id: housemateUserId,
				name: SEED_HOUSEMATE_NAME,
				email: `${housemateUserId}@seed.choreganized.local`,
				emailVerified: false
			})
			.onConflictDoNothing()
			.run();

		tx.insert(members)
			.values({
				id: sid('member', 'housemate'),
				householdId,
				userId: housemateUserId,
				displayName: SEED_HOUSEMATE_NAME,
				color: MEMBER_TERRACOTTA,
				role: 'member',
				// After the owner, whether the owner onboarded a year ago or was
				// inserted one statement up: the roster is join order.
				joinedAt: new Date(seededAt.getTime() + 60_000)
			})
			.onConflictDoNothing()
			.run();
	}

	// --full-house: a stub member per colour nobody has taken yet, up to the
	// palette's size. Keyed by colour, so a re-run (or a real housemate who
	// took one of them meanwhile) never adds a ninth.
	if (fullHouse) {
		const taken = tx
			.select({ color: members.color })
			.from(members)
			.where(eq(members.householdId, householdId))
			.all()
			.map(({ color }) => color);
		const free = MEMBER_COLORS.filter((color) => !taken.includes(color.value));

		free.forEach((color, index) => {
			const userId = sid('user', color.key);
			const displayName = SEED_EXTRA_MEMBER_NAMES[index % SEED_EXTRA_MEMBER_NAMES.length];

			tx.insert(user)
				.values({
					id: userId,
					name: displayName,
					email: `${userId}@seed.choreganized.local`,
					emailVerified: false
				})
				.onConflictDoNothing()
				.run();

			tx.insert(members)
				.values({
					id: sid('member', color.key),
					householdId,
					userId,
					displayName,
					color: color.value,
					role: 'member',
					joinedAt: new Date(seededAt.getTime() + (index + 2) * 60_000)
				})
				.onConflictDoNothing()
				.run();
		});
	}

	// Resolve the two members the demo data hangs off *after* the inserts: the
	// housemate may be a real person who joined (stub skipped), or the stub
	// insert may have been a no-op. Everything below references these ids, so
	// they have to be ids that exist.
	const householdMembers = tx
		.select({ id: members.id, displayName: members.displayName, color: members.color })
		.from(members)
		.where(eq(members.householdId, householdId))
		.orderBy(asc(members.joinedAt))
		.all();

	const ownerMember =
		householdMembers.find((member) => member.id === existingMembership?.id) ??
		householdMembers.find((member) => member.id === sid('member', 'owner')) ??
		householdMembers[0];

	if (!ownerMember) throw new Error(`Household ${householdId} has no members to seed against.`);

	// One-member household (a real housemate can't be invented): everything is
	// yours, which still exercises every screen.
	const housemate = householdMembers.find((member) => member.id !== ownerMember.id) ?? ownerMember;

	const ownerMemberId = ownerMember.id;
	const ownerName = ownerMember.displayName;
	const housemateMemberId = housemate.id;
	const housemateName = housemate.displayName;

	const household = tx
		.select({ name: households.name, timezone: households.timezone })
		.from(households)
		.where(eq(households.id, householdId))
		.get();

	const today = todayIn(household?.timezone ?? 'Europe/Vienna');

	// --birthdays: the one flag that overwrites, because its whole point is being
	// about today and a run last week left it about last week.
	if (birthdays) {
		householdMembers
			.filter((member) => member.id !== ownerMember.id)
			.forEach((member, index) => {
				const day = index < 2 ? today : index === 2 ? addDays(today, 1) : null;
				tx.update(members)
					.set({ birthday: day?.slice(5) ?? null })
					.where(eq(members.id, member.id))
					.run();
			});
	}

	/* ── Shopping ────────────────────────────────────────────────────────── */

	/**
	 * Onboarding already hands a new household these three stores, and their ids
	 * are UUIDs — so seeding into a household you created in the app would file
	 * the demo items under a *second* "Grocery" if we went by id alone. Match on
	 * the name first and only insert what's genuinely missing.
	 */
	const DEMO_STORES = [
		{ key: 'grocery', name: SEED_STORE_NAMES[0], icon: 'basket' },
		{ key: 'drugstore', name: SEED_STORE_NAMES[1], icon: 'droplet' },
		{ key: 'hardware', name: SEED_STORE_NAMES[2], icon: 'hammer' }
	];

	const existingStores = tx
		.select({ id: stores.id, name: stores.name, sortOrder: stores.sortOrder })
		.from(stores)
		.where(eq(stores.householdId, householdId))
		.all();

	/*
	 * A list the seed adds goes after the ones the household already has, the way
	 * `createStore` numbers it. Counting from 0 regardless gave a household with
	 * lists of its own two at the same place in the order.
	 */
	let nextStoreOrder = Math.max(-1, ...existingStores.map((store) => store.sortOrder)) + 1;
	const isNewStore = (id: string) => !existingStores.some((store) => store.id === id);

	const storeId = (key: string): string => {
		const demo = DEMO_STORES.find((store) => store.key === key);
		const existing = existingStores.find(
			(store) => store.name.toLowerCase() === demo?.name.toLowerCase()
		);
		return existing?.id ?? sid('store', key);
	};

	tx.insert(stores)
		.values(
			DEMO_STORES.map(({ key, name, icon }) => {
				const id = storeId(key);
				// One that is already there keeps its place (the insert is skipped).
				return { id, householdId, name, icon, sortOrder: isNewStore(id) ? nextStoreOrder++ : 0 };
			})
		)
		.onConflictDoNothing()
		.run();

	tx.insert(shoppingItems)
		.values(
			spaced([
				{
					id: sid('item', 'tomatoes'),
					householdId,
					storeId: storeId('grocery'),
					name: 'Tomatoes',
					quantity: 6,
					unit: 'pcs',
					addedByMemberId: ownerMemberId
				},
				{
					id: sid('item', 'spinach'),
					householdId,
					storeId: storeId('grocery'),
					name: 'Baby spinach',
					addedByMemberId: housemateMemberId
				},
				{
					id: sid('item', 'oat-milk'),
					householdId,
					storeId: storeId('grocery'),
					name: 'Oat milk',
					quantity: 2,
					unit: 'L',
					addedByMemberId: ownerMemberId
				},
				{
					id: sid('item', 'olive-oil'),
					householdId,
					storeId: storeId('grocery'),
					name: 'Olive oil',
					addedByMemberId: housemateMemberId
				},
				{
					id: sid('item', 'avocado'),
					householdId,
					storeId: storeId('grocery'),
					name: 'Avocado',
					quantity: 2,
					unit: 'pcs',
					addedByMemberId: ownerMemberId,
					checkedAt: JUST_BOUGHT,
					checkedByMemberId: housemateMemberId
				},
				{
					id: sid('item', 'yogurt'),
					householdId,
					storeId: storeId('grocery'),
					name: 'Greek yogurt',
					addedByMemberId: housemateMemberId,
					checkedAt: JUST_BOUGHT,
					checkedByMemberId: housemateMemberId
				},
				{
					id: sid('item', 'shampoo'),
					householdId,
					storeId: storeId('drugstore'),
					name: 'Shampoo',
					addedByMemberId: housemateMemberId
				},
				{
					id: sid('item', 'cotton-pads'),
					householdId,
					storeId: storeId('drugstore'),
					name: 'Cotton pads',
					quantity: 2,
					unit: 'pack',
					addedByMemberId: housemateMemberId
				},
				{
					id: sid('item', 'bulbs'),
					householdId,
					storeId: storeId('hardware'),
					name: 'LED bulbs (E27)',
					quantity: 2,
					unit: 'pcs',
					addedByMemberId: ownerMemberId
				},
				{
					id: sid('item', 'batteries'),
					householdId,
					name: 'AA batteries',
					quantity: 4,
					unit: 'pcs',
					addedByMemberId: ownerMemberId
				}
			])
		)
		.onConflictDoNothing()
		.run();

	/*
	 * A checklist (plan 36 step 2), half packed: its ticks stay until somebody
	 * starts it over, each with the avatar of who ticked it. Last in the order,
	 * where a new list goes.
	 */
	const packingId = sid('store', 'packing');
	tx.insert(stores)
		.values({
			id: packingId,
			householdId,
			name: SEED_CHECKLIST_NAME,
			icon: 'luggage',
			kind: 'checklist',
			sortOrder: isNewStore(packingId) ? nextStoreOrder++ : 0
		})
		.onConflictDoNothing()
		.run();

	/** Who ticked which row: the passports were Lukas's job, the rest Elisabeth's. */
	const PACKED: Record<string, string> = {
		Passports: ownerMemberId,
		'Phone chargers': housemateMemberId,
		Toothbrushes: housemateMemberId
	};

	tx.insert(shoppingItems)
		.values(
			spaced(
				SEED_CHECKLIST_ITEMS.map((name, sortOrder) => ({
					id: sid('item', `packing-${sortOrder}`),
					householdId,
					storeId: packingId,
					name,
					sortOrder,
					addedByMemberId: ownerMemberId,
					...(PACKED[name] ? { checkedAt: JUST_BOUGHT, checkedByMemberId: PACKED[name] } : {})
				}))
			)
		)
		.onConflictDoNothing()
		.run();

	/*
	 * What the add field completes from: everything above, plus the things a
	 * household of two has bought and long since finished — those rows are swept
	 * up 12 h after they're checked off, and the vocabulary outlives them
	 * (→ services/shopping.ts). Without this the demo list has nothing to
	 * suggest until you've typed a few items in by hand.
	 */
	const DEMO_NAMES = [
		'Tomatoes',
		'Baby spinach',
		'Oat milk',
		'Olive oil',
		'Avocado',
		'Greek yogurt',
		'Shampoo',
		'Cotton pads',
		'LED bulbs (E27)',
		'AA batteries',
		'Rinderhackfleisch',
		'Rye bread',
		'Coffee beans',
		'Parmesan',
		'Dish soap',
		'Toothpaste',
		'Chestnut mushrooms',
		'Red lentils'
	];

	const DEMO_NAME_LISTS = new Map([
		['Shampoo', 'drugstore'],
		['Cotton pads', 'drugstore'],
		['Toothpaste', 'drugstore'],
		['Dish soap', 'drugstore'],
		['LED bulbs (E27)', 'hardware'],
		['AA batteries', 'hardware']
	]);

	tx.insert(shoppingSuggestions)
		.values(
			DEMO_NAMES.map((name, index) => ({
				id: sid('suggestion', suggestionKey(name)),
				householdId,
				name,
				nameKey: suggestionKey(name),
				// The list each name went to last, so the add field's icon follows
				// a known name (plan 36 [L3]): Shampoo goes to the drugstore.
				storeId: storeId(DEMO_NAME_LISTS.get(name) ?? 'grocery'),
				// Newest first, one a day back — the order the field offers them in.
				lastUsedAt: daysAgo(index, 18)
			}))
		)
		.onConflictDoNothing()
		.run();

	/* ── Recipes ─────────────────────────────────────────────────────────── */

	const pastaId = sid('recipe', 'mushroom-pasta');
	const curryId = sid('recipe', 'lentil-curry');

	tx.insert(recipes)
		.values([
			{
				id: pastaId,
				householdId,
				name: SEED_RECIPE_NAMES.pasta,
				timeMinutes: 30,
				servings: 4,
				diet: 'vegetarian',
				createdByMemberId: housemateMemberId,
				createdAt: daysAgo(12, 19)
			},
			{
				id: curryId,
				householdId,
				name: SEED_RECIPE_NAMES.curry,
				timeMinutes: 40,
				servings: 4,
				diet: 'vegan',
				favourite: true,
				createdByMemberId: ownerMemberId,
				createdAt: daysAgo(20, 18)
			}
		])
		.onConflictDoNothing()
		.run();

	// Tagged (→ plan 40), so a fresh dev database shows the library's filters.
	tx.insert(recipeTags)
		.values([
			{ recipeId: pastaId, tag: 'meal:dinner' },
			{ recipeId: pastaId, tag: 'kind:main' },
			{ recipeId: curryId, tag: 'meal:dinner' },
			{ recipeId: curryId, tag: 'kind:main' },
			{ recipeId: curryId, tag: 'free:gluten' },
			{ recipeId: curryId, tag: 'free:lactose' }
		])
		.onConflictDoNothing()
		.run();

	// --cookbook: the recipe-filters sketch's library (→ plan 40, seed-data.ts).
	if (cookbook) {
		for (const entry of SEED_COOKBOOK) {
			const recipeId = sid('recipe', `cookbook-${entry.key}`);

			tx.insert(recipes)
				.values({
					id: recipeId,
					householdId,
					name: entry.name,
					timeMinutes: entry.time,
					servings: 2,
					diet: entry.diet,
					favourite: entry.favourite,
					createdByMemberId: ownerMemberId,
					createdAt: daysAgo(entry.added, 18)
				})
				.onConflictDoNothing()
				.run();

			tx.insert(recipeTags)
				.values(readRecipeTags(entry.tags).map((tag) => ({ recipeId, tag })))
				.onConflictDoNothing()
				.run();

			tx.insert(recipeIngredients)
				.values(
					entry.ingredients.map((name, sortOrder) => ({
						id: sid('ing', `cookbook-${entry.key}-${sortOrder}`),
						recipeId,
						name,
						sortOrder
					}))
				)
				.onConflictDoNothing()
				.run();

			tx.insert(recipeSteps)
				.values({
					id: sid('step', `cookbook-${entry.key}`),
					recipeId,
					text: entry.step,
					sortOrder: 0
				})
				.onConflictDoNothing()
				.run();

			if (entry.cooked !== null) {
				const date = addDays(today, -entry.cooked);
				tx.insert(meals)
					.values({
						id: sid('meal', `${date}:lunch`),
						householdId,
						date,
						slot: 'lunch',
						recipeId,
						createdByMemberId: ownerMemberId
					})
					.onConflictDoNothing()
					.run();
			}
		}

		// …and three nobody has tagged yet, for the sorting pass (→ plan 41).
		for (const entry of SEED_UNTAGGED) {
			const recipeId = sid('recipe', `cookbook-${entry.key}`);

			tx.insert(recipes)
				.values({
					id: recipeId,
					householdId,
					name: entry.name,
					timeMinutes: entry.time,
					servings: 4,
					createdByMemberId: ownerMemberId,
					createdAt: daysAgo(entry.added, 18)
				})
				.onConflictDoNothing()
				.run();

			tx.insert(recipeIngredients)
				.values(
					entry.ingredients.map((name, sortOrder) => ({
						id: sid('ing', `cookbook-${entry.key}-${sortOrder}`),
						recipeId,
						name,
						sortOrder
					}))
				)
				.onConflictDoNothing()
				.run();

			tx.insert(recipeSteps)
				.values({
					id: sid('step', `cookbook-${entry.key}`),
					recipeId,
					text: entry.step,
					sortOrder: 0
				})
				.onConflictDoNothing()
				.run();
		}
	}

	tx.insert(recipeIngredients)
		.values([
			{ id: sid('ing', 'pasta-1'), recipeId: pastaId, name: 'Pasta', quantity: 400, unit: 'g', sortOrder: 0 }, // prettier-ignore
			{ id: sid('ing', 'pasta-2'), recipeId: pastaId, name: 'Mushrooms', quantity: 250, unit: 'g', sortOrder: 1 }, // prettier-ignore
			{ id: sid('ing', 'pasta-3'), recipeId: pastaId, name: 'Cream', quantity: 200, unit: 'ml', sortOrder: 2 }, // prettier-ignore
			{ id: sid('ing', 'pasta-4'), recipeId: pastaId, name: 'Butter', quantity: 30, unit: 'g', sortOrder: 3 }, // prettier-ignore
			{ id: sid('ing', 'pasta-5'), recipeId: pastaId, name: 'Parmesan', quantity: 50, unit: 'g', sortOrder: 4 }, // prettier-ignore
			{ id: sid('ing', 'curry-1'), recipeId: curryId, name: 'Red lentils', quantity: 300, unit: 'g', sortOrder: 0 }, // prettier-ignore
			{ id: sid('ing', 'curry-2'), recipeId: curryId, name: 'Coconut milk', quantity: 400, unit: 'ml', sortOrder: 1 }, // prettier-ignore
			{ id: sid('ing', 'curry-3'), recipeId: curryId, name: 'Curry paste', quantity: 2, unit: 'tbsp', sortOrder: 2 }, // prettier-ignore
			{ id: sid('ing', 'curry-4'), recipeId: curryId, name: 'Baby spinach', quantity: 100, unit: 'g', sortOrder: 3 } // prettier-ignore
		])
		.onConflictDoNothing()
		.run();

	// Durations in the step text are what cook mode parses into timer chips
	// (→ DECISIONS #14), so keep at least one per recipe.
	tx.insert(recipeSteps)
		.values([
			{
				id: sid('step', 'pasta-1'),
				recipeId: pastaId,
				text: 'Boil the pasta until al dente, about 9 min, reserving a cup of the water.',
				sortOrder: 0
			},
			{
				id: sid('step', 'pasta-2'),
				recipeId: pastaId,
				text: 'Sauté the mushrooms in butter until golden, 8 minutes, season well.',
				// Its ingredients are pinned below rather than read out of the text,
				// so the demo data holds one of each kind of step (→ SPEC §4.4).
				ingredientsSet: true,
				sortOrder: 1
			},
			{
				id: sid('step', 'pasta-3'),
				recipeId: pastaId,
				text: 'Add the cream, simmer for 3 min, then toss with the pasta and parmesan.',
				ingredientsSet: true,
				sortOrder: 2
			},
			{
				id: sid('step', 'curry-1'),
				recipeId: curryId,
				text: 'Fry the curry paste for 2 min until fragrant.',
				sortOrder: 0
			},
			{
				id: sid('step', 'curry-2'),
				recipeId: curryId,
				text: 'Add the lentils and coconut milk, simmer 20 minutes until soft.',
				sortOrder: 1
			},
			{
				id: sid('step', 'curry-3'),
				recipeId: curryId,
				text: 'Stir the baby spinach through and season to taste.',
				sortOrder: 2
			}
		])
		.onConflictDoNothing()
		.run();

	// The butter is the point: 20 g of the 30 goes in with the mushrooms and the
	// last 10 finishes the sauce, which is a thing no amount of reading the step
	// text can know (→ SPEC §4.4). Cooking for six writes both out as 30 and 15.
	tx.insert(recipeStepIngredients)
		.values([
			{ id: sid('uses', 'pasta-2:mushrooms'), stepId: sid('step', 'pasta-2'), ingredientId: sid('ing', 'pasta-2'), quantity: null, sortOrder: 0 }, // prettier-ignore
			{ id: sid('uses', 'pasta-2:butter'), stepId: sid('step', 'pasta-2'), ingredientId: sid('ing', 'pasta-4'), quantity: 20, sortOrder: 1 }, // prettier-ignore
			{ id: sid('uses', 'pasta-3:cream'), stepId: sid('step', 'pasta-3'), ingredientId: sid('ing', 'pasta-3'), quantity: null, sortOrder: 0 }, // prettier-ignore
			{ id: sid('uses', 'pasta-3:butter'), stepId: sid('step', 'pasta-3'), ingredientId: sid('ing', 'pasta-4'), quantity: 10, sortOrder: 1 }, // prettier-ignore
			{ id: sid('uses', 'pasta-3:pasta'), stepId: sid('step', 'pasta-3'), ingredientId: sid('ing', 'pasta-1'), quantity: null, sortOrder: 2 }, // prettier-ignore
			{ id: sid('uses', 'pasta-3:parmesan'), stepId: sid('step', 'pasta-3'), ingredientId: sid('ing', 'pasta-5'), quantity: null, sortOrder: 3 } // prettier-ignore
		])
		.onConflictDoNothing()
		.run();

	// The flag the pins above are only read through. Written as an update rather
	// than left to the insert, because a database seeded before they existed
	// already has those two steps and `onConflictDoNothing` would leave them
	// reading their own text with a list sitting unused beside them. Only ever
	// touches rows this script wrote.
	tx.update(recipeSteps)
		.set({ ingredientsSet: true })
		.where(inArray(recipeSteps.id, [sid('step', 'pasta-2'), sid('step', 'pasta-3')]))
		.run();

	// The two-part recipe (→ plan 43, seed-data.ts): parts, notes and links
	// stored with the words that name them. Older than the other two, so "Recently
	// added" [04] still shows those.
	const lasagneId = sid('recipe', 'lasagne');

	tx.insert(recipes)
		.values({
			id: lasagneId,
			householdId,
			name: SEED_RECIPE_NAMES.lasagne,
			timeMinutes: SEED_LASAGNE.time,
			servings: SEED_LASAGNE.servings,
			diet: 'meat',
			createdByMemberId: ownerMemberId,
			createdAt: daysAgo(40, 18)
		})
		.onConflictDoNothing()
		.run();

	tx.insert(recipeTags)
		.values([
			{ recipeId: lasagneId, tag: 'meal:dinner' },
			{ recipeId: lasagneId, tag: 'kind:main' }
		])
		.onConflictDoNothing()
		.run();

	tx.insert(recipeIngredients)
		.values(
			SEED_LASAGNE.ingredients.map((ingredient, sortOrder) => ({
				id: sid('ing', `lasagne-${ingredient.key}`),
				recipeId: lasagneId,
				name: ingredient.name,
				quantity: ingredient.quantity,
				unit: ingredient.unit,
				note: ingredient.note,
				section: ingredient.section,
				sortOrder
			}))
		)
		.onConflictDoNothing()
		.run();

	tx.insert(recipeSteps)
		.values(
			SEED_LASAGNE.steps.map((step, sortOrder) => ({
				id: sid('step', `lasagne-${sortOrder}`),
				recipeId: lasagneId,
				text: step.text,
				section: step.section,
				ingredientsSet: true,
				sortOrder
			}))
		)
		.onConflictDoNothing()
		.run();

	const lasagneLinks = SEED_LASAGNE.steps.flatMap((step, at) =>
		step.links.map((link, sortOrder) => ({
			id: sid('uses', `lasagne-${at}:${link.ingredient}:${link.phrase ?? ''}`),
			stepId: sid('step', `lasagne-${at}`),
			ingredientId: sid('ing', `lasagne-${link.ingredient}`),
			quantity: null,
			phrase: link.phrase,
			amountPhrase: link.amountPhrase ?? null,
			sortOrder
		}))
	);
	tx.insert(recipeStepIngredients).values(lasagneLinks).onConflictDoNothing().run();

	// --long-step: a risotto with one long imported step (→ plan 47, seed-data.ts).
	if (longStep) {
		const risottoId = sid('recipe', 'risotto');

		tx.insert(recipes)
			.values({
				id: risottoId,
				householdId,
				name: SEED_LONG_STEP.name,
				timeMinutes: 35,
				servings: SEED_LONG_STEP.servings,
				diet: 'vegetarian',
				createdByMemberId: ownerMemberId,
				createdAt: daysAgo(50, 18)
			})
			.onConflictDoNothing()
			.run();

		tx.insert(recipeIngredients)
			.values(
				SEED_LONG_STEP.ingredients.map((ingredient, sortOrder) => ({
					id: sid('ing', `risotto-${ingredient.key}`),
					recipeId: risottoId,
					name: ingredient.name,
					quantity: ingredient.quantity,
					unit: ingredient.unit,
					note: ingredient.note,
					sortOrder
				}))
			)
			.onConflictDoNothing()
			.run();

		tx.insert(recipeSteps)
			.values(
				SEED_LONG_STEP.steps.map((step, sortOrder) => ({
					id: sid('step', `risotto-${sortOrder}`),
					recipeId: risottoId,
					text: step.text,
					ingredientsSet: true,
					sortOrder
				}))
			)
			.onConflictDoNothing()
			.run();

		tx.insert(recipeStepIngredients)
			.values(
				SEED_LONG_STEP.steps.flatMap((step, at) =>
					step.links.map((link, sortOrder) => ({
						id: sid('uses', `risotto-${at}:${link.ingredient}:${link.phrase}`),
						stepId: sid('step', `risotto-${at}`),
						ingredientId: sid('ing', `risotto-${link.ingredient}`),
						quantity: link.quantity ?? null,
						phrase: link.phrase,
						amountPhrase: null,
						sortOrder
					}))
				)
			)
			.onConflictDoNothing()
			.run();
	}

	// Keyed by date and slot, not by "today": re-running next week plans that
	// week's meals instead of skipping every insert and leaving the plan in the
	// past. (`UNIQUE(householdId, date, slot)` keeps a meal you planned yourself
	// untouched.) Tomorrow gets a breakfast as well as a dinner, so the day that
	// holds two — the shape the week's rows label — is in the demo data too.
	tx.insert(meals)
		.values([
			{
				id: sid('meal', `${today}:dinner`),
				householdId,
				date: today,
				slot: 'dinner',
				recipeId: pastaId,
				cookMemberId: housemateMemberId,
				createdByMemberId: housemateMemberId
			},
			{
				id: sid('meal', `${addDays(today, 1)}:breakfast`),
				householdId,
				date: addDays(today, 1),
				slot: 'breakfast',
				title: 'Pancakes',
				cookMemberId: housemateMemberId,
				createdByMemberId: housemateMemberId
			},
			{
				id: sid('meal', `${addDays(today, 1)}:dinner`),
				householdId,
				date: addDays(today, 1),
				slot: 'dinner',
				recipeId: curryId,
				cookMemberId: ownerMemberId,
				createdByMemberId: ownerMemberId
			},
			{
				id: sid('meal', `${addDays(today, 2)}:dinner`),
				householdId,
				date: addDays(today, 2),
				slot: 'dinner',
				title: 'Leftovers night',
				createdByMemberId: ownerMemberId
			}
		])
		.onConflictDoNothing()
		.run();

	/* ── Tasks ───────────────────────────────────────────────────────────────
	 * One per state the Tasks screen renders: overdue, due today, upcoming,
	 * undated one-off (→ SPEC §5.1). Points are the canonical presets
	 * 5/10/20/40 (→ DECISIONS #2).
	 *
	 * The reminder flags are seeded too, so the [4e] lifecycle is walkable
	 * without waiting for a morning (→ SPEC §5.6): "Water the plants" is due
	 * today and unnudged, "Clean the fridge" slipped yesterday with only its due
	 * nudge spent, and "Change the bedsheets" has had both and must stay silent.
	 * The first tick past 08:00 household-local sends the first two.
	 */

	tx.insert(tasks)
		.values([
			{
				id: sid('task', 'bedsheets'),
				createdAt: daysAgo(30, 9),
				householdId,
				name: 'Change the bedsheets',
				points: 10,
				recurUnit: 'month',
				recurInterval: 1,
				dueDate: addDays(today, -3),
				assigneeMemberId: housemateMemberId,
				rotate: true,
				// Both nudges already went out for this occurrence (→ SPEC §5.6).
				dueReminderSentAt: daysAgo(3, 8),
				overdueReminderSentAt: daysAgo(2, 8),
				createdByMemberId: ownerMemberId
			},
			{
				id: sid('task', 'plants'),
				createdAt: daysAgo(29, 9),
				householdId,
				name: 'Water the plants',
				points: 10,
				recurUnit: 'week',
				recurInterval: 1,
				dueDate: today,
				dueReminderSentAt: daysAgo(0, 8),
				assigneeMemberId: ownerMemberId,
				// No flags: this is the due nudge, waiting for the next tick.
				createdByMemberId: ownerMemberId
			},
			{
				id: sid('task', 'fridge'),
				createdAt: daysAgo(28, 9),
				householdId,
				name: 'Clean the fridge',
				points: 20,
				recurUnit: 'month',
				recurInterval: 1,
				dueDate: addDays(today, -1),
				// Keeps to the schedule, the same weekday of the same week every month
				// (→ SPEC §5.2, plan 39), so the list and the sheet show one.
				scheduleAnchor: addDays(today, -1),
				scheduleBy: 'weekday',
				// "Anyone", so the overdue nudge goes to every opted-in member.
				dueReminderSentAt: daysAgo(1, 8),
				// Stamped as sent, like every seeded nudge that is already due: the
				// minute sweep would otherwise send it on the first tick after boot and
				// change the row under a screenshot (→ plan 17).
				overdueReminderSentAt: daysAgo(0, 8),
				createdByMemberId: housemateMemberId
			},
			{
				id: sid('task', 'towels'),
				createdAt: daysAgo(27, 9),
				householdId,
				name: 'Wash the towels',
				points: 20,
				recurUnit: 'week',
				recurInterval: 2,
				dueDate: addDays(today, 2),
				assigneeMemberId: housemateMemberId,
				createdByMemberId: housemateMemberId
			},
			{
				id: sid('task', 'bins'),
				createdAt: daysAgo(26, 9),
				householdId,
				name: 'Take out the bins',
				points: 5,
				recurUnit: 'week',
				recurInterval: 1,
				dueDate: addDays(today, 1),
				// NULL assignee = "Anyone".
				rotate: false,
				createdByMemberId: ownerMemberId
			},
			{
				id: sid('task', 'recycling'),
				createdAt: daysAgo(25, 9),
				householdId,
				name: 'Take out the recycling',
				points: 5,
				recurUnit: 'none',
				dueDate: addDays(today, 4),
				assigneeMemberId: ownerMemberId,
				createdByMemberId: ownerMemberId
			},
			{
				id: sid('task', 'lightbulb'),
				createdAt: daysAgo(24, 9),
				householdId,
				name: 'Replace the hallway bulb',
				points: 5,
				recurUnit: 'none',
				// Undated one-off — renders last, under the dated sections.
				createdByMemberId: housemateMemberId
			}
		])
		.onConflictDoNothing()
		.run();

	/* ── History & points ────────────────────────────────────────────────────
	 * Names and points are snapshots: they survive task/member deletion
	 * (→ docs/DATA-MODEL.md). Spread over recent days so the history feed has
	 * day groups and the leaderboard has a gap to show.
	 */

	tx.insert(taskCompletions)
		.values([
			{ id: sid('done', '1'), householdId, taskId: sid('task', 'bins'), taskName: 'Take out the bins', points: 5, memberId: ownerMemberId, memberName: ownerName, completedAt: daysAgo(0, 7) }, // prettier-ignore
			{ id: sid('done', '2'), householdId, taskId: sid('task', 'plants'), taskName: 'Water the plants', points: 10, memberId: housemateMemberId, memberName: housemateName, completedAt: daysAgo(0, 10) }, // prettier-ignore
			{ id: sid('done', '3'), householdId, taskId: sid('task', 'towels'), taskName: 'Wash the towels', points: 20, memberId: ownerMemberId, memberName: ownerName, completedAt: daysAgo(1, 18) }, // prettier-ignore
			{ id: sid('done', '4'), householdId, taskId: null, taskName: 'Clean the bathroom', points: 20, memberId: housemateMemberId, memberName: housemateName, completedAt: daysAgo(2, 11) }, // prettier-ignore
			{ id: sid('done', '5'), householdId, taskId: sid('task', 'bins'), taskName: 'Take out the bins', points: 5, memberId: ownerMemberId, memberName: ownerName, completedAt: daysAgo(4, 8) }, // prettier-ignore
			{ id: sid('done', '6'), householdId, taskId: null, taskName: 'Vacuum living room', points: 10, memberId: ownerMemberId, memberName: ownerName, completedAt: daysAgo(5, 16) }, // prettier-ignore
			{ id: sid('done', '7'), householdId, taskId: sid('task', 'bedsheets'), taskName: 'Change the bedsheets', points: 10, memberId: ownerMemberId, memberName: ownerName, completedAt: daysAgo(6, 12) }, // prettier-ignore
			{ id: sid('skip', '1'), householdId, taskId: sid('task', 'towels'), taskName: 'Wash the towels', points: 0, action: 'skipped', memberId: housemateMemberId, memberName: housemateName, completedAt: daysAgo(7, 9) } // prettier-ignore
		])
		.onConflictDoNothing()
		.run();

	/* ── The raccoon album (→ plan 35) ───────────────────────────────────────
	 * The owner has met a handful, one of each frame: all year, one season, a
	 * blend of seasons, a special day. The snowman is still "New", so the badge
	 * shows too. Everyone else starts with an empty album, as a real member does.
	 */

	const met: Array<[raccoon: string, daysAgo: number, seen: number, noticed: boolean]> = [
		['welcome-a', 60, 14, true],
		['reading', 58, 9, true],
		['sports', 41, 6, true],
		['phone', 33, 4, true],
		['cards', 20, 3, true],
		['sleeping', 55, 22, true],
		['reminder-upcoming', 50, 11, true],
		['tea', 30, 5, true],
		['tennis', 12, 2, true],
		['beach', 45, 3, true],
		['halloween', 3, 1, true],
		['snowman', 1, 1, false]
	];
	tx.insert(raccoonSightings)
		.values(
			met.map(([raccoon, ago, seenCount, noticed]) => ({
				id: sid('raccoon', raccoon),
				householdId,
				memberId: ownerMemberId,
				raccoon,
				firstSeenOn: addDays(today, -ago),
				seenCount,
				lastSlot: `${addDays(today, -ago)}#1`,
				noticedAt: noticed ? daysAgo(0, 7) : null
			}))
		)
		.onConflictDoNothing()
		.run();

	// A task each for the --full-house stubs, at different points, so every
	// member stands somewhere on the leaderboard rather than tying at zero.
	const stubs = householdMembers.filter((member) =>
		MEMBER_COLORS.some((color) => member.id === sid('member', color.key))
	);
	if (stubs.length > 0) {
		tx.insert(taskCompletions)
			.values(
				stubs.map((member, index) => ({
					id: sid('done', `stub-${member.id}`),
					householdId,
					taskId: sid('task', 'plants'),
					taskName: 'Water the plants',
					points: 20 - index * 3,
					memberId: member.id,
					memberName: member.displayName,
					completedAt: daysAgo(index + 1, 9 + index)
				}))
			)
			.onConflictDoNothing()
			.run();
	}

	/* ── Expenses (→ plan 29) ─────────────────────────────────────────────
	 * Every membership needs its ledger person; the app makes one with the
	 * membership, but the stub housemate above was inserted by hand. Then a
	 * week of ordinary spending, split equally, and one settle-up — enough to
	 * put a balance on the card and every kind of row in the list.
	 */
	// Every member, not just the two below: a --full-house stub needs one as
	// much as the housemate does, and a real member's existing person makes
	// the insert a no-op.
	for (const member of householdMembers) {
		tx.insert(ledgerPeople)
			.values({
				id: sid('person', member.id),
				householdId,
				memberId: member.id,
				userId: tx
					.select({ userId: members.userId })
					.from(members)
					.where(eq(members.id, member.id))
					.get()?.userId,
				name: member.displayName,
				color: member.color
			})
			.onConflictDoNothing()
			.run();
	}

	const personOf = (memberId: string) =>
		tx
			.select({ id: ledgerPeople.id })
			.from(ledgerPeople)
			.where(eq(ledgerPeople.memberId, memberId))
			.get()?.id ?? '';
	const ownerPerson = personOf(ownerMemberId);
	const housematePerson = personOf(housemateMemberId);
	const both = [...new Set([ownerPerson, housematePerson])];

	const spend = (
		key: string,
		days: number,
		description: string | null,
		category: (typeof expenses.$inferInsert)['category'],
		amountMinor: number,
		paidById: string,
		to?: string,
		among: string[] = both
	) => {
		const id = sid('expense', key);
		const created = tx
			.insert(expenses)
			.values({
				id,
				householdId,
				kind: to ? 'payment' : 'expense',
				description,
				category,
				amountMinor,
				date: addDays(today, -days),
				paidById,
				splitMode: to ? 'amounts' : 'equal',
				createdByMemberId: ownerMemberId,
				updatedByMemberId: ownerMemberId,
				createdAt: daysAgo(days, 19),
				updatedAt: daysAgo(days, 19)
			})
			.onConflictDoNothing()
			.run().changes;
		if (!created) return;

		// Equal halves; the odd cent goes to the first person, as the app does it.
		const owers = to ? [to] : among;
		const each = Math.floor(amountMinor / owers.length);
		tx.insert(expenseShares)
			.values(
				owers.map((personId, index) => ({
					expenseId: id,
					personId,
					shareMinor: each + (index < amountMinor - each * owers.length ? 1 : 0),
					input: null
				}))
			)
			.run();
	};

	// --guests: the weekend with Jonas (→ plan 38), instead of the week below.
	if (guests && housematePerson !== ownerPerson) {
		const jonas = sid('person', 'guest-jonas');
		tx.insert(ledgerPeople)
			.values({
				id: jonas,
				householdId,
				kind: 'guest',
				name: 'Jonas',
				color: '#5C7FA3',
				// A fixed link, so the screenshots of his page [G6] have an address.
				shareToken: SEED_GUEST_TOKEN
			})
			.onConflictDoNothing()
			.run();
		const trip = [ownerPerson, housematePerson, jonas];
		spend('g:hut', 3, 'Hut, two nights', 'travel', 42000, ownerPerson, undefined, trip);
		spend(
			'g:groceries',
			2,
			'Groceries for the hut',
			'groceries',
			9660,
			housematePerson,
			undefined,
			trip
		);
		spend('g:dinner', 1, 'Dinner in Bozen', 'eatingOut', 14400, ownerPerson, undefined, trip);
		spend('g:fuel', 1, 'Fuel and toll', 'transport', 13200, jonas, undefined, trip);
	}

	if (!guests) {
		spend('billa', 0, 'Weekly shop · Billa', 'groceries', 4210, ownerPerson);
		spend('pizza', 0, 'Pizza at Riva', 'eatingOut', 3180, housematePerson);
		spend('soap', 2, 'Dish soap & sponges', 'household', 870, ownerPerson);
		if (housematePerson !== ownerPerson) {
			spend('payment', 2, null, null, 1800, housematePerson, ownerPerson);
		}
		spend('strom', 4, 'Strom · Wien Energie', 'bills', 8640, ownerPerson);
		spend('tickets', 5, 'Wiener Linien · 2 tickets', 'transport', 680, housematePerson);

		// The electricity bill repeats monthly (→ plan 30): a series started from
		// the expense above, next due a month after it, so Recurring [9h] has a row
		// and Strom carries the repeat badge. The sweep logs nothing until then.
		const stromDate = addDays(today, -4);
		const anchorDay = Number(stromDate.slice(8, 10));
		const series = sid('series', 'strom');
		const started = tx
			.insert(expenseRecurrences)
			.values({
				id: series,
				householdId,
				description: 'Strom · Wien Energie',
				category: 'bills',
				amountMinor: 8640,
				paidById: ownerPerson,
				splitMode: 'equal',
				unit: 'month',
				anchorDay,
				nextDate: addRepeat(stromDate, 'month', anchorDay),
				createdByMemberId: ownerMemberId,
				createdAt: daysAgo(4, 19),
				updatedAt: daysAgo(4, 19)
			})
			.onConflictDoNothing()
			.run().changes;
		if (started) {
			tx.insert(expenseRecurrenceShares)
				.values(both.map((personId) => ({ recurrenceId: series, personId, input: null })))
				.run();
			tx.update(expenses)
				.set({ recurrenceId: series })
				.where(eq(expenses.id, sid('expense', 'strom')))
				.run();
		}
	}

	// --history: older spending, a day at a time back to fourteen months ago.
	// Amounts vary by a fixed rule rather than at random, so a re-run writes the
	// same rows; the payer alternates so "Paid by" has something to split.
	if (history) {
		const other = housematePerson;
		const vary = (base: number, day: number) => base + ((day * 37) % 23) * 50 - 500;
		for (let day = 7; day <= 430; day++) {
			const payer = day % 2 ? ownerPerson : other;
			const date = addDays(today, -day);
			const dom = Number(date.slice(8, 10));
			if (day % 7 === 0) {
				spend(`h:billa:${day}`, day, 'Weekly shop · Billa', 'groceries', vary(6400, day), payer);
			}
			if (day % 7 === 3) {
				spend(`h:hofer:${day}`, day, 'Hofer', 'groceries', vary(2800, day), payer);
			}
			if (dom === 1) {
				spend(`h:rent:${day}`, day, 'Miete', 'bills', 98000, ownerPerson);
				spend(`h:internet:${day}`, day, 'Internet · Magenta', 'bills', 3990, other);
			}
			if (dom === 15)
				spend(`h:strom:${day}`, day, 'Strom · Wien Energie', 'bills', vary(8600, day), ownerPerson);
			if (day % 11 === 5) {
				const places = ['Pizza at Riva', 'Figlmüller', 'Ramen · Mochi', 'Heuriger'];
				spend(
					`h:out:${day}`,
					day,
					places[day % places.length],
					'eatingOut',
					vary(4800, day),
					payer
				);
			}
			if (day % 13 === 4)
				spend(`h:dm:${day}`, day, 'dm · Drogerie', 'household', vary(1900, day), payer);
			if (day % 17 === 9)
				spend(`h:tickets:${day}`, day, 'Wiener Linien · 2 tickets', 'transport', 680, payer);
			if (day % 23 === 6) spend(`h:kino:${day}`, day, 'Kino · Votiv', 'leisure', 2400, payer);
			if (day === 120 || day === 300) {
				spend(
					`h:trip:${day}`,
					day,
					day === 120 ? 'Hotel · Salzburg' : 'Ferienwohnung · Grado',
					'travel',
					42000,
					other
				);
			}
			if (dom === 28 && other !== ownerPerson) {
				spend(
					`h:payment:${day}`,
					day,
					null,
					null,
					vary(6000, day),
					day % 2 ? other : ownerPerson,
					day % 2 ? ownerPerson : other
				);
			}
		}
	}

	return {
		householdName: household?.name ?? 'your household',
		members: householdMembers
			.map((member) =>
				member.id === ownerMemberId ? `${member.displayName} (owner)` : member.displayName
			)
			.join(' + ')
	};
});

console.log(`Seeded ${databasePath} for ${email}`);
console.log(`  household  ${seeded.householdName} — ${seeded.members}`);
console.log('  shopping   3 stores · 10 items (2 already checked off)');
console.log(
	'  cooking    3 recipes (one in parts) · meals planned for today, tomorrow and the day after'
);
if (cookbook)
	console.log(
		'  cookbook   13 more tagged recipes (5 with a heart, 10 planned before) · 3 untagged'
	);
console.log('  tasks      7 tasks (overdue · today · upcoming · undated) · 8 history entries');
console.log(
	guests
		? '  expenses   a weekend with Jonas, a guest: 4 expenses split three ways'
		: '  expenses   5 expenses · 1 settle-up · 1 monthly series'
);
if (history) console.log('  history    ~14 months of older expenses and monthly settle-ups');
console.log(`  → ${rowsWritten() - before} rows written; anything already there was left alone.`);

sqlite.close();
