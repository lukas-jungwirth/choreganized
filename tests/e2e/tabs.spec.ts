/**
 * Which tabs the household has, and the order they come in (→ SPEC §14):
 * the owner turns one off for everyone in Settings → Features, and each member
 * drags their own bar into shape in Settings → Tab order.
 */
import { expect, test, type Page } from '@playwright/test';

const bar = (page: Page) => page.getByRole('navigation', { name: 'Sections' }).getByRole('link');
const hrefs = (page: Page) =>
	bar(page).evaluateAll((links) => links.map((link) => link.getAttribute('href')));

const ALL = ['/home', '/shopping', '/cooking', '/tasks', '/expenses'];

// The household is the one every journey shares, so it goes back to five tabs
// in the app's order whatever a test did, or died doing.
test.afterEach(async ({ page, baseURL }) => {
	const post = (action: string, body: string) =>
		page.request.post(`/settings?/${action}`, {
			data: body,
			headers: { origin: baseURL!, 'content-type': 'application/x-www-form-urlencoded' },
			maxRedirects: 0
		});
	for (const tab of ['shopping', 'cooking', 'tasks', 'expenses']) {
		await post('feature', `tab=${tab}&on=1`);
	}
	await post('tabOrder', 'tab=shopping&tab=cooking&tab=tasks&tab=expenses');
});

test('turning a tab off asks first, takes it everywhere, and brings it back whole', async ({
	page
}) => {
	await page.goto('/settings');
	expect(await hrefs(page)).toEqual(ALL);

	await page.getByRole('button', { name: /^Features/ }).click();
	const sheet = page.getByRole('dialog', { name: 'Features' });
	const toggle = sheet.getByRole('checkbox', { name: 'Expenses' });

	// Cancel leaves everything as it was, the switch included.
	await toggle.click();
	const confirm = page.getByRole('dialog', { name: 'Turn off Expenses?' });
	await expect(confirm.getByText(/Nothing is deleted/)).toBeVisible();
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(toggle).toBeChecked();

	await toggle.click();
	await confirm.getByRole('button', { name: 'Turn off for everyone' }).click();
	await expect(toggle).not.toBeChecked();
	await page.keyboard.press('Escape');

	await expect(bar(page)).toHaveCount(4);
	await expect(page.getByRole('button', { name: /^Features/ })).toContainText('3 of 4');
	// Its own settings went with it, and so did its card on Home.
	await expect(page.getByText('When an expense involves you')).toHaveCount(0);
	await page.goto('/home');
	await expect(page.getByTestId('home-balance')).toHaveCount(0);

	// An old notification or bookmark lands on Home instead.
	await page.goto('/expenses');
	await expect(page).toHaveURL(/\/home$/);

	await page.goto('/settings');
	await page.getByRole('button', { name: /^Features/ }).click();
	// Turning on never asks.
	await toggle.click();
	await expect(toggle).toBeChecked();
	await expect(bar(page)).toHaveCount(5);
	await page.goto('/expenses');
	await expect(page.getByTestId('expense-row').first()).toBeVisible();
});

test('without Lists, a recipe offers no way to a list; the last tab can’t go', async ({ page }) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: /^Features/ }).click();
	const sheet = page.getByRole('dialog', { name: 'Features' });
	const off = async (tab: string) => {
		const toggle = sheet.getByRole('checkbox', { name: tab });
		await toggle.click();
		await page.getByRole('button', { name: 'Turn off for everyone' }).click();
		await expect(toggle).not.toBeChecked();
		await expect(toggle).toBeEnabled();
	};
	await off('Lists');

	await page.goto('/cooking/recipes');
	await page.locator('a[href^="/cooking/recipes/"]', { hasText: 'Curry' }).first().click();
	await expect(page.getByRole('heading', { name: 'Ingredients' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add to list' })).toHaveCount(0);

	await page.goto('/settings');
	await page.getByRole('button', { name: /^Features/ }).click();
	await off('Tasks');
	await off('Expenses');
	await expect(sheet.getByRole('checkbox', { name: 'Cooking' })).toBeDisabled();
	await page.keyboard.press('Escape');
	expect(await hrefs(page)).toEqual(['/home', '/cooking']);
	await expect(page.getByRole('button', { name: 'Tab order' })).toHaveCount(0);

	await page.goto('/home');
	await expect(page.locator('a[href="/shopping"], a[href="/tasks"]')).toHaveCount(0);
});

test('dragging a tab up reorders your own bar, and it stays', async ({ page }) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Tab order' }).click();
	const sheet = page.getByRole('dialog', { name: 'Tab order' });

	const from = (await sheet.getByRole('button', { name: 'Move Tasks' }).boundingBox())!;
	const to = (await sheet.getByRole('button', { name: 'Move Lists' }).boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2 - 8, { steps: 15 });
	// The gap it would drop into is a hidden row: in the DOM, not among the roles.
	await expect(sheet.locator('li').first()).toContainText('Tasks');
	await page.mouse.up();

	const moved = ['/home', '/tasks', '/shopping', '/cooking', '/expenses'];
	await expect.poll(() => hrefs(page)).toEqual(moved);
	await page.reload();
	expect(await hrefs(page)).toEqual(moved);
});
