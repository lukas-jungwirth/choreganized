/**
 * The test accounts (→ tests/e2e/setup.ts), each with a seeded household
 * (→ scripts/seed.ts): `owner` is the one the e2e journeys sign in as and
 * mutate, `visual` is screenshotted and never touched, and the others hold what
 * those two don't show (→ docs/TESTING.md "End-to-end").
 */
import type { TabKey } from '../../src/lib/utils/tabs';
import {
	SEED_HOUSEHOLD_NAME,
	SEED_HOUSEMATE_NAME,
	SEED_ITEM_NAMES,
	SEED_RECIPE_NAMES,
	SEED_CHECKLIST_ITEMS,
	SEED_CHECKLIST_NAME,
	SEED_STORE_NAMES
} from '../../src/lib/server/demo/data';

/**
 * The database the server under test opens — and the one the setup project
 * seeds. `playwright.config.ts` hands it to `scripts/e2e-server.ts`; with an
 * external server (`PLAYWRIGHT_BASE_URL`) set `E2E_DATABASE_PATH` to that
 * server's file, or the seed lands in the wrong one.
 */
export const DATABASE_PATH = process.env.E2E_DATABASE_PATH ?? 'data/e2e/choreganized.db';

export type Account = {
	key: 'owner' | 'visual' | 'guests' | 'fullhouse' | 'cookbook' | 'cook' | 'fewtabs' | 'birthdays';
	name: string;
	email: string;
	password: string;
	/** Extra `scripts/seed.ts` flags for this household. */
	seed?: string[];
	/** Tabs its owner turned off (→ SPEC §14), posted by the setup after the seed. */
	off?: TabKey[];
	/**
	 * Its birthday is whatever day the tests run on. Without a chore to remind
	 * them of, a member's raccoon is drawn by their random id, so no two runs
	 * would show the same Home; the birthday raccoon comes before any draw.
	 */
	birthdayToday?: boolean;
};

export const ACCOUNTS: Account[] = [
	{ key: 'owner', name: 'Lukas Test', email: 'owner@e2e.test', password: 'e2e-password-owner' },
	{ key: 'visual', name: 'Visual Test', email: 'visual@e2e.test', password: 'e2e-password-visual' },
	/**
	 * The sketch's weekend with Jonas (→ plan 38, `--guests`): a guest on the
	 * balance card, screenshotted like `visual` and, like it, never touched.
	 */
	{
		key: 'guests',
		name: 'Lukas Guests',
		email: 'guests@e2e.test',
		password: 'e2e-password-guests',
		seed: ['--guests']
	},
	/**
	 * As many members as there are colours (`--full-house`): the screens that
	 * list everybody, screenshotted at their widest. Unmutated, like `visual`.
	 */
	{
		key: 'fullhouse',
		name: 'Lukas Full House',
		email: 'fullhouse@e2e.test',
		password: 'e2e-password-fullhouse',
		seed: ['--full-house']
	},
	/**
	 * The recipe-filters sketch's library (`--cookbook`, → plan 40): fifteen
	 * tagged recipes, some hearted, some planned before. The filter journeys
	 * only read it (a filter is a URL), and the screenshots are taken of it.
	 */
	{
		key: 'cookbook',
		name: 'Lukas Cookbook',
		email: 'cookbook@e2e.test',
		password: 'e2e-password-cookbook',
		seed: ['--cookbook']
	},
	/**
	 * Cook mode's long step (→ plan 47, `--long-step`): a risotto with a
	 * 400-character step, in a household of its own so the library every other
	 * screenshot shows is unchanged. Only read, by the visual shot and the e2e
	 * check that it fits a phone screen.
	 */
	{
		key: 'cook',
		name: 'Lukas Cook',
		email: 'cook@e2e.test',
		password: 'e2e-password-cook',
		seed: ['--long-step']
	},
	/**
	 * A household with two tabs, Lists and Expenses (→ SPEC §14): what Home and
	 * the tab bar look like with half the app turned off. Screenshots only.
	 */
	{
		key: 'fewtabs',
		name: 'Lukas Few Tabs',
		email: 'fewtabs@e2e.test',
		password: 'e2e-password-fewtabs',
		off: ['cooking', 'tasks'],
		birthdayToday: true
	},
	/**
	 * Two housemates' birthday today and a third's tomorrow (`--birthdays`, →
	 * SPEC §15). Read by its journey, never changed.
	 */
	{
		key: 'birthdays',
		name: 'Lukas Birthdays',
		email: 'birthdays@e2e.test',
		password: 'e2e-password-birthdays',
		seed: ['--full-house', '--birthdays']
	}
];

export const storageStateFor = (key: Account['key']) => `tests/.auth/${key}.json`;

/** What the seed script gives every household (→ src/lib/server/demo/data.ts). */
export const SEED = {
	householdName: SEED_HOUSEHOLD_NAME,
	housemate: SEED_HOUSEMATE_NAME,
	stores: SEED_STORE_NAMES,
	checklist: SEED_CHECKLIST_NAME,
	checklistItems: SEED_CHECKLIST_ITEMS,
	items: SEED_ITEM_NAMES,
	recipes: SEED_RECIPE_NAMES
};
