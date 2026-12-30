/**
 * Whose notifications a device gets (→ DECISIONS #374): none once its person
 * has signed out, and those of whoever signs in after a session that ran out.
 */
import Database from 'better-sqlite3';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { freshAccount } from '../visual/screens';
import { DATABASE_PATH } from './accounts';
import { canGetPush, pushEndpoint } from './push-device';

const SUBSCRIBE = '**/api/push/subscribe';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function newHousehold(page: Page) {
	await freshAccount(page);
	await page.goto('/onboarding/create');
	await page.getByLabel('Household name').fill('Testgasse 9');
	await page.getByLabel('Your display name').fill('Fresh');
	await button(page, 'Continue').click();
	await page.waitForURL(/\/onboarding\/tabs$/);
}

/** On Settings, with notifications on; answers this device's address. */
async function withPushOn(page: Page): Promise<string> {
	await canGetPush(page);
	await newHousehold(page);
	await page.goto('/settings');
	const registered = page.waitForResponse(SUBSCRIBE);
	await page.getByRole('checkbox', { name: 'Enable notifications on this device' }).check();
	expect((await registered).ok()).toBe(true);
	return (await pushEndpoint(page))!;
}

/** The person the server would send this device's notifications to. */
function ownerOf(endpoint: string): string | null {
	const db = new Database(DATABASE_PATH, { readonly: true });
	try {
		const row = db
			.prepare('SELECT user_id AS userId FROM push_subscriptions WHERE endpoint = ?')
			.get(endpoint) as { userId: string } | undefined;
		return row?.userId ?? null;
	} finally {
		db.close();
	}
}

test('signing out stops notifications on this device', async ({ page }) => {
	const device = await withPushOn(page);
	expect(ownerOf(device)).not.toBeNull();

	await button(page, 'Sign out').click();
	await expect(page).toHaveURL(/\/login$/);
	expect(ownerOf(device)).toBeNull();
	expect(await pushEndpoint(page)).toBeNull();
});

test('so does switching accounts from the start of onboarding', async ({ page }) => {
	const device = await withPushOn(page);
	await button(page, 'Leave household').click();
	await button(page, 'Delete household & leave').click();
	await expect(page).toHaveURL(/\/onboarding$/);
	// Still signed in: the device is theirs, and no household sends to it.
	expect(ownerOf(device)).not.toBeNull();

	await page.getByRole('button', { name: /account/i }).click();
	await expect(page).toHaveURL(/\/login$/);
	expect(ownerOf(device)).toBeNull();
	expect(await pushEndpoint(page)).toBeNull();
});

test('a server that doesn’t answer that doesn’t hold up signing out', async ({ page }) => {
	await withPushOn(page);
	await page.route(SUBSCRIBE, () => {});
	await button(page, 'Sign out').click();
	await expect(page).toHaveURL(/\/login$/);
	// The browser's half is gone, so whatever is still sent there bounces.
	expect(await pushEndpoint(page)).toBeNull();
});

test('a sign-out that failed leaves notifications on', async ({ page }) => {
	const device = await withPushOn(page);
	await page.route('**/api/auth/sign-out', (route) => route.fulfill({ status: 500 }));
	await button(page, 'Sign out').click();
	await expect(page.getByText(/Couldn’t sign out/)).toBeVisible();

	await expect.poll(() => ownerOf(device)).not.toBeNull();
	expect(await pushEndpoint(page)).toBe(device);
});

test('after a session that ran out, the device goes to whoever signs in, once per start', async ({
	page,
	context
}) => {
	const device = await withPushOn(page);
	const first = ownerOf(device);

	await context.clearCookies();
	await newHousehold(page);
	expect(ownerOf(device), 'not before they are in').toBe(first);

	let posted = 0;
	page.on('request', (request) => {
		if (request.url().endsWith('/api/push/subscribe') && request.method() === 'POST') posted += 1;
	});
	await page.goto('/home');
	await expect.poll(() => ownerOf(device)).not.toBe(first);
	expect(ownerOf(device)).not.toBeNull();

	await page.getByRole('link', { name: 'Tasks', exact: true }).click();
	await expect(page).toHaveURL(/\/tasks/);
	await page.getByRole('link', { name: 'Home', exact: true }).click();
	await expect(page).toHaveURL(/\/home$/);
	await page.waitForTimeout(300);
	expect(posted).toBe(1);
});
