/**
 * Which tabs the household has, and the order they come in (→ SPEC §14):
 * the owner turns one off for everyone in Settings → Features, and each member
 * drags their own bar into shape in Settings → Tab order.
 */
import { expect, test, type Page } from '@playwright/test';
import { at, carry } from './drag';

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

const openTabOrder = async (page: Page) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Tab order' }).click();
	return page.getByRole('dialog', { name: 'Tab order' });
};

const MOVED = ['/home', '/tasks', '/shopping', '/cooking', '/expenses'];

// Anywhere on the grip and anywhere on the row: the grip used to answer only on
// the 18px of its icon (→ `ui/DragGrip`, DECISIONS #369).
for (const [where, across, down] of [
	['the corner of its grip', 0.02, 0.1],
	['its name', 0.4, 0.5]
] as const) {
	test(`a finger on ${where} drags a tab up, and it stays`, async ({ page }) => {
		const sheet = await openTabOrder(page);
		const from = await at(
			sheet.getByRole('button', { name: 'Move Tasks', exact: true }),
			across,
			down
		);
		const to = await at(
			sheet.getByRole('button', { name: 'Move Lists', exact: true }),
			across,
			0.3
		);
		// The gap it would drop into is a hidden row: in the DOM, not among the roles.
		await carry(page, from, { x: from.x, y: to.y }, () =>
			expect(sheet.locator('li').first()).toContainText('Tasks')
		);

		await expect.poll(() => hrefs(page)).toEqual(MOVED);
		await page.reload();
		expect(await hrefs(page)).toEqual(MOVED);
	});
}

test('the arrows move a tab without dragging, however quickly they are tapped', async ({
	page
}) => {
	const sheet = await openTabOrder(page);
	await expect(sheet.getByRole('button', { name: 'Move Lists up' })).toBeDisabled();
	await expect(sheet.getByRole('button', { name: 'Move Expenses down' })).toBeDisabled();

	// Two taps in one frame: the second must not wait for, or lose to, the first's answer.
	const up = sheet.getByRole('button', { name: 'Move Tasks up' });
	await up.evaluate((button: HTMLButtonElement) => button.click());
	await up.evaluate((button: HTMLButtonElement) => button.click());

	await expect(sheet.locator('li').first()).toContainText('Tasks');
	await expect(up).toBeDisabled();
	await expect.poll(() => hrefs(page)).toEqual(MOVED);
	await page.reload();
	expect(await hrefs(page)).toEqual(MOVED);
});

test('a tab is moved from the keyboard, by its grip and by its arrows', async ({ page }) => {
	const sheet = await openTabOrder(page);
	const grip = sheet.getByRole('button', { name: 'Move Tasks', exact: true });
	await grip.focus();
	await page.keyboard.press('Enter');
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('Enter');
	await expect.poll(() => hrefs(page)).toEqual(MOVED);

	// The focus stays with the row that moved, so Enter again moves it on.
	await sheet.getByRole('button', { name: 'Move Tasks down' }).focus();
	await page.keyboard.press('Enter');
	await expect(sheet.locator('li').nth(1)).toContainText('Tasks');
	await page.keyboard.press('Enter');
	await expect
		.poll(() => hrefs(page))
		.toEqual(['/home', '/shopping', '/cooking', '/tasks', '/expenses']);
});

test('closing the sheet while a move is on its way loses none of them', async ({ page }) => {
	const sheet = await openTabOrder(page);
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/settings?/tabOrder', async (route) => {
		await held;
		await route.continue();
	});

	const up = sheet.getByRole('button', { name: 'Move Tasks up' });
	await up.click();
	await up.click();
	await expect(sheet.locator('li').first()).toContainText('Tasks');
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	release();
	await expect.poll(() => hrefs(page)).toEqual(MOVED);
});

test('Escape puts down a tab held by the keyboard, and the next one closes the sheet', async ({
	page
}) => {
	const sheet = await openTabOrder(page);
	await sheet.getByRole('button', { name: 'Move Tasks', exact: true }).focus();
	await page.keyboard.press('Enter');
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('Escape');
	await expect(sheet).toBeVisible();
	await expect
		.poll(() => hrefs(page))
		.toEqual(['/home', '/shopping', '/tasks', '/cooking', '/expenses']);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
});
