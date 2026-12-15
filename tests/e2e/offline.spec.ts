/**
 * No connection (→ SPEC §8, DECISIONS #365): the screens the phone kept a copy
 * of still open, say how old they are, and refuse every change.
 *
 * `setOffline` cuts the service worker off as well as the page, which is what
 * makes this the real thing: nothing but the copies can answer.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ACCOUNTS, DATABASE_PATH, SEED, storageStateFor } from './accounts';
import Database from 'better-sqlite3';

const bar = (page: Page) => page.getByText(/^Offline, as of /);

/** Wait until the phone holds a copy of every one of these. */
async function kept(page: Page, ...paths: string[]) {
	await expect
		.poll(
			() =>
				page.evaluate(
					async (wanted) =>
						(await Promise.all(wanted.map((path) => caches.match(path)))).every(Boolean),
					paths
				),
			{ timeout: 20_000 }
		)
		.toBe(true);
}

async function openCurry(page: Page): Promise<string> {
	await page.goto('/cooking/recipes');
	await page
		.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
		.first()
		.click();
	await expect(page.getByRole('heading', { name: SEED.recipes.curry, level: 1 })).toBeVisible();
	return new URL(page.url()).pathname;
}

async function stoppedTimers(page: Page) {
	const db = new Database(DATABASE_PATH, { readonly: true });
	const rows = db
		.prepare(
			`select cook_timers.id from cook_timers join user on user.id = cook_timers.user_id
			 where user.email = ? and cook_timers.canceled_at is null`
		)
		.all(ACCOUNTS[0].email) as { id: string }[];
	db.close();
	for (const { id } of rows) await page.request.delete(`/api/timers/${id}`);
}

const reconnect = (context: BrowserContext) => context.setOffline(false);

test.afterEach(async ({ page, context }) => {
	await reconnect(context);
	await stoppedTimers(page);
});

test('every tab opens offline, says how old it is, and catches up by itself', async ({
	page,
	context
}) => {
	await page.goto('/home');
	await kept(page, '/home', '/shopping', '/cooking', '/tasks', '/expenses', '/cooking/recipes');

	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();

	// Never opened on this phone today, only kept in the background.
	const tabs = page.getByRole('navigation', { name: 'Sections' });
	await tabs.getByRole('link', { name: 'Lists' }).click();
	await expect(page.getByRole('heading', { name: 'Lists', level: 1 })).toBeVisible();
	await expect(bar(page)).toBeVisible();
	await tabs.getByRole('link', { name: /Tasks/ }).click();
	await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();

	// A cold start, the way opening the installed app is one.
	await page.goto('/shopping');
	await expect(page.getByRole('heading', { name: 'Lists', level: 1 })).toBeVisible();
	await expect(bar(page)).toBeVisible();

	await reconnect(context);
	await expect(bar(page)).toBeHidden({ timeout: 15_000 });
});

test('offline a tick, an add and a new task are refused and change nothing', async ({
	page,
	context
}) => {
	await page.goto('/shopping');
	await kept(page, '/shopping', '/tasks');
	const tick = page.getByRole('button', { name: /^Check off / }).first();
	const name = await tick.getAttribute('aria-label');

	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();
	await tick.click();
	await expect(page.getByText('Not possible offline')).toBeVisible();
	await expect(page.getByRole('button', { name: name!, exact: true })).toHaveAttribute(
		'aria-pressed',
		'false'
	);

	const field = page.getByRole('combobox');
	await field.fill('Offline pears');
	await field.press('Enter');
	await expect(page.getByText('Not possible offline')).toBeVisible();
	await expect(field).toHaveValue('Offline pears');

	await page.goto('/tasks');
	await page.getByRole('button', { name: 'New task' }).click();
	await expect(page.getByText('Not possible offline')).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);

	await reconnect(context);
	await page.goto('/shopping');
	await expect(page.getByRole('button', { name: name!, exact: true })).toBeVisible();
	await expect(page.getByText('Offline pears')).toHaveCount(0);
});

test('an opened recipe opens offline with its cook mode; a screen without a copy says so', async ({
	page,
	context
}) => {
	const recipe = await openCurry(page);
	await kept(page, recipe, `${recipe}/cook`, '/cooking/recipes');
	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();

	// Editing is for online.
	await page.goto(recipe);
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Get ready', level: 1 })).toBeVisible();
	await expect(bar(page)).toBeVisible();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByText(/^Step 2 of \d+$/)).toBeVisible();

	// A reload keeps the step: one copy answers for all of them.
	await page.reload();
	await expect(page.getByText(/^Step 2 of \d+$/)).toBeVisible();
	await page.getByRole('link', { name: 'Close cook mode' }).click();
	await expect(page.getByRole('heading', { name: SEED.recipes.curry, level: 1 })).toBeVisible();

	await page.goto('/cooking/recipes');
	const other = page.locator('a[href^="/cooking/recipes/"]:not([href$="/new"])', {
		hasNotText: SEED.recipes.curry
	});
	await other.first().click();
	await expect(page.getByText('Not available offline')).toBeVisible();
	await expect(page).toHaveURL(/\/cooking\/recipes$/);

	// Typed in, or a notification: the worker's own page.
	await page.goto('/settings');
	await expect(page.getByRole('heading', { name: /offline/ })).toBeVisible();
	await page.getByRole('link', { name: 'Go to Home' }).click();
	await expect(bar(page)).toBeVisible();
});

test('coming back to the app with no signal leaves the open recipe on screen', async ({ page }) => {
	await openCurry(page);
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await page.evaluate(() => Object.assign(window, { sameDocument: true }));

	// A phone on a Wi-Fi with no internet behind it: `navigator.onLine` says yes.
	await page.route('**/api/health', (route) => route.abort());
	await page.route('**/__data.json*', (route) => route.abort());
	await page.waitForTimeout(1100);
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));

	await expect(bar(page)).toBeVisible();
	await expect(page.getByText(/^Step 1 of \d+$/)).toBeVisible();
	expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
});

test('a timer running when the connection goes survives a change of screen', async ({
	page,
	context
}) => {
	const recipe = await openCurry(page);
	await kept(page, recipe, `${recipe}/cook`, '/home');
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Set a timer' }).click();
	const started = page.waitForResponse((response) => response.url().endsWith('/api/timers'));
	await page.getByRole('button', { name: /^Start \d+-minute timer$/ }).click();
	await started;
	await page.keyboard.press('Escape');

	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();
	await page.goto('/home');
	await expect(bar(page)).toBeVisible();
	await expect(page.getByRole('link', { name: /Timer.*Back/i })).toBeVisible();
});

test('the copies are made without meeting a raccoon, and signing out deletes them', async ({
	browser
}) => {
	const context = await browser.newContext({ storageState: storageStateFor('owner') });
	const page = await context.newPage();
	const met: string[] = [];
	context.on('request', (request) => {
		if (request.serviceWorker() && new URL(request.url()).pathname === '/home') {
			met.push(request.headers()['x-offline-copy'] ?? 'missing');
		}
	});
	await page.goto('/tasks');
	await kept(page, '/home', '/tasks');
	expect(met).toEqual(['1']);

	// Signed out without the app's own button: the next visit finds nobody there.
	await context.clearCookies();
	await page.goto('/tasks');
	await expect(page).toHaveURL(/\/login$/);
	await expect
		.poll(() =>
			page.evaluate(async () => (await caches.keys()).filter((name) => name.includes('-pages-')))
		)
		.toEqual([]);
	await context.close();
});
