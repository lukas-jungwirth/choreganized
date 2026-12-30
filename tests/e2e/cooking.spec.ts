/**
 * Library → recipe → cook mode (→ SPEC §4.3, §4.5, §4.6): the deep-linkable
 * routes, stepped through the way a phone on the counter does.
 */
import Database from 'better-sqlite3';
import { expect, test, type Page } from './test';
import { ACCOUNTS, DATABASE_PATH, SEED, storageStateFor } from './accounts';
import { at, carry } from './drag';
import { finger } from './touch';

/** The same address at step `n` (cook mode opens on Get ready, → plan 47). */
function withStep(address: string, n: number): string {
	const url = new URL(address);
	url.searchParams.set('step', String(n));
	return url.href;
}

/** The timers still running for the e2e account, straight from the database. */
function runningTimers(): { id: string }[] {
	const db = new Database(DATABASE_PATH, { readonly: true });
	try {
		return db
			.prepare(
				`select cook_timers.id from cook_timers join user on user.id = cook_timers.user_id
				 where user.email = ? and cook_timers.canceled_at is null`
			)
			.all(ACCOUNTS[0].email) as { id: string }[];
	} finally {
		db.close();
	}
}

/**
 * Every timer a test started is stopped after it, passed or failed (→ DECISIONS #263).
 * The household is shared with every spec after this one, and a timer left running
 * puts its bar on every screen (over the empty space the Tasks swipe test touches)
 * and its ring in place of the step's "Start 2:00 timer" button a retry looks for.
 */
test.afterEach(async ({ page }) => {
	for (const { id } of runningTimers()) {
		expect((await page.request.delete(`/api/timers/${id}`)).ok()).toBe(true);
	}
});

test('open a recipe and step through cook mode', async ({ page }) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await expect(page).toHaveURL(/\/cooking\/recipes\/[^/]+$/);
	await expect(page.getByRole('heading', { name: SEED.recipes.curry, level: 1 })).toBeVisible();

	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await expect(page).toHaveURL(/\/cook$/);
	// Get ready comes first (→ plan 47); Start cooking is step 1.
	await expect(page.getByRole('heading', { name: 'Get ready', level: 2 })).toBeVisible();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await expect(page.getByText(/^Step 1 of \d+$/)).toBeVisible();
	await expect(page).toHaveURL(/\/cook\?step=1$/);

	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByText(/^Step 2 of \d+$/)).toBeVisible();

	// Cook mode is the one dark screen whatever the theme (→ SPEC §10): the
	// browser chrome for the *light* scheme is the dark cook surface, not the
	// app's cream (`CHROME.cookBg` in src/lib/theme.ts).
	await expect(
		page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')
	).toHaveAttribute('content', '#22201C');
});

test('a recipe opens with the way into cook mode on top, one way to the list, no byline', async ({
	page
}) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await expect(page.getByRole('heading', { name: SEED.recipes.curry, level: 1 })).toBeVisible();

	// Cook sits beside Add to plan, above the ingredients — reachable without a
	// scroll past the whole method (→ DECISIONS #345).
	const cook = page.getByRole('link', { name: 'Cook', exact: true });
	await expect(cook).toHaveCount(1);
	const ingredients = page.getByRole('heading', { name: 'Ingredients', level: 2 });
	const cookBox = await cook.boundingBox();
	const ingredientsBox = await ingredients.boundingBox();
	expect(cookBox!.y).toBeLessThan(ingredientsBox!.y);
	expect(cookBox!.y + cookBox!.height).toBeLessThan(page.viewportSize()!.height);

	// The picker has one door, beside the ingredients; the basket is gone.
	await expect(page.getByRole('button', { name: /shopping list/i })).toHaveCount(0);
	const addToList = page.getByRole('button', { name: 'Add to list' });
	await expect(addToList).toHaveCount(1);
	// …and being the only one, it's a thumb's size: 44px tall, though it still
	// reads as text — the box is wider and taller than the words it holds.
	const target = (await addToList.boundingBox())!;
	expect(target.height).toBeGreaterThanOrEqual(44);
	const x = target.x + target.width / 2;
	for (const y of [target.y + 2, target.y + target.height - 2]) {
		const hit = await page.evaluate(
			([px, py]) => document.elementFromPoint(px, py)?.closest('button')?.textContent?.trim(),
			[x, y]
		);
		expect(hit, `tap at y=${y}`).toBe('Add to list');
	}

	// Who added the recipe isn't on it.
	await expect(page.getByText(/^Added by /)).toHaveCount(0);
});

test('the week shows this week and next', async ({ page }) => {
	await page.goto('/cooking');
	await expect(page.getByRole('heading', { name: 'Cooking', level: 1 })).toBeVisible();
	await expect(page.getByRole('link', { name: /Browse all/ })).toBeVisible();
});

test('swiping the week sideways switches between this week and next (#84)', async ({ page }) => {
	await page.goto('/cooking');
	const weeks = page.getByRole('navigation', { name: 'Which week' });
	const current = weeks.getByRole('link', { name: /^This week/ });
	const next = weeks.getByRole('link', { name: /^Next week/ });
	await expect(current).toHaveAttribute('aria-current', 'page');
	const meals = page.locator('ul.days');
	const swipeAcross = finger(page);

	// A scroll that drifts sideways, and a swipe from the screen's edge (the
	// system's back gesture), leave the week where it is.
	await swipeAcross(meals, -90, 240);
	await swipeAcross(meals, -150, 0, 380);
	await expect(page).toHaveURL(/\/cooking$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);

	// Leftwards: on to next week.
	await swipeAcross(meals, -150);
	await expect(page).toHaveURL(/\/cooking\?week=\d{4}-\d{2}-\d{2}$/);
	await expect(next).toHaveAttribute('aria-current', 'page');
	await expect(page.getByRole('dialog')).toHaveCount(0);

	// Leftwards again: there is no week after next to go to.
	await swipeAcross(meals, -150);
	await expect(next).toHaveAttribute('aria-current', 'page');

	// Rightwards: back to this week, on the tab's one address.
	await swipeAcross(meals, 150);
	await expect(page).toHaveURL(/\/cooking$/);
	await expect(current).toHaveAttribute('aria-current', 'page');
});

test('a step’s own timer, set in the form, is the one cook mode offers by name', async ({
	page
}) => {
	await page.goto('/cooking/recipes/new');
	await page.getByLabel('Recipe name').fill('E2E Nudeln');
	const add = page.getByRole('textbox', { name: 'Add an ingredient' });
	await add.fill('200 g Nudeln');
	await add.press('Enter');
	await page.getByLabel('Step 1', { exact: true }).fill('Die Nudeln 9 Minuten kochen.');

	const row = page.getByRole('button', { name: 'Timer for step 1' });
	await expect(row).toContainText('Add a timer');

	// The sheet opens on the duration the text names.
	await row.click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByLabel('Minutes', { exact: true })).toHaveValue('9');
	await sheet.getByLabel('Minutes', { exact: true }).fill('10');
	await sheet.getByRole('button', { name: 'Nudeln', exact: true }).click();
	await sheet.getByRole('button', { name: 'Save timer' }).click();
	await expect(row).toContainText('Nudeln · 10:00');

	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Nudeln', level: 1 })).toBeVisible();
	await expect(page.getByText('Nudeln · 10:00')).toBeVisible();

	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await expect(page.getByRole('button', { name: 'Start Nudeln · 10:00' })).toBeVisible();

	// And taken away again, the step goes back to reading its own text.
	await page.goto(new URL(page.url()).pathname.replace(/\/cook$/, '/edit'));
	await page.getByRole('button', { name: 'Timer for step 1' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove timer' }).click();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await expect(page.getByRole('button', { name: 'Start 9:00 timer' })).toBeVisible();
});

test('a counting word belongs to the amount, in the list and in the step', async ({ page }) => {
	// Plan 42: "2 Zehen Knoblauch" is 2 Zehen of "Knoblauch", not 2 of "Zehen Knoblauch".
	await page.goto('/cooking/recipes/new');
	await page.getByLabel('Recipe name').fill('E2E Knoblauchbrot');
	await page.getByLabel('Servings').fill('2');
	const add = page.getByRole('textbox', { name: 'Add an ingredient' });
	await add.fill('2 Zehen Knoblauch');
	await add.press('Enter');
	await add.fill('20 dag Butter');
	await add.press('Enter');
	// The row shows what the line was read as, before anything is saved.
	await expect(page.getByRole('button', { name: 'Knoblauch 2 Zehen Edit' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Butter 200 g Edit' })).toBeVisible();
	await page.getByLabel('Step 1', { exact: true }).fill('2 Zehen Knoblauch fein hacken.');
	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Knoblauchbrot', level: 1 })).toBeVisible();

	const garlic = page.locator('.ingredients li', { hasText: 'Knoblauch' });
	await expect(garlic).toContainText('2 Zehen');
	await expect(page.locator('.ingredients li', { hasText: 'Butter' })).toContainText('200 g');

	// For four, the step's own amount follows, word and all.
	await page.goto(`${page.url()}?serves=4`);
	await expect(page.locator('.step-text').first()).toHaveText(
		'4 Zehen (recipe says 2 Zehen) Knoblauch fein hacken.'
	);

	// Editing shows the same row again.
	await page.goto(page.url().replace(/\?serves=4$/, '/edit'));
	await expect(page.getByRole('button', { name: 'Knoblauch 2 Zehen Edit' })).toBeVisible();
});

test('cooking for more people rewrites the amounts a step names, and nothing else', async ({
	page
}) => {
	await page.goto('/cooking/recipes/new');
	await page.getByLabel('Recipe name').fill('E2E Tomatensalat');
	await page.getByLabel('Servings').fill('2');
	const add = page.getByRole('textbox', { name: 'Add an ingredient' });
	await add.fill('2 Tomaten');
	await add.press('Enter');
	await add.fill('3 EL Olivenöl');
	await add.press('Enter');
	await page
		.getByLabel('Step 1', { exact: true })
		.fill(
			'2 Tomaten in 2 cm Würfel schneiden, mit 3 EL Olivenöl beträufeln, 10 Minuten ziehen lassen.'
		);
	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Tomatensalat', level: 1 })).toBeVisible();

	// As written, nothing is marked.
	const step = page.locator('.step-text').first();
	await expect(step).toHaveText(
		'2 Tomaten in 2 cm Würfel schneiden, mit 3 EL Olivenöl beträufeln, 10 Minuten ziehen lassen.'
	);

	// For four: the two amounts double, the centimetres and the minutes don't.
	await page.goto(`${page.url()}?serves=4`);
	// (The text a screen reader gets carries what the recipe said, beside each.)
	await expect(step).toHaveText(
		'4 (recipe says 2) Tomaten in 2 cm Würfel schneiden, mit 6 EL (recipe says 3 EL) Olivenöl beträufeln, 10 Minuten ziehen lassen.'
	);
	await expect(step.locator('.scaled')).toHaveCount(2);

	// Cook mode, inheriting the count, says the same.
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await expect(page.locator('.scaled').first()).toContainText('4');
});

test('the seeded lasagne reads in parts, with its notes and its stored links (plan 43)', async ({
	page
}) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.lasagne) })
		.first()
		.click();
	await expect(page.getByRole('heading', { name: SEED.recipes.lasagne, level: 1 })).toBeVisible();

	// The parts head the ingredients and the steps alike.
	for (const part of ['Bolognese', 'Béchamel']) {
		await expect(page.getByRole('heading', { name: part, level: 3 })).toHaveCount(2);
	}
	// The name is what you buy; the note sits under it.
	const hack = page.locator('.ingredients li', { hasText: 'Faschiertes' });
	await expect(hack.locator('.ingredient-note')).toHaveText('gemischt');

	// A stored phrase is underlined though it isn't the ingredient's name.
	const steps = page.locator('.step-text');
	await expect(steps.nth(2).locator('.linked', { hasText: 'Zwiebelwürfel' })).toHaveCount(1);

	// Cooking for twice as many rewrites the stored amount run and nothing else.
	await page.goto(`${page.url()}?serves=8`);
	await expect(steps.nth(1)).toHaveText(
		'2 - 4 EL (recipe says 1 - 2 EL) Olivenöl in einem breiten Topf stark erhitzen. Hackfleisch hineingeben und 5 - 7 Min. krümelig anbraten.'
	);
	await expect(steps.last()).toHaveText('Im Ofen bei 180 °C etwa 40 Min. backen.');

	// The picker: one Butter row, gathered from both parts that use it.
	await page.getByRole('button', { name: 'Add to list' }).click();
	const sheet = page.getByRole('dialog');
	const butter = sheet
		.locator('li')
		.filter({ has: page.locator('.name', { hasText: /^Butter$/ }) });
	await expect(butter).toHaveCount(1);
	await expect(butter).toContainText('Béchamel · Schichten');
	await expect(butter).toContainText('80 g');
	await page.keyboard.press('Escape');
	await expect(sheet).toHaveCount(0);

	// Cook mode: the part beside the step's number, and the same rewritten run.
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.locator('.eyebrow')).toHaveText('Step 2 of 7 · Bolognese');
	await expect(page.locator('.scaled')).toContainText('2 - 4 EL');

	// "Zwiebelwürfel" is the onion: a tap says how much of it.
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: /^Zwiebelwürfel/ }).click();
	await expect(page.locator('.bubble')).toContainText('Zwiebel');
	await expect(page.locator('.bubble .amount')).toHaveText('2');
});

test('saving the lasagne in the editor loses no note, part or link (plans 43, 46)', async ({
	page
}) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.lasagne) })
		.first()
		.click();
	await page.waitForURL(/\/cooking\/recipes\/[^/?]+$/);
	await page.goto(`${page.url()}/edit`);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('heading', { name: SEED.recipes.lasagne, level: 1 })).toBeVisible();
	await expect(page).toHaveURL(/\/cooking\/recipes\/[^/?]+$/);

	await expect(page.getByRole('heading', { name: 'Béchamel', level: 3 })).toHaveCount(2);
	await expect(
		page.locator('.ingredients li', { hasText: 'Faschiertes' }).locator('.ingredient-note')
	).toHaveText('gemischt');
	await expect(
		page.locator('.step-text').nth(2).locator('.linked', { hasText: 'Zwiebelwürfel' })
	).toHaveCount(1);
	await page.goto(`${page.url()}?serves=8`);
	await expect(page.locator('.step-text').nth(1).locator('.scaled')).toContainText('2 - 4 EL');
});

/**
 * The rebuilt editor (→ plan 46): a two-part recipe typed in, a word linked by
 * tapping it, its amount linked with it, a timer, a step moved to the other
 * part, and cook mode showing all of it.
 */
test('a recipe built in the editor: parts, a tapped link, an amount that follows (plan 46)', async ({
	page
}) => {
	await page.goto('/cooking/recipes/new');
	await page.getByLabel('Recipe name').fill('E2E Gemüsetopf');
	await page.getByLabel('Servings').fill('4');
	const add = page.getByRole('textbox', { name: 'Add an ingredient' });
	await add.fill('1 Zwiebel');
	await add.press('Enter');
	await add.fill('400 g Karotten');
	await add.press('Enter');
	await page
		.getByLabel('Step 1', { exact: true })
		.fill('Zwiebelwürfel und 200 g Karotten anbraten.');
	await page.getByRole('button', { name: 'Add step' }).click();
	await page.getByLabel('Step 2', { exact: true }).fill('Butter schmelzen.');

	// Without parts the word never shows: no heading, no "Move to part…".
	await expect(page.getByRole('button', { name: /^Rename/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'More for step 2' }).click();
	await expect(page.getByRole('menuitem', { name: 'Move to part…' })).toHaveCount(0);
	await page.keyboard.press('Escape');

	// "Add part" under the ingredients: a heading below, the rows above unchanged.
	await page.getByRole('button', { name: '+ Add part' }).first().click();
	await page.getByLabel('Name of the part').fill('Béchamel');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Béchamel', level: 3 })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Zwiebel 1 Edit' })).toBeVisible();
	const bechamel = page.getByRole('textbox', { name: 'Add an ingredient to Béchamel' });
	await bechamel.fill('30 g Butter');
	await bechamel.press('Enter');

	// Now a step can be moved there, from its ⋯ menu.
	await page.getByRole('button', { name: 'More for step 2' }).click();
	await page.getByRole('menuitem', { name: 'Move to part…' }).click();
	await page
		.getByRole('dialog')
		.getByRole('radio', { name: /Béchamel/ })
		.click();
	await expect(page.getByRole('heading', { name: 'Béchamel', level: 3 })).toHaveCount(2);

	// What the matcher recognises is linked already, with its amount, and says so
	// on the step's row (DECISIONS #355): Save stores it.
	await expect(page.getByRole('button', { name: 'Ingredients for step 1' })).toContainText(
		'Karotten'
	);
	// Link "Zwiebelwürfel" by tapping it.
	await page.getByRole('button', { name: 'Ingredients for step 1' }).click();
	const sheet = page.getByRole('dialog');
	await expect(sheet).toContainText('“200 g Karotten” → Karotten');
	await expect(sheet).toContainText('200 g of 400 g · follows the number of people');
	await sheet.getByRole('button', { name: 'Zwiebelwürfel', exact: true }).click();
	await sheet
		.getByRole('group', { name: 'Link “Zwiebelwürfel” to' })
		.getByRole('button', { name: /^Zwiebel/ })
		.click();
	await expect(sheet).toContainText('“Zwiebelwürfel” → Zwiebel');
	await sheet.getByRole('button', { name: '8', exact: true }).click();
	await expect(sheet).toContainText('400 g of 800 g · follows the number of people');
	await expect(sheet.locator('.words')).toContainText('400 g Karotten');
	// Tapping the amount in the text keeps it as written; tapped again, it asks
	// which ingredient it belongs to, the step's own first.
	await sheet
		.locator('.words')
		.getByRole('button', { name: '400 g, linked to Karotten', exact: true })
		.click();
	await expect(sheet).toContainText('200 g stays as written');
	await expect(sheet.locator('.words')).toContainText('200 g Karotten');
	await sheet.locator('.words').getByRole('button', { name: '200 g', exact: true }).click();
	const owner = sheet.getByRole('group', { name: '“200 g” belongs to' });
	await expect(owner.getByRole('button').first()).toContainText('Karotten');
	await owner.getByRole('button', { name: /^Karotten/ }).click();
	await expect(sheet).toContainText('400 g of 800 g · follows the number of people');
	await sheet.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByRole('button', { name: 'Ingredients for step 1' })).toContainText(
		'Zwiebel, Karotten'
	);

	// A timer of its own.
	await page.getByRole('button', { name: 'Timer for step 1' }).click();
	await page.getByRole('dialog').getByLabel('Minutes', { exact: true }).fill('5');
	await page.getByRole('dialog').getByRole('button', { name: 'Save timer' }).click();
	await expect(page.getByRole('button', { name: 'Timer for step 1' })).toContainText(
		'Step 1 · 5:00'
	);

	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Gemüsetopf', level: 1 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Béchamel', level: 3 })).toHaveCount(2);

	// Cook mode for 8: the word underlined, the amount and the share doubled.
	await page.goto(`${new URL(page.url()).pathname}/cook?serves=8&step=1`);
	await expect(page.locator('.scaled').first()).toContainText('400 g');
	await page.getByRole('button', { name: /^Zwiebelwürfel/ }).click();
	await expect(page.locator('.bubble')).toContainText('Zwiebel');
});

/**
 * Lukas's editor fixes (2026-12-08): a part is made under the ingredients only
 * and can always be backed out of, it is removed with a button of its own, the
 * only step has no Delete, the ➕ opens the ingredient sheet, Save is at the
 * bottom, and "No part" says where it puts a step.
 */
test('the editor: parts made and dissolved on purpose, the only step kept, ➕ opens the sheet', async ({
	page
}) => {
	await page.goto('/cooking/recipes/new');
	await page.getByLabel('Recipe name').fill('E2E Editor fixes');

	// Save is the bar at the bottom; the header holds Cancel and the title only.
	await expect(page.locator('header').getByRole('button')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Save recipe' })).toBeVisible();

	// One "Add part", under the ingredients; the steps only add steps.
	await expect(page.getByRole('button', { name: '+ Add part' })).toHaveCount(1);
	await expect(page.getByRole('button', { name: '+ Add step' })).toBeVisible();

	// The only step of a recipe without parts has nothing in a ⋯ menu.
	await expect(page.getByRole('button', { name: 'More for step 1' })).toHaveCount(0);

	// Naming a part can be backed out of: ✕, or leaving the field empty.
	await page.getByRole('button', { name: '+ Add part' }).click();
	await expect(page.getByLabel('Name of the part')).toBeFocused();
	await page.getByRole('button', { name: 'Cancel', exact: true }).click();
	await expect(page.getByLabel('Name of the part')).toHaveCount(0);
	await expect(page.getByRole('button', { name: '+ Add part' })).toBeFocused();
	await page.getByRole('button', { name: '+ Add part' }).click();
	await page.getByLabel('Recipe name').click();
	await expect(page.getByLabel('Name of the part')).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0);

	// The ➕ opens the sheet with what was typed already read into it.
	const add = page.getByRole('textbox', { name: 'Add an ingredient', exact: true });
	await add.fill('200 g Mehl');
	await page.getByRole('button', { name: 'Add an ingredient in detail' }).click();
	let sheet = page.getByRole('dialog');
	await expect(sheet).toContainText('New ingredient');
	await expect(sheet.getByLabel(/^Name/)).toHaveValue('Mehl');
	await expect(sheet.getByRole('textbox', { name: 'Number' })).toHaveValue('200');
	await expect(sheet.getByRole('button', { name: 'Remove ingredient' })).toHaveCount(0);
	await sheet.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Mehl 200 g Edit' })).toBeVisible();
	await expect(add).toHaveValue('');
	// Opened empty and closed again, it adds nothing.
	await page.getByRole('button', { name: 'Add an ingredient in detail' }).click();
	sheet = page.getByRole('dialog');
	await expect(sheet.getByLabel(/^Name/)).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(sheet).toHaveCount(0);
	// Closed without Add, a typed line stays in its field.
	await add.fill('1 Ei');
	await page.getByRole('button', { name: 'Add an ingredient in detail' }).click();
	await expect(page.getByRole('dialog')).toContainText('New ingredient');
	await page.keyboard.press('Escape');
	await expect(add).toHaveValue('1 Ei');
	await add.fill('');
	await expect(page.getByRole('list', { name: 'Ingredients' }).getByRole('listitem')).toHaveCount(
		1
	);

	// A part, a second step in it.
	await page.getByRole('button', { name: '+ Add part' }).click();
	await page.getByLabel('Name of the part').fill('Teig');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	const teig = page.getByRole('textbox', { name: 'Add an ingredient to Teig', exact: true });
	await teig.fill('2 Eier');
	await teig.press('Enter');
	await page.getByLabel('Step 1', { exact: true }).fill('Mehl sieben.');
	await page.getByRole('button', { name: '+ Add step' }).click();
	await page.getByLabel('Step 2', { exact: true }).fill('Eier verquirlen.');

	// "No part" comes first in the picker and says where the step goes.
	await page.getByRole('button', { name: 'More for step 2' }).click();
	await expect(page.getByRole('menuitem', { name: 'Delete step' })).toBeVisible();
	await page.getByRole('menuitem', { name: 'Move to part…' }).click();
	sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('radio').first()).toContainText(
		/No part\s*at the top, above the parts/
	);
	await sheet.getByRole('radio', { name: /Teig/ }).click();
	await expect(page.getByRole('heading', { name: 'Teig', level: 3 })).toHaveCount(2);

	// An emptied name puts the old one back: removing is a button of its own.
	await page.getByRole('button', { name: 'Rename Teig' }).first().click();
	await page.getByLabel('Name of the part').fill('');
	await page.getByLabel('Name of the part').press('Enter');
	await expect(page.getByRole('heading', { name: 'Teig', level: 3 })).toHaveCount(2);
	// …and it is reachable from the keyboard: Tab from the field keeps the row open.
	await page.getByRole('button', { name: 'Rename Teig' }).first().click();
	await page.getByLabel('Name of the part').press('Tab');
	await expect(page.getByRole('button', { name: 'Dissolve part' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Eier 2 Edit' })).toBeVisible();
	await expect(page.getByLabel('Step 2', { exact: true })).toHaveValue('Eier verquirlen.');

	// Deleting down to one step leaves that one without a Delete.
	await page.getByRole('button', { name: 'More for step 2' }).click();
	await page.getByRole('menuitem', { name: 'Delete step' }).click();
	await expect(page.getByLabel('Step 2', { exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'More for step 1' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Editor fixes', level: 1 })).toBeVisible();
});

test('an ingredient dragged by its grip lands in another part, and is saved there (plan 46)', async ({
	page
}) => {
	await page.goto('/cooking/recipes/new');
	await page.getByLabel('Recipe name').fill('E2E Zwei Teile');
	const add = page.getByRole('textbox', { name: 'Add an ingredient' });
	await add.fill('1 Zwiebel');
	await add.press('Enter');
	await add.fill('1 Prise Muskat');
	await add.press('Enter');
	await page.getByRole('button', { name: '+ Add part' }).first().click();
	await page.getByLabel('Name of the part').fill('Béchamel');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	const bechamel = page.getByRole('textbox', { name: 'Add an ingredient to Béchamel' });
	await bechamel.fill('30 g Butter');
	await bechamel.press('Enter');

	const part = page.getByRole('list', { name: 'Béchamel' });
	await expect(part.getByRole('listitem')).toHaveCount(1);

	// Both lists clear of the tab bar, so the row is dropped on the list and not behind the bar.
	await part.evaluate((list) => list.scrollIntoView({ block: 'center' }));

	// Held by the corner of the grip, not its icon, and carried onto the Butter row.
	const from = await at(page.getByRole('button', { name: 'Move Muskat' }), 0.1, 0.1);
	const to = await at(part.getByRole('button', { name: 'Move Butter' }), 0.1, 0.3);
	// The list has made room (the gap is a hidden row, so it is counted in the DOM, not by role).
	await carry(page, from, to, () => expect(part.locator('li')).toHaveCount(2));

	await expect(part.getByRole('button', { name: 'Muskat 1 Prise Edit' })).toBeVisible();
	await expect(page.getByRole('list', { name: 'Ingredients' }).getByRole('listitem')).toHaveCount(
		1
	);

	// Saved where it was dropped: under the Béchamel heading on the recipe.
	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Zwei Teile', level: 1 })).toBeVisible();
	const text = await page.locator('article').innerText();
	expect(text.indexOf('Béchamel')).toBeGreaterThan(-1);
	expect(text.indexOf('Muskat')).toBeGreaterThan(text.indexOf('Béchamel'));
	expect(text.indexOf('Zwiebel')).toBeLessThan(text.indexOf('Béchamel'));
});

test('the amount is a number and a unit; your own unit is the household’s (plan 46)', async ({
	page
}) => {
	await page.goto('/cooking/recipes/new');
	await page.getByLabel('Recipe name').fill('E2E Caprese');
	const add = page.getByRole('textbox', { name: 'Add an ingredient' });
	// "Kugel" is no unit yet: the line keeps it in the name.
	await add.fill('2 Kugel Mozzarella');
	await add.press('Enter');
	await add.fill('1 Karotte, in Scheiben geschnitten');
	await add.press('Enter');
	await expect(page.getByRole('button', { name: 'Kugel Mozzarella 2 Edit' })).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Karotte 1 in Scheiben geschnitten Edit' })
	).toBeVisible();

	await page.getByRole('button', { name: 'Kugel Mozzarella 2 Edit' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByLabel(/^Name/).fill('Mozzarella');
	// Numbers only: letters are refused as they are typed.
	const number = sheet.getByLabel('Number', { exact: true });
	await number.fill('');
	await number.pressSequentially('1,5x');
	await expect(number).toHaveValue('1,5');
	await expect(sheet).toContainText('Numbers only');

	// The panel: everything visible on a 390 × 844 phone.
	await sheet.getByRole('button', { name: /^Unit:/ }).click();
	const panel = page.getByRole('dialog', { name: 'Unit' });
	for (const name of ['g', 'tbsp', 'tsp', 'cloves', 'handfuls', 'No unit', '+ Add your own']) {
		await expect(panel.getByRole('button', { name, exact: true })).toBeInViewport();
	}
	await panel.getByRole('button', { name: '+ Add your own' }).click();
	await panel.getByLabel('Your own unit').fill('Kugel');
	await panel.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(panel).toHaveCount(0);
	await expect(sheet.getByRole('button', { name: 'Unit: Kugel' })).toBeVisible();
	await sheet.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByRole('button', { name: 'Mozzarella 1½ Kugel Edit' })).toBeVisible();

	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Caprese', level: 1 })).toBeVisible();
	await expect(page.locator('.ingredients li', { hasText: 'Mozzarella' })).toContainText(
		'1½ Kugel'
	);

	// Settings lists the household's word, and takes it off the list again.
	await page.goto('/settings');
	await page.getByRole('button', { name: /^Units/ }).click();
	const units = page.getByRole('dialog', { name: 'Your own units' });
	await expect(units).toContainText('Kugel');
	await units.getByRole('button', { name: 'Remove Kugel' }).click();
	await expect(units).toContainText('None yet');
});

test('a timer counts on past zero, and is still there after the app was closed (→ DECISIONS #251)', async ({
	page
}) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await expect(page).toHaveURL(/\/cook$/);

	// The sheet only offers whole minutes, and nobody wants a test that takes one.
	const recipeId = new URL(page.url()).pathname.split('/')[3];
	const started = await page.request.post('/api/timers', {
		data: { seconds: 5, label: 'Rice', recipeId, stepIndex: 0, replaces: null }
	});
	expect(started.ok()).toBe(true);
	await page.goto(withStep(page.url(), 1));

	const ring = page.getByRole('timer');
	await expect(ring).toContainText(/\b0:0\d/);
	await expect(ring).toContainText(/−0:0\d/, { timeout: 15_000 });
	await expect(page.getByTestId('said-now').first()).toHaveText('Rice is done');
	await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

	// Coming back after the alert went out: no machine in memory, and the clock
	// still knows how long ago it was.
	await page.reload();
	await expect(ring).toContainText(/−0:\d\d/);
	const before = (await ring.locator('.remaining').textContent()) ?? '';
	await expect(ring.locator('.remaining')).not.toHaveText(before, { timeout: 5000 });

	// Every other screen says the same, and stopping it there stops it for good.
	await page.goto('/cooking/recipes');
	const dock = page.getByRole('link', { name: /Rice is done/ });
	await expect(dock).toContainText(/−0:\d\d · Rice is done/);
	await page.getByRole('button', { name: 'Stop Rice' }).click();
	await expect(dock).toHaveCount(0);

	await page.reload();
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(dock).toHaveCount(0);
});

test('tapping a finished timer’s bar goes to look at it, and doesn’t stop it', async ({ page }) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await expect(page).toHaveURL(/\/cook$/);

	const recipeId = new URL(page.url()).pathname.split('/')[3];
	await page.request.post('/api/timers', {
		data: { seconds: 5, label: 'Rice', recipeId, stepIndex: 1, replaces: null }
	});
	// On Get ready, which is no step: the timer is a bar, and it leads to its step.
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Get ready', level: 2 })).toBeVisible();

	await page.getByRole('button', { name: /Rice is done/ }).click({ timeout: 15_000 });

	await expect(page.getByText(/^Step 2 of \d+$/)).toBeVisible();
	await expect(page.getByRole('timer')).toContainText(/−0:\d\d/);

	await page.getByRole('button', { name: 'Stop', exact: true }).click();
	await expect(page.getByRole('timer')).toHaveCount(0);
});

test('the timer bar counts only the timers it speaks for: a paused one is not "+1"', async ({
	page
}) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	const gotIt = page.getByRole('button', { name: 'Got it' });

	await page.getByRole('button', { name: 'Start 2:00 timer' }).click();
	await gotIt.click();
	await page.getByRole('button', { name: 'Pause' }).click();
	await page.getByRole('button', { name: /^Next/ }).click();
	await page.getByRole('button', { name: 'Set a timer', exact: true }).click();
	await page.getByRole('button', { name: /^Start \d+-minute timer$/ }).click();
	await gotIt.click();

	// Out by the button, not a reload: the paused one lives in this page.
	await page.getByRole('link', { name: 'Close cook mode' }).click();
	const dock = page.getByRole('link', { name: /back to cooking$/ });
	await expect(dock).toBeVisible();
	await expect(dock).not.toContainText('+1');
	await expect(dock).not.toHaveAccessibleName(/more timer/);

	await dock.click();
	await page.getByRole('button', { name: 'Cancel', exact: true }).click();
});

/** The warning over a timer just started (→ DECISIONS #360). */
test.describe('the timer warning', () => {
	const warning = (page: Page) => page.getByRole('dialog', { name: 'Your timer is running' });
	const chip = (page: Page) => page.getByRole('button', { name: 'Start 2:00 timer' });

	async function openStepOne(page: Page) {
		await page.goto('/cooking/recipes');
		await page
			.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
			.first()
			.click();
		await page.getByRole('link', { name: 'Cook', exact: true }).click();
		await page.getByRole('button', { name: 'Start cooking' }).click();
	}

	test('opens over every timer until its box is ticked and confirmed', async ({ page }) => {
		await openStepOne(page);
		await chip(page).click();

		// Only the open app is promised, on this Android phone too (→ DECISIONS #363).
		const sections = warning(page).locator('section');
		await expect(sections.nth(0).getByRole('listitem')).toHaveText(['The app is open']);
		await expect(sections.nth(1).getByRole('listitem')).toHaveText([
			'The phone is locked',
			'You are in another app',
			'Music or a video is playing',
			'The app is closed'
		]);
		// No notifications on this browser, so the sheet doesn't promise one.
		await expect(sections.nth(1)).not.toContainText(/notification/i);
		await expect.poll(() => runningTimers().length).toBe(1);

		// Ticked, but closed another way: that is not a "never again".
		await warning(page).getByRole('checkbox', { name: 'Don’t show this again' }).check();
		await page.keyboard.press('Escape');
		await expect(warning(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Cancel' }).click();

		// The other way to start one, through the set-timer sheet.
		await page.getByRole('button', { name: 'Set a timer', exact: true }).click();
		await page.getByRole('button', { name: /^Start \d+-minute timer$/ }).click();
		const box = warning(page).getByRole('checkbox');
		await expect(box).not.toBeChecked();
		await box.check();
		await warning(page).getByRole('button', { name: 'Got it' }).click();
		await expect(warning(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Cancel' }).click();

		// Remembered on this device, past a reload.
		await page.reload();
		await chip(page).click();
		await expect(page.getByRole('timer')).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
	});

	test('gives way when the timer was refused, and when it rings', async ({ page }) => {
		await openStepOne(page);

		let refuse = () => {};
		const asked = new Promise<void>((done) => (refuse = done));
		await page.route('**/api/timers', async (route) => {
			await asked;
			await route.fulfill({ status: 409, json: { message: 'No more timers.' } });
		});
		await chip(page).click();
		await expect(warning(page)).toBeVisible();
		refuse();
		await expect(warning(page)).toHaveCount(0);
		await expect(chip(page)).toBeVisible();

		await page.unroute('**/api/timers');
		await page.route('**/api/timers', (route) =>
			route.fulfill({ json: { id: 'not-a-row', remainingMs: 1500 } })
		);
		await chip(page).click();
		await expect(warning(page)).toBeVisible();
		await expect(page.getByRole('timer')).toContainText(/−0:0\d/);
		await expect(warning(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Stop', exact: true }).click();
	});
});

test.describe('on an Android phone', () => {
	test.use({
		userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile Safari/537.36'
	});

	test('starting a timer starts the track that rings a locked phone (→ DECISIONS #252)', async ({
		page
	}) => {
		await page.addInitScript(() => {
			const tracks: HTMLMediaElement[] = [];
			Object.assign(window, { tracks });
			const play = HTMLMediaElement.prototype.play;
			HTMLMediaElement.prototype.play = function () {
				tracks.push(this);
				return play.call(this);
			};
		});
		const track = () =>
			page.evaluate(() => {
				const [audio] = (window as unknown as { tracks: HTMLMediaElement[] }).tracks;
				return audio ? { paused: audio.paused, duration: audio.duration } : null;
			});

		await page.goto('/cooking/recipes');
		await page
			.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
			.first()
			.click();
		await page.getByRole('link', { name: 'Cook', exact: true }).click();
		await page.getByRole('button', { name: 'Start cooking' }).click();
		await page.getByRole('button', { name: 'Start 2:00 timer' }).click();

		await page.getByRole('button', { name: 'Got it' }).click();

		// Two minutes of silence, and the minute the alarm rings for. The silence is
		// measured once the ring has rendered, not at the tap (→ `AlarmTrack`), so a
		// slow first render shortens it: on a CI runner by more than half a second.
		const playing = async () => {
			const audio = await track();
			return audio && !audio.paused ? audio.duration : Number.NaN;
		};
		await expect.poll(playing).toBeGreaterThan(175);
		expect(await playing()).toBeLessThanOrEqual(180);

		// Paused by the phone for three seconds, it resumes where the clock is (→ #364).
		const position = () =>
			page.evaluate(
				() => (window as unknown as { tracks: HTMLMediaElement[] }).tracks[0].currentTime
			);
		await page.evaluate(() =>
			(window as unknown as { tracks: HTMLMediaElement[] }).tracks[0].pause()
		);
		const stood = await position();
		await page.waitForTimeout(3000);
		expect(await position()).toBe(stood);
		await page.evaluate(() =>
			(window as unknown as { tracks: HTMLMediaElement[] }).tracks[0].play()
		);
		await expect.poll(position, { timeout: 1500 }).toBeGreaterThan(stood + 2.9);

		const player = await page.evaluate(() => ({
			title: navigator.mediaSession.metadata?.title,
			artist: navigator.mediaSession.metadata?.artist
		}));
		expect(player.title).toBe('Step 1');
		expect(player.artist).toMatch(/^rings at /);

		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.poll(async () => (await track())?.paused).toBe(true);
		expect(await page.evaluate(() => navigator.mediaSession.metadata)).toBeNull();
	});

	test('a playing track leaves the alert to the push, even with the app on screen (→ DECISIONS #253)', async ({
		page
	}) => {
		const claims: string[] = [];
		page.on('request', (request) => {
			if (request.url().endsWith('/rang')) claims.push(request.url());
		});

		await page.goto('/cooking/recipes');
		await page
			.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
			.first()
			.click();
		await page.getByRole('link', { name: 'Cook', exact: true }).click();
		await expect(page).toHaveURL(/\/cook$/);

		const recipeId = new URL(page.url()).pathname.split('/')[3];
		await page.request.post('/api/timers', {
			data: { seconds: 6, label: 'Rice', recipeId, stepIndex: 0, replaces: null }
		});
		await page.goto(withStep(page.url(), 1));

		// A timer that came back with the page gets its track from the next tap.
		await page.getByText(/^Step 1 of \d+$/).click();

		await expect(page.getByRole('timer')).toContainText(/−0:0\d/, { timeout: 15_000 });
		expect(claims).toEqual([]);

		await page.getByRole('button', { name: 'Stop', exact: true }).click();
		await expect(page.getByRole('timer')).toHaveCount(0);
	});
});

/** Get ready, and what each step needs, a tab away (→ plan 47, DECISIONS #350). */
test('Get ready keeps its ticks, sets the count, and the steps show what they need (plan 47)', async ({
	page
}) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.lasagne) })
		.first()
		.click();
	await page.getByRole('heading', { name: SEED.recipes.lasagne, level: 1 }).waitFor();
	await page.getByRole('link', { name: 'Cook', exact: true }).click();

	// Every ingredient under its part, with its note, tickable.
	await expect(page.getByRole('heading', { name: 'Get ready', level: 2 })).toBeVisible();
	for (const part of ['Bolognese', 'Béchamel', 'Schichten']) {
		await expect(page.getByRole('heading', { name: part, level: 3 })).toBeVisible();
	}
	const zwiebel = page.getByRole('button', { name: /^Zwiebel/ });
	const milch = page.getByRole('button', { name: /^Milch/ });
	const hack = page.getByRole('button', { name: /^Faschiertes/ });
	await expect(hack).toContainText('gemischt');
	await zwiebel.click();
	await milch.click();
	await expect(zwiebel).toHaveAttribute('aria-pressed', 'true');

	// Kept through Next and Prev, and through a reload.
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await expect(page.locator('.eyebrow')).toHaveText('Step 1 of 7 · Bolognese');
	await page.getByRole('button', { name: 'Previous step' }).click();
	await expect(milch).toHaveAttribute('aria-pressed', 'true');
	await page.reload();
	await expect(zwiebel).toHaveAttribute('aria-pressed', 'true');
	await expect(milch).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: /^Mehl/ })).toHaveAttribute(
		'aria-pressed',
		'false'
	);

	// Cooking for 8: every amount here doubles at once, and the address keeps it.
	await expect(page.getByText('written for 4')).toBeVisible();
	await expect(milch).toContainText('½ L');
	const more = page.getByRole('button', { name: 'Increase cooking for' });
	for (let i = 0; i < 4; i++) await more.click();
	await expect(page.getByLabel('Cooking for', { exact: true })).toHaveValue('8');
	await expect(milch).toContainText('1 L');
	await expect(hack).toContainText('1000 g');
	await expect(page).toHaveURL(/[?&]serves=8/);
	await page.reload();
	const field = page.getByLabel('Cooking for', { exact: true });
	await expect(field).toHaveValue('8');
	await expect(milch).toContainText('1 L');

	// A field half typed is not a count: emptied or 0, the amounts and the address stay at 8.
	await field.fill('');
	await field.fill('0');
	await expect(milch).toContainText('1 L');
	await expect(page).toHaveURL(/[?&]serves=8/);
	await field.fill('8');
	await field.blur();
	await expect(field).toHaveValue('8');

	// Step 5 says its part; its three ingredients, doubled, are on the Ingredients
	// tab, never under the text (→ DECISIONS #350).
	await page.getByRole('button', { name: 'Start cooking' }).click();
	for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.locator('.eyebrow')).toHaveText('Step 5 of 7 · Béchamel');
	await expect(page.locator('header .recipe')).toHaveText('Lasagne · for 8');
	// A short step used to keep its own list under the text; no step does now.
	await expect(page.locator('.body').getByRole('list')).toHaveCount(0);

	// An underline with no amount still answers a tap (→ DECISIONS #347): before,
	// "Salz" was plain underlined text that ignored the finger.
	const salz = page.locator('.step').getByRole('button', { name: /^Salz/ });
	await salz.click();
	await expect(page.locator('.bubble')).toBeVisible();
	await expect(page.locator('.bubble')).toContainText('Salz');
	await page.keyboard.press('Escape');

	const tab = page.getByRole('tab', { name: /^Ingredients/ });
	await expect(tab).toContainText('3');
	await tab.click();
	const mine = page.getByRole('list', { name: 'For this step' });
	await expect(mine.getByRole('listitem')).toHaveText([
		/^Milch ?1 L$/,
		/^Muskatnuss ?frisch gerieben ?2 Msp\.$/,
		/^Salz ?$/
	]);
	await page.getByRole('tab', { name: 'Step', exact: true }).click();

	// A running timer keeps its ring on both tabs.
	const recipeId = new URL(page.url()).pathname.split('/')[3];
	const started = await page.request.post('/api/timers', {
		data: { seconds: 600, label: 'Milch', recipeId, stepIndex: 4, replaces: null }
	});
	expect(started.ok()).toBe(true);
	await page.reload();
	await expect(page.getByRole('timer')).toBeVisible();
	await tab.click();
	await expect(mine.getByRole('listitem')).toHaveCount(3);
	await expect(page.getByRole('timer')).toBeVisible();

	// The Ingredients tab leads back to Get ready, and Get ready back to the step.
	await page.getByRole('button', { name: 'Back to Get ready' }).click();
	await expect(page.getByRole('heading', { name: 'Get ready', level: 2 })).toBeVisible();
	await page.getByRole('button', { name: 'Back to step 5', exact: true }).click();
	await expect(page.locator('.eyebrow')).toHaveText('Step 5 of 7 · Béchamel');

	// Finish ends the cook: its ticks, and the timer still running on step 5
	// (→ DECISIONS #348), which used to carry on in the dock.
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('link', { name: 'Finish' }).click();
	await page.getByRole('heading', { name: SEED.recipes.lasagne, level: 1 }).waitFor();
	await expect(page.getByRole('timer')).toHaveCount(0);
	await expect.poll(() => runningTimers().length).toBe(0);
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await expect(zwiebel).toHaveAttribute('aria-pressed', 'false');
});

test('a step read by the matcher lists what it names; one part says no part (plan 47)', async ({
	page
}) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Get ready', level: 2 })).toBeVisible();
	await expect(page.getByRole('heading', { level: 3 })).toHaveCount(0);
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await expect(page.locator('.eyebrow')).toHaveText(/^Step 1 of \d+$/);
	await page.getByRole('tab', { name: /^Ingredients/ }).click();
	await expect(page.getByRole('list', { name: 'For this step' }).getByRole('listitem')).toHaveText([
		/^Curry paste ?2 tbsp$/
	]);
});

test.describe('a 400-character step', () => {
	test.use({ storageState: storageStateFor('cook') });

	test('stays readable and scrolls, its ingredients a tab away (DECISIONS #346)', async ({
		page
	}) => {
		await page.goto('/cooking/recipes');
		await page
			.getByRole('link', { name: /Risotto/ })
			.first()
			.click();
		await page.getByRole('heading', { name: 'Risotto', level: 1 }).waitFor();
		await page.goto(`${new URL(page.url()).pathname}/cook?step=2`);

		// The ordinary step size, 30px: it used to drop to 18px, then 24px, to make
		// room for a list under it (→ DECISIONS #350).
		const size = await page
			.locator('.step')
			.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
		expect(size).toBeGreaterThanOrEqual(30);
		await expect(page.getByRole('list', { name: 'For this step' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Next' })).toBeInViewport();

		// The bottom edge fades while there is more to read, and not once the end
		// is in view — where the timer chip used to sit greyed out under it.
		const body = page.locator('.body');
		const mask = () => body.evaluate((el) => getComputedStyle(el).maskImage);
		await expect.poll(mask).not.toBe('none');
		await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
		await expect.poll(mask).toBe('none');
		await expect(page.getByRole('button', { name: /^Start .*timer$/ })).toBeInViewport();

		// The Ingredients tab: the step's five on top, the rest below.
		const tab = page.getByRole('tab', { name: /^Ingredients/ });
		await expect(tab).toContainText('5');
		await tab.click();
		await expect(tab).toHaveAttribute('aria-selected', 'true');
		const mine = page.getByRole('list', { name: 'For this step' });
		await expect(mine.getByRole('listitem')).toHaveCount(5);
		// The Butter goes in twice, half each time.
		await expect(mine.getByRole('listitem').filter({ hasText: 'Butter' })).toHaveText(
			/^Butter ?20 g ?of 40 g$/
		);
		await expect(page.getByRole('heading', { name: 'Other ingredients' })).toBeVisible();
		await expect(page.getByRole('listitem').filter({ hasText: 'Parmesan' })).toContainText('60 g');

		// The next step opens on its text.
		await page.getByRole('button', { name: 'Next' }).click();
		await expect(page.getByRole('tab', { name: 'Step', exact: true })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		await expect(page.getByRole('list', { name: 'For this step' })).toHaveCount(0);
	});
});

/**
 * Lukas's linking fixes (2026-12-08, DECISIONS #355): an amount has one owner,
 * and one that stands away from its word, even past a line break, is linked by
 * tapping it.
 */
test('the link sheet: one owner per amount, and an amount linked by hand anywhere', async ({
	page
}) => {
	await page.goto('/cooking/recipes/new');
	await page.getByRole('textbox', { name: 'Recipe name' }).fill('E2E Auflauf');
	await page.getByLabel('Servings').fill('4');
	const add = page.getByRole('textbox', { name: 'Add an ingredient' });
	for (const line of ['2 TL Senf', '2 EL Schmand', '150 g Käse']) {
		await add.fill(line);
		await add.press('Enter');
	}
	await page
		.getByLabel('Step 1', { exact: true })
		.fill(
			'Schmand mit 2 TL Senf verrühren. Darüber 150 g\nvom frisch geriebenen würzigen Käse streuen.'
		);

	await page.getByRole('button', { name: 'Ingredients for step 1' }).click();
	const sheet = page.getByRole('dialog');
	// The 2 TL is the Senf's alone, never the Schmand's too.
	await expect(sheet).toContainText('“2 TL Senf” → Senf');
	await expect(sheet).toContainText('“Schmand” → Schmand');
	await expect(sheet).not.toContainText('“2 TL Schmand”');
	// The 150 g stands too far from "Käse": tapped, it goes to the cheese.
	await expect(sheet).toContainText('“Käse” → Käse');
	await sheet.locator('.words').getByRole('button', { name: '150 g', exact: true }).click();
	await sheet
		.getByRole('group', { name: '“150 g” belongs to' })
		.getByRole('button', { name: /^Käse/ })
		.click();
	await expect(sheet).toContainText('“150 g Käse” → Käse');
	await sheet.getByRole('button', { name: 'Done' }).click();

	await page.getByRole('button', { name: 'Save recipe' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Auflauf', level: 1 })).toBeVisible();
	// Cook mode for twice as many rewrites the 150 g where it stands.
	await page.goto(`${new URL(page.url()).pathname}/cook?serves=8&step=1`);
	await expect(page.locator('.scaled')).toContainText(['4 TL', '300 g']);
});

test('a dinner holds a salad beside the main, and adding never replaces (→ DECISIONS #358)', async ({
	page
}) => {
	await page.goto('/cooking');
	await page.getByRole('link', { name: /^Next week/ }).click();
	await expect(page).toHaveURL(/\?week=/);
	const sheet = page.getByRole('dialog');

	// Next week's last free day, so the days other specs plan on stay as they were.
	await page
		.getByRole('button', { name: /^Plan a meal on / })
		.last()
		.click();
	await sheet.getByRole('button', { name: 'Cook something not saved' }).click();
	await sheet.getByLabel('Cook something not saved').fill('Schnitzel E2E');
	await sheet.getByRole('button', { name: /^Add to / }).click();
	await expect(sheet).toHaveCount(0);

	// From the main's own sheet, a second dish opens on dinner and says what it joins.
	await page.getByRole('button', { name: /Schnitzel E2E/ }).click();
	await sheet.getByRole('button', { name: /^Add another dish on / }).click();
	await expect(sheet.getByText('Served with Schnitzel E2E')).toBeVisible();
	await sheet.getByRole('button', { name: 'Cook something not saved' }).click();
	await sheet.getByLabel('Cook something not saved').fill('Salad E2E');
	await sheet.getByRole('button', { name: /^Add to / }).click();
	await expect(sheet).toHaveCount(0);

	// Both are on the day, in planned order, and a dinner-only day stays untagged.
	const main = page.getByRole('button', { name: /Schnitzel E2E/ });
	const salad = page.getByRole('button', { name: /Salad E2E/ });
	await expect(main).toBeVisible();
	await expect(salad).toBeVisible();
	await expect(main.getByText('Dinner', { exact: true })).toHaveCount(0);
	expect((await main.boundingBox())!.y).toBeLessThan((await salad.boundingBox())!.y);

	// Leave the household's plan as it was found.
	for (const dish of [salad, main]) {
		await dish.click();
		await sheet.getByRole('button', { name: 'Remove from the plan' }).click();
		await expect(sheet).toHaveCount(0);
	}
	await expect(main).toHaveCount(0);
});
