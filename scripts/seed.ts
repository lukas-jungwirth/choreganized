/**
 * Dev seed — demo household data so the later plans have something to render.
 *
 *   npm run db:seed -- you@example.com
 *   npm run db:seed -- you@example.com --full-house
 *   npm run db:seed -- you@example.com --history
 *   npm run db:seed -- you@example.com --guests
 *   npm run db:seed -- you@example.com --cookbook
 *   npm run db:seed -- you@example.com --long-step
 *   npm run db:seed -- you@example.com --full-house --birthdays
 *
 * `--birthdays` gives the housemates birthdays around the day it runs: the first
 * two today, the third tomorrow, so Home shows both of its cards (→ SPEC §15).
 * With the one ordinary housemate that is one card; add `--full-house` for both.
 * The one flag that overwrites: it replaces the housemates' birthdays.
 *
 * `--cookbook` adds thirteen tagged recipes, with hearts and dates they were
 * planned on, and three untagged ones: the library's filters and the sorting
 * pass (→ plans 40 and 41).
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
 * The rows themselves are `src/lib/server/demo/seed.ts`, shared with Settings →
 * Test data (→ DECISIONS #365). This file is the command around them: SvelteKit's
 * virtual modules ($lib, $env) don't resolve outside Vite, so it opens its own
 * connection with the same pragmas as src/lib/server/db/index.ts. Run with
 * Node's native TypeScript support.
 */
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { households, members, user } from '../src/lib/server/db/schema.ts';
import { SEED_HOUSEHOLD_NAME, SEED_TIMEZONE } from '../src/lib/server/demo/data.ts';
import { demoId, seedDemo } from '../src/lib/server/demo/seed.ts';
// Relative and extensioned for the same reason the schema import is.
import { MEMBER_COLORS } from '../src/lib/member-colors.ts';
import { generateInviteCode } from '../src/lib/utils/invite-code.ts';
import { TAB_KEYS } from '../src/lib/utils/tabs.ts';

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

/* ── Household & contents ────────────────────────────────────────────────── */

/**
 * Rows actually written. SQLite counts every row an INSERT touches on this
 * connection, and ON CONFLICT DO NOTHING skips don't count — so the delta across
 * the transaction is exactly "what was new this run".
 */
const rowsWritten = () => sqlite.prepare('select total_changes()').pluck().get() as number;
const before = rowsWritten();

const seeded = db.transaction((tx) => {
	let membership = tx.select().from(members).where(eq(members.userId, owner.id)).get();

	if (!membership) {
		const householdId = crypto.randomUUID();
		tx.insert(households)
			.values({
				id: householdId,
				name: SEED_HOUSEHOLD_NAME,
				inviteCode: generateInviteCode(),
				timezone: SEED_TIMEZONE
			})
			.run();

		membership = tx
			.insert(members)
			.values({
				id: demoId(householdId, 'member', 'owner'),
				householdId,
				userId: owner.id,
				displayName: owner.name.split(' ')[0] || 'You',
				color: MEMBER_COLORS[0].value,
				role: 'owner'
			})
			.returning()
			.get();
	}

	const { householdId, id: ownerMemberId } = membership;
	const roster = seedDemo(tx, householdId, ownerMemberId, {
		tabs: TAB_KEYS,
		album: true,
		fullHouse,
		history,
		guests,
		cookbook,
		longStep,
		birthdays
	});
	const household = tx.select().from(households).where(eq(households.id, householdId)).get();

	return {
		householdName: household?.name ?? 'your household',
		members: roster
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
