/**
 * What somebody hears who can't see the screen (→ DESIGN-SYSTEM "Said aloud",
 * DECISIONS #440, #441): that a thing worked, that it was refused and by which
 * field, what a row is, and where they are when an address leads nowhere. The
 * rules axe can check on every screen are in `tests/visual/a11y.spec.ts`.
 */
import { expect, test, type Page } from './test';
import { SEED } from './accounts';

const fresh = (word: string) => `${word} ${Date.now().toString(36)}`;

/** The page's own region; an open sheet has one of its own, on top. */
const said = (page: Page) => page.getByTestId('said').first();

test('adding to a list is said, and the row reads as it looks', async ({ page }) => {
	await page.goto('/shopping');
	const name = fresh('Quinces');
	const field = page.getByPlaceholder(`Add to ${SEED.stores[0]}…`);
	await field.fill(name);
	await field.press('Enter');
	await expect(said(page)).toHaveText(`${name} added.`);
	await expect(page.getByRole('button', { name: `${name} Edit`, exact: true })).toBeVisible();
});

test('a delete the server refuses says so in the confirm', async ({ page }) => {
	const refusal = 'Somebody was faster.';
	await page.route(/\?\/(delete|deleteList)$/, (route) =>
		route.fulfill({
			json: { type: 'failure', status: 400, data: JSON.stringify([{ error: 1 }, refusal]) }
		})
	);

	await page.goto('/shopping/stores');
	await page
		.getByRole('button', { name: new RegExp(`^${SEED.stores[1]}`) })
		.first()
		.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete list' }).click();
	const list = page.getByRole('dialog', { name: 'Delete list' });
	await list.getByRole('button', { name: 'Delete list' }).click();
	await expect(list.getByRole('alert')).toHaveText(refusal);

	await page.goto('/tasks');
	await page.locator('ul.rows li button').filter({ hasText: /\w/ }).last().click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete task' }).click();
	const task = page.getByRole('dialog', { name: 'Delete task' });
	await task.getByRole('button', { name: 'Delete task' }).click();
	await expect(task.getByRole('alert')).toHaveText(refusal);
});

test('an amount that isn’t one is said by its field, once it is left', async ({ page }) => {
	await page.goto('/expenses');
	await page.getByRole('button', { name: 'Add expense' }).click();
	const sheet = page.getByRole('dialog', { name: 'Add expense' });
	const amount = sheet.getByLabel('Amount');
	await amount.fill('abc');
	await expect(sheet.getByRole('alert')).toHaveCount(0);
	await sheet.getByLabel('What for?').focus();
	await expect(amount).toHaveAttribute('aria-invalid', 'true');
	await expect(amount).toHaveAccessibleDescription('Enter an amount above 0.');
	await amount.fill('12');
	await expect(amount).not.toHaveAttribute('aria-invalid');
});

test('half a birthday is refused by both of its fields', async ({ page }) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: /^Birthday/ }).click();
	const birthday = page.getByRole('dialog').getByRole('group', { name: 'Birthday' });
	await birthday.getByRole('combobox').first().selectOption('4');
	await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
	for (const field of await birthday.getByRole('combobox').all()) {
		await expect(field).toHaveAttribute('aria-invalid', 'true');
		await expect(field).toHaveAccessibleDescription(/\w/);
	}
});

test('a wrong sign-in address is said by its field', async ({ browser, baseURL }) => {
	const context = await browser.newContext({
		baseURL,
		storageState: { cookies: [], origins: [] }
	});
	const page = await context.newPage();
	await page.goto('/login');
	const email = page.getByLabel('Email');
	await email.fill('nobody@nowhere');
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();
	await expect(email).toHaveAttribute('aria-invalid', 'true');
	await expect(email).toHaveAccessibleDescription('Enter a valid email address.');
	await context.close();
});

test('cook mode has a heading, and says the step it turned to', async ({ page }) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await expect(page).toHaveURL(/\/cook$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(SEED.recipes.curry);
	await page.goto(`${page.url()}?step=1`);
	await expect(said(page)).toBeEmpty();
	await page.getByRole('button', { name: /^Next/ }).click();
	await expect(said(page)).toContainText(/^Step 2 of \d+/);
});

test('what the shopping list took from a recipe is said', async ({ page }) => {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await page.getByRole('button', { name: 'Add to list' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByRole('button', { name: /^Add/ }).last().click();
	await expect(sheet).toBeHidden();
	await expect(said(page)).toContainText(/on the (shopping )?list/);
});

test('a switch says the line under it', async ({ page }) => {
	await page.goto('/settings');
	await expect(page.getByRole('checkbox', { name: 'Birthdays' })).toHaveAccessibleDescription(/\w/);
});

test.describe('an address that leads nowhere', () => {
	test('inside the app: a title, a heading, the tab bar and a way home', async ({ page }) => {
		// Not a cook mode either, for all the address says.
		for (const path of ['/cooking/recipes/nope', '/cooking/recipes/nope/cook']) {
			const response = await page.goto(path);
			expect(response?.status()).toBe(404);
			await expect(page).toHaveTitle(/^This page isn’t there/);
			const main = page.getByRole('main');
			await expect(main.getByRole('heading', { level: 1 })).toHaveText('This page isn’t there');
			await expect(page.getByRole('navigation')).toBeVisible();
		}
		await page.getByRole('main').getByRole('link', { name: 'Back to home' }).click();
		await expect(page).toHaveURL(/\/home$/);
	});

	test('outside it, in German', async ({ browser, baseURL }) => {
		const context = await browser.newContext({
			baseURL,
			locale: 'de-AT',
			storageState: { cookies: [], origins: [] }
		});
		const page = await context.newPage();
		await page.goto('/legal/nope');
		await expect(page).toHaveTitle(/^Diese Seite gibt es nicht/);
		await expect(page.locator('html')).toHaveAttribute('lang', 'de-AT');
		await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
		await page.getByRole('link', { name: 'Zurück zur Startseite' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await context.close();
	});
});
