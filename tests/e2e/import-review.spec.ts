/**
 * The import's review (→ plan 45, SPEC §4.7): an import opens as the recipe
 * will look, each thing the gate could not vouch for is settled where it
 * stands with one tap, and Save stores what the review showed.
 *
 * Two ways in. A pasted recipe goes through the real import and the fake AI
 * provider (`scripts/fake-ai.ts`): its one question is the either/or. A link
 * import cannot reach a page served by the test run (the fetch guard refuses
 * local addresses, and stays that way), so the drafts with a page behind them
 * are the gate's own output for the Chefkoch fixture page, saved in
 * `tests/fixtures/review-drafts/` (held to the gate by
 * `tests/integration/review-drafts.test.ts`) and put where the import page
 * puts a fresh draft: the tab's `sessionStorage`, under `?draft=<id>`.
 */
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './test';
import { FAKE_PANCAKE_TEXT } from '../../scripts/fake-ai';
import { ACCOUNTS, DATABASE_PATH } from './accounts';

const SAVE = { name: 'Save recipe', exact: true } as const;
/** The page the saved drafts were read from (`tests/integration/review-drafts.test.ts`). */
const LASAGNE_PAGE = 'https://www.chefkoch.de/rezepte/lasagne';
const ORIGINAL = { name: 'Original on chefkoch.de, opens in a new tab' } as const;

/** One saved draft, opened the way the import page opens a fresh one. */
async function openDraft(page: Page, name: string): Promise<string> {
	const id = `e2e${name.replace(/[^a-z]/g, '')}`;
	const draft = JSON.parse(readFileSync(`tests/fixtures/review-drafts/${name}.json`, 'utf8'));
	await page.goto('/cooking/recipes/import');
	await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), {
		key: `recipe-import:${id}`,
		value: JSON.stringify({ v: 1, draft })
	});
	await page.goto(`/cooking/recipes/import?draft=${id}`);
	await expect(page.getByRole('heading', { name: 'Check recipe', level: 1 })).toBeVisible();
	return id;
}

const stored = (page: Page, id: string) =>
	page.evaluate((key) => sessionStorage.getItem(key), `recipe-import:${id}`);

/** The question under a row or step, by the words it starts with. */
const check = (page: Page, text: string | RegExp) =>
	page.locator('[data-open-check]').filter({ hasText: text });

async function deleteRecipe(page: Page, baseURL: string) {
	const id = new URL(page.url()).pathname.split('/').at(-1);
	const deleted = await page.request.post(`/cooking/recipes/${id}?/delete`, {
		form: {},
		headers: { origin: baseURL, 'x-sveltekit-action': 'true' },
		maxRedirects: 0
	});
	expect(deleted.status()).toBeLessThan(400);
}

test.describe('a pasted recipe, through the fake AI', () => {
	test.beforeEach(async ({ page, baseURL }) => {
		const saved = await page.request.post('/settings?/saveAiConnection', {
			form: {
				slot: 'primary',
				provider: 'gemini',
				key: 'fake-gemini-key-0123456789',
				model: 'gemini-flash-latest',
				vision: '1'
			},
			headers: { origin: baseURL!, 'x-sveltekit-action': 'true' }
		});
		expect(saved.ok()).toBe(true);
	});

	test.afterEach(async ({ page, baseURL }) => {
		const removed = await page.request.post('/settings?/removeAiConnection', {
			form: { slot: 'primary' },
			headers: { origin: baseURL!, 'x-sveltekit-action': 'true' }
		});
		expect(removed.ok()).toBe(true);
	});

	async function paste(page: Page) {
		await page.goto('/cooking/recipes/import?mode=text');
		await page.getByLabel('Recipe text').fill(FAKE_PANCAKE_TEXT);
		await page.getByRole('button', { name: 'Extract recipe' }).click();
		await expect(page).toHaveURL(/\?draft=[a-z0-9]+$/);
		await expect(page.getByRole('heading', { name: 'Check recipe', level: 1 })).toBeVisible();
	}

	test('opens on the review, settles the choice, survives a reload, and saves it', async ({
		page,
		baseURL
	}) => {
		await paste(page);
		const id = new URL(page.url()).searchParams.get('draft')!;

		// The recipe as it will look: parts, notes, the linked words; one question.
		await expect(page.getByText('Gemini pancakes')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Batter', level: 3 }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: '1 thing to check' })).toBeVisible();
		await expect(page.locator('.linked', { hasText: 'flour' })).toHaveCount(1);
		await expect(page.getByText('Made with AI. Check it over before saving.')).toBeVisible();
		// The banner claims no match with anything: it asks for a look.
		await expect(page.getByText('Have a quick look that everything was read right.')).toBeVisible();
		// A paste comes from no page: there is nothing to link to.
		await expect(page.getByRole('link', { name: /^Original on/ })).toHaveCount(0);

		await check(page, 'Which do you use?').getByRole('button', { name: 'cherries' }).click();
		await expect(page.getByText('Nothing left to check')).toBeVisible();

		// A reload, or the app coming back from the background, keeps the answer.
		await page.reload();
		await expect(page.getByText('Nothing left to check')).toBeVisible();
		await expect(page.getByRole('button', { name: /^cherries.*Edit$/ })).toContainText(
			'or berries'
		);

		await page.getByRole('button', SAVE).click();
		await expect(page.getByRole('heading', { name: 'Gemini pancakes', level: 1 })).toBeVisible();
		await expect(page.locator('.ingredients li', { hasText: 'Cherries' })).toContainText(
			'or berries'
		);
		// Saved: the draft is gone from the tab.
		expect(await stored(page, id)).toBeNull();
		await deleteRecipe(page, baseURL!);
	});

	test('Save straight away, with the question open, stores what the draft had', async ({
		page,
		baseURL
	}) => {
		await paste(page);
		await expect(page.getByRole('button', { name: '1 thing to check' })).toBeVisible();
		await page.getByRole('button', SAVE).click();

		await expect(page.getByRole('heading', { name: 'Gemini pancakes', level: 1 })).toBeVisible();
		await expect(page.locator('.ingredients li', { hasText: 'Berries' })).toContainText(
			'or cherries'
		);
		await expect(page.getByRole('heading', { name: 'Sauce' }).first()).toBeVisible();
		await deleteRecipe(page, baseURL!);
	});
});

test('the Chefkoch lasagne: the page’s amount, the other choice, a sentence put back', async ({
	page,
	baseURL
}) => {
	const id = await openDraft(page, 'lasagne');
	await expect(page.getByRole('button', { name: '2 things to check' })).toBeVisible();
	// Where it came from, as the recipe will link it (DECISIONS #353).
	const source = page.getByRole('link', ORIGINAL);
	await expect(source).toHaveAttribute('href', LASAGNE_PAGE);
	await expect(source).toHaveAttribute('target', '_blank');

	// The amount: the page says 500 g, the AI read 50 g. Keep the page's.
	const amount = check(page, 'The page says “500 g Rinderhackfleisch”');
	await expect(amount).toContainText('The AI read 50 g.');
	await amount.getByRole('button', { name: 'Keep 500 g' }).click();
	await expect(page.getByRole('button', { name: '1 thing to check' })).toBeVisible();

	// Reload mid-review: the answer stays, the other question is still open.
	await page.reload();
	await expect(page.getByRole('button', { name: '1 thing to check' })).toBeVisible();
	await expect(check(page, 'The page says “500 g')).toHaveCount(0);

	// The either/or: Gemüsebrühe, and Rotwein goes to the note.
	await check(page, 'Which do you use?').getByRole('button', { name: 'Gemüsebrühe' }).click();
	await expect(page.getByText('Nothing left to check')).toBeVisible();

	// Left out: the variations, put back after the last step, as on the page.
	await page.getByRole('button', { name: /^Left out of the steps/ }).click();
	const left = page.getByRole('listitem').filter({ hasText: 'Variationen:' });
	await left.getByRole('button', { name: 'Put back' }).click();
	await expect(page.locator('ol.steps li').last()).toContainText('Variationen:');

	await page.getByRole('button', SAVE).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Lasagne');
	// The link came along: the recipe names its page, quietly, on the meta line.
	const original = page.getByRole('link', ORIGINAL);
	await expect(original).toHaveText(/^Original on chefkoch\.de/);
	await expect(original).toHaveAttribute('href', LASAGNE_PAGE);
	await expect(original).toHaveAttribute('rel', 'noopener noreferrer');
	const broth = page.locator('.ingredients li', { hasText: 'oder Rotwein' });
	await expect(broth).toContainText('Gemüsebrühe');
	await expect(page.locator('.ingredients li', { hasText: 'Rinderhackfleisch' })).toContainText(
		'500 g'
	);
	await expect(page.locator('.step-text').last()).toContainText('Variationen:');
	expect(await stored(page, id)).toBeNull();
	await deleteRecipe(page, baseURL!);
});

test('every kind of question is settled with one tap', async ({ page, baseURL }) => {
	await openDraft(page, 'kinds');
	await expect(page.getByRole('button', { name: '6 things to check' })).toBeVisible();

	await check(page, 'The page says “1 Zwiebel(n)”').getByRole('button', { name: 'Keep' }).click();
	await check(page, 'Also on the page: “1 Bund Thymian”')
		.getByRole('button', { name: 'Remove' })
		.click();
	await check(page, 'The page says: “Das Hackfleisch dazugeben')
		.getByRole('button', { name: 'Use the page’s text' })
		.click();
	await check(page, 'New unit: Kugeln. Add it?').getByRole('button', { name: 'Add it' }).click();
	await check(page, 'The AI read 50 g.').getByRole('button', { name: 'Use 50 g' }).click();
	await check(page, 'Which do you use?').getByRole('button', { name: 'Rotwein' }).click();

	await expect(page.getByText('Nothing left to check')).toBeVisible();
	await expect(page.getByRole('button', { name: /^Thymian.*Edit$/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Mozzarella.*Edit$/ })).toContainText('2 Kugeln');

	await page.getByRole('button', SAVE).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Lasagne');
	await expect(page.locator('.ingredients li', { hasText: 'Mozzarella' })).toContainText(
		'2 Kugeln'
	);
	await expect(page.locator('.ingredients li', { hasText: 'Rinderhackfleisch' })).toContainText(
		'50 g'
	);
	await expect(page.locator('.ingredients li', { hasText: 'Thymian' })).toHaveCount(0);
	await expect(page.locator('.step-text').nth(2)).toContainText('Das Hackfleisch dazugeben');
	await deleteRecipe(page, baseURL!);

	// The word was the household's on purpose: taken out again for the journeys after this one.
	const db = new Database(DATABASE_PATH, { readonly: true });
	let units: { id: string }[];
	try {
		units = db
			.prepare(
				`select household_units.id from household_units
				 join members on members.household_id = household_units.household_id
				 join user on user.id = members.user_id
				 where user.email = ? and household_units.word = 'Kugeln'`
			)
			.all(ACCOUNTS[0].email) as { id: string }[];
	} finally {
		db.close();
	}
	expect(units).toHaveLength(1);
	for (const { id } of units) {
		const removed = await page.request.post('/settings?/removeUnit', {
			form: { id },
			headers: { origin: baseURL!, 'x-sveltekit-action': 'true' }
		});
		expect(removed.ok()).toBe(true);
	}
});

test('a page with no method and no servings: set the people, save without steps', async ({
	page,
	baseURL
}) => {
	await openDraft(page, 'no-method');
	await expect(page.getByRole('button', { name: '3 things to check' })).toBeVisible();
	await expect(page.getByText('For how many people?')).toBeVisible();
	const more = page.getByRole('button', { name: 'Increase servings' });
	for (let i = 0; i < 4; i++) await more.click();
	await check(page, 'This page has no method.')
		.getByRole('button', { name: 'Save without' })
		.click();
	await expect(page.getByRole('button', { name: '1 thing to check' })).toBeVisible();

	await page.getByRole('button', SAVE).click();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Lasagne');
	await expect(page.getByText('Serves 4')).toBeVisible();
	await deleteRecipe(page, baseURL!);
});

test('tapping a row edits that one row; "Edit everything" keeps the draft', async ({ page }) => {
	const id = await openDraft(page, 'clean');
	// Nothing asked is not "nothing to check": the banner says it was read
	// automatically and asks for a look, never that it matches the page.
	await expect(page.getByText('Imported automatically')).toBeVisible();
	await expect(page.getByText('Have a quick look that everything was read right.')).toBeVisible();
	await expect(page.getByText(/match/i)).toHaveCount(0);
	// Save is the bar at the bottom, not a button in the header.
	await expect(page.locator('header').getByRole('button', { name: /save/i })).toHaveCount(0);

	await page.getByRole('button', { name: /^Speck.*Edit$/ }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByRole('textbox', { name: 'Number' }).fill('150');
	await sheet.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByRole('button', { name: /^Speck.*Edit$/ })).toContainText('150 g');

	// A step opens as the editor's does: its text, then its ingredients and its
	// timer, each one tap further and back to the step (DECISIONS #356).
	await page.getByRole('button', { name: 'Edit step 2' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Ingredients for step 2' }).click();
	await expect(page.getByRole('dialog', { name: 'Tap a word to link it' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: 'Text' })).toBeVisible();
	await page.getByRole('dialog').getByRole('button', { name: 'Timer for step 2' }).click();
	await page.getByRole('dialog').getByLabel('Minutes', { exact: true }).fill('3');
	await page.getByRole('dialog').getByRole('button', { name: 'Save timer' }).click();
	await expect(
		page.getByRole('dialog', { name: 'Text' }).getByRole('button', { name: 'Timer for step 2' })
	).toContainText('3:00');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);

	// "Go through" walks the steps: Next on each, Done on the last.
	await page.getByRole('button', { name: 'Go through the steps one by one' }).click();
	const total = await page.locator('ol.steps > li').count();
	for (let at = 1; at < total; at++) {
		await expect(page.getByRole('dialog')).toContainText(`Step ${at}`);
		await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click();
	}
	await expect(page.getByRole('dialog')).toContainText(`Step ${total}`);
	await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);

	await page.getByRole('button', { name: 'Edit everything' }).click();
	await expect(page).toHaveURL(new RegExp(`\\?draft=${id}&edit=1$`));
	await expect(page.getByRole('button', { name: /^Speck 150 g/ })).toBeVisible();
	await page.getByRole('textbox', { name: 'Recipe name' }).fill('Lasagne vom Sonntag');

	// A reload in the editor keeps it too, and Cancel goes back to the review.
	await page.reload();
	await expect(page.getByRole('textbox', { name: 'Recipe name' })).toHaveValue(
		'Lasagne vom Sonntag'
	);
	await page.getByRole('link', { name: 'Cancel' }).click();
	await expect(page.getByRole('heading', { name: 'Check recipe', level: 1 })).toBeVisible();
	await expect(page.getByText('Lasagne vom Sonntag')).toBeVisible();

	// Discard drops it: the address now finds nothing.
	await page.getByRole('button', { name: 'Discard' }).click();
	await expect(page).toHaveURL(/\/cooking\/recipes$/);
	expect(await stored(page, id)).toBeNull();
	await page.goto(`/cooking/recipes/import?draft=${id}`);
	await expect(page.getByText('This import is no longer here.')).toBeVisible();
});

/**
 * The AI left the author out of the name (DECISIONS #354): the page's title is
 * offered under it, one tap away, and is not one of the things to check.
 */
test('the page’s own title is one tap away, and no question', async ({ page, baseURL }) => {
	await openDraft(page, 'clean');
	// The title offered back is no question: the banner counts nothing.
	await expect(page.getByText('Imported automatically')).toBeVisible();
	await expect(page.getByRole('button', { name: /to check$/ })).toHaveCount(0);
	const title = 'Lasagne alla Bolognese mit Béchamelsoße von Callista';
	const offer = page.getByText(`On the page: “${title}”`);
	await expect(offer).toBeVisible();

	await page.getByRole('button', { name: 'Use that' }).click();
	await expect(offer).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Edit name, time and servings' })).toHaveText(
		title
	);
	await expect(page.getByRole('button', { name: /to check$/ })).toHaveCount(0);

	await page.getByRole('button', SAVE).click();
	await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
	await deleteRecipe(page, baseURL!);
});

test('the link to the original is changed and taken away in the editor', async ({
	page,
	baseURL
}) => {
	await openDraft(page, 'clean');
	await page.getByRole('button', SAVE).click();
	// The recipe itself, not the review (which shows the same link).
	await expect(page).toHaveURL(/\/cooking\/recipes\/[\w-]+$/);
	await expect(page.getByRole('link', ORIGINAL)).toHaveAttribute('href', LASAGNE_PAGE);
	const recipe = page.url();

	// Changed by hand: another page, typed as people copy it.
	await page.goto(`${recipe}/edit`);
	const field = page.getByRole('textbox', { name: 'Link to the original recipe' });
	await expect(field).toHaveValue(LASAGNE_PAGE);
	await field.fill('https://www.gutekueche.at/lasagne-rezept-1234');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page).toHaveURL(recipe);
	const moved = page.getByRole('link', {
		name: 'Original on gutekueche.at, opens in a new tab'
	});
	await expect(moved).toHaveAttribute('href', 'https://www.gutekueche.at/lasagne-rezept-1234');

	// Emptied: the recipe has none, and says nothing about it.
	await page.goto(`${recipe}/edit`);
	await field.fill('');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page).toHaveURL(recipe);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: /^Original on/ })).toHaveCount(0);
	await deleteRecipe(page, baseURL!);
});

/**
 * Review of PR #197: the link changed in "Edit everything" is the review's,
 * through Cancel and back; one typed without https:// is taken as a link,
 * and one that is no link shows nothing and is fixed in the editor.
 */
test('"Edit everything" keeps the link as changed there, and a bad one is fixed there', async ({
	page
}) => {
	const id = await openDraft(page, 'clean');
	const field = page.getByRole('textbox', { name: 'Link to the original recipe' });

	// Cleared, Cancel: the review has none, and the editor opens on none again.
	await page.getByRole('button', { name: 'Edit everything' }).click();
	await field.fill('');
	await page.getByRole('link', { name: 'Cancel' }).click();
	await expect(page.getByRole('heading', { name: 'Check recipe', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: /^Original on/ })).toHaveCount(0);
	await page.reload();
	await page.getByRole('button', { name: 'Edit everything' }).click();
	await expect(field).toHaveValue('');

	// Typed as people copy it, without https://: the browser lets it through.
	await field.fill('gutekueche.at/lasagne');
	await page.getByRole('link', { name: 'Cancel' }).click();
	await expect(page.getByRole('heading', { name: 'Check recipe', level: 1 })).toBeVisible();
	await expect(
		page.getByRole('link', { name: 'Original on gutekueche.at, opens in a new tab' })
	).toHaveAttribute('href', 'https://gutekueche.at/lasagne');

	// No link at all: the review shows nothing for it, and Save opens the editor on it.
	await page.getByRole('button', { name: 'Edit everything' }).click();
	await field.fill('javascript:alert(1)');
	await page.getByRole('link', { name: 'Cancel' }).click();
	await expect(page.getByRole('heading', { name: 'Check recipe', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: /^Original on/ })).toHaveCount(0);
	await expect(page.locator('.meta')).not.toContainText(/·\s*$/);
	await page.getByRole('button', SAVE).click();
	await expect(field).toBeVisible();
	await expect(field).toHaveValue('javascript:alert(1)');
	await expect(
		page.getByText('That link does not look right.', { exact: false }).first()
	).toBeVisible();
	await page.goto(`/cooking/recipes/import?draft=${id}`);
});
