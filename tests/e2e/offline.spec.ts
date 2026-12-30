/**
 * No connection (→ SPEC §8, DECISIONS #368): the screens the phone kept a copy
 * of still open, say how old they are, and refuse every change.
 *
 * `setOffline` cuts the service worker off as well as the page, which is what
 * makes this the real thing: nothing but the copies can answer.
 */
import { expect, test, type BrowserContext, type Page } from './test';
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

const reconnect = (context: BrowserContext) => context.setOffline(false);

test.afterEach(async ({ page, context }) => {
	await reconnect(context);
	for (const { id } of runningTimers()) await page.request.delete(`/api/timers/${id}`);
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

	// A cold start, the way opening the installed app is one. The copy is held to the same
	// policy as the page it was made from.
	const copy = await page.goto('/shopping');
	expect(await copy?.headerValue('content-security-policy')).toContain("script-src 'self' 'nonce-");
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

	// A copy from a build this phone hasn't got the scripts of is no copy.
	await page.goto('/cooking/recipes');
	const other = page.locator('a[href^="/cooking/recipes/"]:not([href$="/new"])', {
		hasNotText: SEED.recipes.curry
	});
	await page.evaluate(
		async (path) =>
			(await caches.open('haushaltsheld-pages-9999999999999')).put(
				path,
				new Response('<p>later</p>')
			),
		(await other.first().getAttribute('href'))!
	);
	await other.first().click();
	await expect(page.getByText('Not available offline')).toBeVisible();
	await expect(page).toHaveURL(/\/cooking\/recipes$/);

	// Typed in, or a notification: the worker's own page.
	await page.goto('/settings');
	await expect(page.getByRole('heading', { name: /offline/ })).toBeVisible();
	await page.getByRole('link', { name: 'Go to Home' }).click();
	await expect(bar(page)).toBeVisible();
});

test('coming back to the app with no signal leaves the open recipe on screen', async ({
	page,
	context
}) => {
	// A phone on a Wi-Fi with no internet behind it: the browser says it is online.
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'onLine', { get: () => true });
		window.addEventListener('offline', (event) => event.stopImmediatePropagation(), true);
	});
	await openCurry(page);
	await page.getByRole('link', { name: 'Cook', exact: true }).click();
	await page.getByRole('button', { name: 'Start cooking' }).click();
	await page.evaluate(() => Object.assign(window, { sameDocument: true }));

	await context.setOffline(true);
	// Past the second in which a refetch would only repeat the one just done.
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
	await page.getByRole('button', { name: 'Start cooking' }).click();
	const started = page.waitForResponse((response) => response.url().endsWith('/api/timers'));
	await page.getByRole('button', { name: 'Start 2:00 timer' }).click();
	await started;
	await page.keyboard.press('Escape');

	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();
	await page.goto('/home');
	await expect(bar(page)).toBeVisible();
	const dock = page.getByRole('link', { name: /back to cooking$/ });
	await expect(dock).toBeVisible();

	// Stopping one works without the server, which hears of it later; until then
	// neither a change of screen nor being back online brings it back.
	await dock.click();
	await page.getByRole('button', { name: 'Pause' }).click();
	await expect(page.getByText('Not possible offline')).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await page.goto('/home');
	await expect(bar(page)).toBeVisible();
	await expect(dock).toHaveCount(0);
	await reconnect(context);
	await expect(bar(page)).toBeHidden({ timeout: 15_000 });
	await expect.poll(() => runningTimers().length).toBe(0);
	await page.reload();
	await expect(dock).toHaveCount(0);
});

test('a timer stopped offline is stopped for good once the app is opened with a connection', async ({
	page,
	context
}) => {
	const recipe = await openCurry(page);
	await page.goto(`${recipe}/cook?step=1`);
	const started = page.waitForResponse((response) => response.url().endsWith('/api/timers'));
	await page.getByRole('button', { name: 'Start 2:00 timer' }).click();
	await started;
	await page.keyboard.press('Escape');
	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();

	// Closed there and opened again at home: never offline on this page.
	await page.close();
	expect(runningTimers()).toHaveLength(1);
	await reconnect(context);
	const later = await context.newPage();
	await later.goto('/tasks');
	await expect.poll(() => runningTimers().length).toBe(0);
	await later.close();
});

test('a paused timer is still there after a change of screen offline', async ({
	page,
	context
}) => {
	const recipe = await openCurry(page);
	await kept(page, `${recipe}/cook`, '/home');
	await page.goto(`${recipe}/cook?step=1`);
	const started = page.waitForResponse((response) => response.url().endsWith('/api/timers'));
	await page.getByRole('button', { name: 'Start 2:00 timer' }).click();
	await started;
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Pause' }).click();
	await expect.poll(() => runningTimers().length).toBe(0);

	await context.setOffline(true);
	await page.goto('/home');
	await expect(bar(page)).toBeVisible();
	await page.goto(`${recipe}/cook?step=1`);
	await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
	await expect(page.getByRole('timer')).toContainText(/2:00|1:5\d/);
});

test('one failed check is put right in a moment, not at the next round', async ({
	page,
	context
}) => {
	await page.goto('/tasks');
	let failures = 0;
	await context.route('**/api/health', (route) =>
		failures++ === 0 ? route.abort() : route.fallback()
	);
	await page.waitForTimeout(1100);
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(bar(page)).toBeVisible();
	await expect(bar(page)).toBeHidden({ timeout: 5000 });
	await context.unrouteAll();
});

test('a session that ended meanwhile leads to the sign-in page, however slow the line', async ({
	browser
}) => {
	const context = await browser.newContext({ storageState: storageStateFor('owner') });
	const page = await context.newPage();
	await page.goto('/tasks');
	await kept(page, '/tasks');
	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();

	await context.clearCookies();
	// Slower than a tap on a link waits for, faster than the check gives up.
	await context.route('**/api/health', async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 1500));
		await route.fallback();
	});
	await context.setOffline(false);
	await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
	await context.unrouteAll({ behavior: 'ignoreErrors' });
	await context.close();
});

test('changing the appearance changes the copies too', async ({ browser }) => {
	const context = await browser.newContext({ storageState: storageStateFor('owner') });
	const page = await context.newPage();
	const recipe = await openCurry(page);
	await kept(page, recipe);
	await page.goto('/settings');
	await page.getByRole('button', { name: /^Appearance/ }).click();
	await page.getByRole('button', { name: /^Dark/ }).click();
	await expect
		.poll(
			() =>
				page.evaluate(
					async (path) => (await (await caches.match(path))!.text()).includes('data-theme="dark"'),
					recipe
				),
			{ timeout: 20_000 }
		)
		.toBe(true);
	await context.close();
});

test('the page for a screen without a copy speaks the phone’s language', async ({ browser }) => {
	const context = await browser.newContext({
		storageState: storageStateFor('owner'),
		locale: 'de-AT'
	});
	const page = await context.newPage();
	await page.goto('/tasks');
	await kept(page, '/tasks');
	await context.setOffline(true);
	await page.goto('/settings');
	await expect(page.getByRole('heading', { name: 'Du bist offline' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Zur Startseite' })).toBeVisible();
	await context.close();
});

test('a switch that saves by itself goes back when it is refused', async ({ page, context }) => {
	await page.goto('/settings');
	const toggle = page.getByRole('checkbox', { name: 'Task reminders' }).first();
	const was = await toggle.isChecked();
	await context.setOffline(true);
	await expect(bar(page)).toBeVisible();

	await toggle.press('Space');
	await expect(page.getByText('Not possible offline')).toBeVisible();
	await expect(toggle).toBeChecked({ checked: was });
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
