/**
 * The test environment's buttons (→ SPEC §12, DECISIONS #365): fill a tab,
 * empty it, and start over from onboarding with the AI key still there. On an
 * account and a household of its own, since it deletes the household.
 */
import { expect, request, test, type Page, type Route } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

async function onboard(page: Page, household: string) {
	await page.getByText('Create a household').click();
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByLabel('Household name').fill(household);
	await page.getByLabel('Your display name').fill('Tess');
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/onboarding\/tabs$/);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/onboarding\/invite$/);
}

test('fill and empty a tab, then start over and keep the AI key', async ({
	browser,
	baseURL
}, info) => {
	const api = await request.newContext({ baseURL });
	const signUp = await api.post('/api/auth/sign-up/email', {
		data: {
			name: 'Tess Tools',
			email: `tools-${info.retry}@e2e.test`,
			password: 'e2e-password-tools'
		}
	});
	expect(signUp.ok(), await signUp.text()).toBe(true);
	const context = await browser.newContext({ storageState: await api.storageState() });
	await api.dispose();
	const page = await context.newPage();

	await page.goto('/onboarding');
	await onboard(page, 'Testgasse 1');

	// Not there until admin mode is on.
	await page.goto('/settings');
	await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Test data' })).toHaveCount(0);
	for (let tap = 0; tap < 7; tap += 1) await page.getByRole('button', { name: /^Version/ }).click();

	await page.getByRole('button', { name: 'Test data' }).click();
	const sheet = page.getByRole('dialog', { name: 'Test data' });
	const row = (name: string) => sheet.getByRole('listitem').filter({ hasText: name });
	await expect(row('Cooking')).toContainText('Cooking 0');

	await sheet.getByRole('button', { name: 'Fill Cooking' }).click();
	await expect(sheet.getByText('Cooking: filled with example data.')).toBeVisible();
	await expect(row('Cooking')).toContainText('Cooking 3');
	await expect(row('Tasks')).toContainText('Tasks 0');

	// A request that gets lost: the sheet says so and stays; the page isn't swapped for an error.
	const lost = (route: Route) =>
		route.request().method() === 'POST' ? route.abort() : route.fallback();
	await context.route(/\/settings\?/, lost);
	await sheet.getByRole('button', { name: 'Fill Tasks' }).click();
	await expect(sheet.getByText("That didn't work. Try again.")).toBeVisible();
	await expect(row('Tasks')).toContainText('Tasks 0');
	await context.unroute(/\/settings\?/, lost);

	// Offline nothing is sent at all (→ DECISIONS #367).
	await context.setOffline(true);
	await sheet.getByRole('button', { name: 'Fill Tasks' }).click();
	await expect(page.getByText('Not possible offline')).toBeVisible();
	await expect(row('Tasks')).toContainText('Tasks 0');
	await context.setOffline(false);
	await expect(page.getByText(/^Offline, as of /)).toBeHidden({ timeout: 15_000 });

	await sheet.getByRole('button', { name: 'Fill Everything' }).click();
	await expect(sheet.getByText('Everything: filled with example data.')).toBeVisible();
	await expect(row('Tasks')).toContainText('Tasks 7');
	await sheet.getByRole('button', { name: 'Empty Tasks' }).click();
	await expect(sheet.getByText('Tasks: empty now.')).toBeVisible();

	// The screens agree: recipes are there, chores are not.
	await page.goto('/cooking');
	await expect(page.getByText('Creamy mushroom pasta').first()).toBeVisible();
	await page.goto('/tasks');
	await expect(page.getByText('Water the plants')).toHaveCount(0);

	// No key yet, so the confirm doesn't promise to move one.
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Start over' }).click();
	const confirm = page.getByRole('dialog', { name: 'Start over' });
	await expect(confirm.getByText(/^All accounts stay/)).toBeVisible();
	await expect(confirm.getByText(/AI key/)).toHaveCount(0);
	await confirm.getByRole('button', { name: 'Cancel' }).click();

	// An AI key, a hint this browser was told to stop showing, and a folded card.
	await page.getByRole('button', { name: /^AI features/ }).click();
	const ai = page.getByRole('dialog');
	await ai.getByRole('button', { name: 'Set up' }).click();
	await ai.getByLabel('API key').fill('fake-gemini-key-0123456789');
	await expect(ai.getByLabel('Model')).toHaveValue('gemini-flash-latest');
	await ai.getByRole('button', { name: 'Save' }).click();
	await expect(ai.getByText('gemini-flash-latest')).toBeVisible();
	await page.evaluate(() => {
		localStorage.setItem('some-dismissed-hint', '1');
		document.cookie = 'lists_folded=other; Path=/; Max-Age=3600';
	});

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Start over' }).click();
	await expect(confirm.getByText(/Your AI key moves/)).toBeVisible();
	await expect(confirm.getByText(/^Testgasse 1 and everything in it/)).toBeVisible();
	await confirm.getByRole('button', { name: 'Delete and start over' }).click();

	// Still signed in, with no household, and a browser that remembers nothing.
	await expect(page).toHaveURL(/\/onboarding$/);
	await expect(page.getByRole('heading', { name: 'Welcome, Tess' })).toBeVisible();
	expect(await page.evaluate(() => localStorage.getItem('some-dismissed-hint'))).toBeNull();
	expect(await page.evaluate(() => document.cookie)).not.toContain('lists_folded');

	await onboard(page, 'Testgasse 2');
	await page.goto('/cooking');
	await expect(page.getByText('Creamy mushroom pasta')).toHaveCount(0);

	// Admin mode is this device's, so the tools are still at hand; the key came along.
	await page.goto('/settings');
	await expect(page.getByRole('button', { name: 'Test data' })).toBeVisible();
	await expect(page.getByRole('button', { name: /^AI features/ })).toContainText(
		'gemini-flash-latest'
	);

	await context.close();
});
