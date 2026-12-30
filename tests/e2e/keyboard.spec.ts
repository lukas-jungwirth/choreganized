/**
 * The whole app from a keyboard (→ SPEC §8 "Keyboard and small windows",
 * DECISIONS #388–#392): every stop of the Tab key can be seen, no action drops
 * the focus, what can be dragged can be moved without it, and a low window still
 * shows its content. The rules every screen shares are walked in one loop.
 */
import { SCREENS } from '../visual/screens';
import { SEED, storageStateFor } from './accounts';
import { expect, test, type Locator, type Page } from './test';
import { tabThrough } from './tab-walk';

const fresh = (word: string) => `${word} ${Date.now().toString(36)}`;

/** Focus an element the way Tab would, so what follows counts as the keyboard's. */
async function reach(target: Locator): Promise<void> {
	await target.focus();
	await target.page().keyboard.press('Shift');
}

test.describe('every stop of the Tab key', () => {
	test.use({ storageState: storageStateFor('visual') });

	const WALKED = [
		'home',
		'shopping',
		'shopping-list',
		'tasks',
		'week',
		'recipes',
		'recipe',
		'recipe-new',
		'recipe-edit-part',
		'recipe-review',
		'cook-get-ready',
		'expenses',
		'expenses-history',
		'expenses-add',
		'expenses-settle',
		'expenses-series',
		'stores',
		'settings',
		'settings-tab-order',
		'raccoon-album',
		'raccoon-card',
		'login'
	];

	test('is on screen, under no bar, and shows its ring', async ({ page, context }) => {
		test.setTimeout(60_000);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const cookies = await context.cookies();
		const found: string[] = [];
		for (const name of WALKED) {
			const screen = SCREENS.find((one) => one.name === name)!;
			await context.clearCookies();
			if (!screen.signedOut) await context.addCookies(cookies);
			if (screen.navigate) await screen.navigate(page);
			else await page.goto(screen.path);
			const { stops, problems } = await tabThrough(page);
			expect(stops, `${name} was walked`).toBeGreaterThan(1);
			found.push(...problems.map((one) => `${name}: ${one.problem}: ${one.stop}`));
		}
		expect(found).toEqual([]);
	});

	test('is on screen at 400% zoom too', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 256 });
		const found: string[] = [];
		for (const name of ['shopping-list', 'recipe-new', 'settings']) {
			const screen = SCREENS.find((one) => one.name === name)!;
			if (screen.navigate) await screen.navigate(page);
			else await page.goto(screen.path);
			const { problems } = await tabThrough(page);
			found.push(
				...problems.filter((one) => one.problem === 'covered').map((one) => `${name}: ${one.stop}`)
			);
		}
		expect(found).toEqual([]);
	});
});

test.describe('the focus is not lost', () => {
	/** Three names on Grocery, in this order. */
	async function threeItems(page: Page): Promise<string[]> {
		await page.goto('/shopping');
		const field = page.getByPlaceholder(`Add to ${SEED.stores[0]}…`);
		const names = ['Ones', 'Twos', 'Threes'].map(fresh);
		for (const name of names) {
			await field.fill(name);
			await field.press('Enter');
			await expect(page.getByRole('button', { name: `Check off ${name}` })).toBeVisible();
		}
		return names;
	}

	test('ticking an item goes on to the next one, and Undo back to where it was', async ({
		page
	}) => {
		const [one, two, three] = await threeItems(page);
		await reach(page.getByRole('button', { name: `Check off ${one}` }));
		await page.keyboard.press('Space');
		await expect(page.getByRole('button', { name: `Check off ${two}` })).toBeFocused();

		const undo = page.locator('[data-toast]').getByRole('button', { name: 'Undo' });
		await reach(undo);
		await page.keyboard.press('Enter');
		await expect(undo).toHaveCount(0);
		await expect(page.getByRole('button', { name: `Check off ${two}` })).toBeFocused();

		// Deleted from its own sheet, its row's neighbour takes over.
		await reach(page.getByRole('button', { name: new RegExp(`^${two}.*Edit$`) }));
		await page.keyboard.press('Enter');
		await reach(page.getByRole('button', { name: 'Delete item' }));
		await page.keyboard.press('Enter');
		await expect(page.getByRole('button', { name: `Check off ${two}` })).toHaveCount(0);
		await expect(page.getByRole('button', { name: new RegExp(`^${three}.*Edit$`) })).toBeFocused();
	});

	test('after a finger nothing is focused for it', async ({ page }) => {
		const [one, two] = await threeItems(page);
		await page.getByRole('button', { name: `Check off ${one}` }).click();
		await expect(page.locator('[data-toast]').getByRole('button', { name: 'Undo' })).toBeVisible();
		await expect(page.getByRole('button', { name: `Check off ${one}` })).toHaveCount(0);
		await page.waitForTimeout(100);
		await expect(page.getByRole('button', { name: `Check off ${two}` })).not.toBeFocused();
	});

	test('a phone’s keyboard, once put away, stays away', async ({ page }) => {
		const [one] = await threeItems(page);
		const field = page.getByPlaceholder(`Add to ${SEED.stores[0]}…`);
		await field.click();
		await page.keyboard.type(fresh('Fours'));
		await page.keyboard.press('Enter');
		await expect(field).toHaveValue('');
		// "Done" above the keyboard: the field lets go, without a tap on the page.
		await field.evaluate((el: HTMLElement) => el.blur());
		// Something changes on the page meanwhile.
		await page.evaluate(() => document.body.append(document.createElement('i')));
		await page.waitForTimeout(200);
		await expect(field).not.toBeFocused();
		await expect(page.getByRole('button', { name: `Check off ${one}` })).toBeVisible();
	});

	test('a switch keeps it while it saves', async ({ page }) => {
		await page.goto('/settings');
		const nudges = page.getByRole('checkbox', { name: 'Overdue nudges' });
		for (let twice = 0; twice < 2; twice += 1) {
			await reach(nudges);
			const saved = page.waitForResponse((response) => response.url().includes('?/notify'));
			await page.keyboard.press('Space');
			await saved;
			await expect(nudges).toBeEnabled();
			await expect(nudges).toBeFocused();
		}
	});

	test('in the recipe editor, a row or a step that goes hands it on', async ({ page }) => {
		await page.goto('/cooking/recipes/new');
		const add = page.getByRole('textbox', { name: 'Add an ingredient' });
		for (const line of ['1 onion', '2 carrots', '3 potatoes']) {
			await add.fill(line);
			await add.press('Enter');
		}
		await reach(page.getByRole('button', { name: /onion.* Edit$/ }));
		await page.keyboard.press('Enter');
		await reach(page.getByRole('button', { name: 'Remove ingredient' }));
		await page.keyboard.press('Enter');
		await expect(page.getByRole('button', { name: /carrots.* Edit$/ })).toBeFocused();

		await page.getByRole('textbox', { name: 'Step 1' }).fill('Peel');
		await page.getByRole('button', { name: '+ Add step' }).click();
		await page.getByRole('textbox', { name: 'Step 2' }).fill('Boil');

		// Moved, the step keeps its ⋯; its menu closed with the press.
		const more = page.getByRole('button', { name: 'More for step 1' });
		await reach(more);
		await page.keyboard.press('Enter');
		await expect(more).toHaveAttribute('aria-expanded', 'true');
		await reach(page.getByRole('button', { name: 'Move down' }));
		await page.keyboard.press('Enter');
		await expect(page.getByRole('textbox', { name: 'Step 2' })).toHaveValue('Peel');
		await expect(page.getByRole('button', { name: 'More for step 2' })).toBeFocused();

		// Escape closes the menu and stays on its button.
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('button', { name: 'Move up' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'More for step 2' })).toBeFocused();
	});

	test('cook mode: Next all the way to Finish, and a timer paused and resumed', async ({
		page
	}) => {
		await page.goto('/cooking/recipes');
		await page
			.getByRole('link', { name: new RegExp(SEED.recipes.curry) })
			.first()
			.click();
		await page.getByRole('link', { name: 'Cook', exact: true }).click();
		await reach(page.getByRole('button', { name: 'Start cooking' }));
		await page.keyboard.press('Enter');
		const next = page.getByRole('button', { name: 'Next step' });
		await expect(next).toBeFocused();

		await reach(page.getByRole('button', { name: 'Set a timer' }));
		await page.keyboard.press('Enter');
		await page
			.getByRole('dialog')
			.getByRole('button', { name: /^Start/ })
			.press('Enter');
		const pause = page.getByRole('button', { name: 'Pause' });
		await expect(pause).toBeVisible();
		const understood = page.getByRole('button', { name: 'Got it' });
		if (await understood.isVisible()) await understood.press('Enter');
		await reach(pause);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(pause).toBeFocused();
		await reach(page.getByRole('button', { name: 'Cancel' }));
		await page.keyboard.press('Enter');
		await expect(pause).toHaveCount(0);
		await expect(page.locator('body')).not.toBeFocused();

		const finish = page.getByRole('link', { name: 'Finish' });
		await reach(next);
		for (let step = 0; step < 12 && !(await finish.isVisible()); step += 1) {
			await page.keyboard.press('Enter');
			await page.waitForTimeout(60);
		}
		await expect(finish).toBeFocused();
	});

	test('an arrow at the end of its list hands over to the other one', async ({ page }) => {
		await page.goto('/shopping/stores');
		await reach(page.getByRole('button', { name: `Move ${SEED.stores[1]} up` }));
		await page.keyboard.press('Enter');
		await expect(page.getByRole('button', { name: `Move ${SEED.stores[1]} up` })).toBeDisabled();
		const down = page.getByRole('button', { name: `Move ${SEED.stores[1]} down` });
		await expect(down).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.getByRole('button', { name: `Move ${SEED.stores[0]} up` })).toBeDisabled();
		await expect(down).toBeFocused();
	});

	test.describe('signing in', () => {
		test.use({ storageState: { cookies: [], origins: [] } });

		test('the code field takes over once the code is sent, and after a wrong one', async ({
			page
		}) => {
			await page.goto('/login');
			const email = page.getByLabel('Email');
			await email.fill(`keys-${Date.now()}@e2e.test`);
			await page.getByRole('button', { name: 'Get a sign-in code' }).press('Enter');
			const code = page.getByLabel('Code');
			await expect(code).toBeFocused();

			await page.keyboard.type('000000');
			await expect(page.getByRole('alert')).toBeVisible();
			await expect(code).toBeFocused();
			// Whole and refused, the boxes still say where the typing goes.
			const colours = await page
				.locator('.box')
				.evaluateAll((boxes) => boxes.map((box) => getComputedStyle(box).borderColor));
			expect(colours.at(-1)).not.toBe(colours[0]);

			await page.getByRole('button', { name: 'Use a different email' }).press('Enter');
			await expect(email).toBeFocused();
		});
	});
});

test('the Expenses menu closes on Escape, and when Tab leaves it', async ({ page }) => {
	await page.goto('/expenses');
	const more = page.getByRole('button', { name: 'More', exact: true });
	const all = page.getByRole('link', { name: 'All activity' }).first();
	const settings = page.getByRole('button', { name: 'Expense settings' });
	await reach(more);
	await page.keyboard.press('Enter');
	await expect(settings).toBeVisible();
	await expect(all).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(settings).toHaveCount(0);
	await expect(more).toBeFocused();

	await page.keyboard.press('Enter');
	await reach(settings);
	await page.keyboard.press('Tab');
	await expect(settings).toHaveCount(0);
});

test('expense suggestions are walked with the arrows', async ({ page }) => {
	await page.goto('/expenses');
	await page.getByRole('button', { name: 'Add expense' }).click();
	const what = page.getByRole('dialog').getByLabel('What for?');
	await what.pressSequentially('Weekly');
	const first = page.getByRole('listbox').getByRole('option').first();
	await expect(first).toBeVisible();
	const name = (await first.innerText()).trim();
	await page.keyboard.press('ArrowDown');
	await expect(first).toHaveAttribute('aria-selected', 'true');
	await page.keyboard.press('Enter');
	await expect(what).toHaveValue(name);
	await expect(what).toBeFocused();
	await expect(first).toHaveCount(0);

	// Escape closes the names, not the sheet.
	await what.fill('Weekl');
	await expect(first).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(first).toHaveCount(0);
	await expect(what).toBeVisible();
});

test.describe('moving a row without dragging it', () => {
	test('an item, from its own sheet', async ({ page }) => {
		await page.goto('/shopping');
		const field = page.getByPlaceholder(`Add to ${SEED.stores[0]}…`);
		const [above, below] = [fresh('Above'), fresh('Below')];
		for (const name of [above, below]) {
			await field.fill(name);
			await field.press('Enter');
			await expect(page.getByRole('button', { name: `Check off ${name}` })).toBeVisible();
		}
		await page.getByRole('button', { name: new RegExp(`^${below}.*Edit$`) }).click();
		const saved = page.waitForResponse((response) => response.url().includes('?/reorder'));
		await page.getByRole('button', { name: `Move ${below} up` }).click();
		await saved;
		await page.reload();
		const rows = page.locator('section.card').filter({ hasText: above });
		await expect(rows).toContainText(new RegExp(`${below}[\\s\\S]*${above}`));
	});

	test('an ingredient, from its own sheet', async ({ page }) => {
		await page.goto('/cooking/recipes/new');
		const add = page.getByRole('textbox', { name: 'Add an ingredient' });
		for (const line of ['1 onion', '2 carrots', '3 potatoes']) {
			await add.fill(line);
			await add.press('Enter');
		}
		await page.getByRole('button', { name: /potatoes.* Edit$/ }).click();
		const sheet = page.getByRole('dialog');
		await expect(sheet.getByText('3 of 3')).toBeVisible();
		await sheet.getByRole('button', { name: 'Move potatoes up' }).click();
		await expect(sheet.getByText('2 of 3')).toBeVisible();
		await sheet.getByRole('button', { name: 'Move potatoes up' }).click();
		await expect(sheet.getByRole('button', { name: 'Move potatoes up' })).toBeDisabled();
		await sheet.getByRole('button', { name: 'Done' }).click();
		const names = page.getByRole('list', { name: 'Ingredients' });
		await expect(names).toHaveText(/potatoes[\s\S]*onion[\s\S]*carrots/);
	});

	test('from the keyboard, said in German, and the grip keeps the focus', async ({
		page,
		context,
		baseURL
	}) => {
		const speak = (locale: string) =>
			context.request.post('/settings?/language', {
				form: { locale },
				headers: { origin: baseURL! },
				maxRedirects: 0
			});
		await speak('de');
		try {
			await page.goto('/settings');
			await page.getByRole('button', { name: /^Reihenfolge der Tabs/ }).click();
			const grip = page.getByRole('button', { name: 'Aufgaben verschieben' });
			const said = page.getByRole('dialog').locator('[aria-live="assertive"]');
			await reach(grip);
			await page.keyboard.press('Enter');
			await expect(said).toHaveText(/^Aufgaben wird verschoben/);
			await page.keyboard.press('ArrowUp');
			await expect(said).toHaveText(/^Aufgaben: \d von 4$/);
			await page.keyboard.press('ArrowDown');
			await page.keyboard.press('Enter');
			await expect(said).toHaveText(/^Aufgaben abgelegt/);
			await expect(grip).toBeFocused();
			// Nothing of the library's own English is offered or said.
			await expect(page.locator('[aria-describedby^="dnd-zone"]')).toHaveCount(0);
			await expect(page.locator('#dnd-action-aria-alert')).toHaveText('');
		} finally {
			await speak('en');
		}
	});
});

test.describe('small windows', () => {
	test.use({ storageState: storageStateFor('cook') });

	/** The risotto's long step, in cook mode. */
	async function openStep(page: Page): Promise<void> {
		await page.goto('/cooking/recipes');
		await page
			.getByRole('link', { name: /Risotto/ })
			.first()
			.click();
		await page.getByRole('heading', { level: 1, name: 'Risotto' }).waitFor();
		await page.goto(`${new URL(page.url()).pathname}/cook?step=2`);
		await page.locator('.eyebrow').waitFor();
	}

	for (const [width, height] of [
		[844, 390],
		[320, 256]
	]) {
		test(`cook mode at ${width}×${height} scrolls as one page`, async ({ page }) => {
			await page.setViewportSize({ width, height });
			await openStep(page);
			const body = await page.locator('.body').evaluate((el) => ({
				shown: el.clientHeight,
				whole: el.scrollHeight
			}));
			expect(body.shown).toBeGreaterThanOrEqual(body.whole);
			await page.getByRole('button', { name: 'Next step' }).click();
			await expect(page.locator('.eyebrow')).toBeInViewport();
		});
	}

	test('a long step on a phone is a stop of its own, so the arrows can scroll it', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 600 });
		await openStep(page);
		const step = page.getByRole('region', { name: /^Step 2 of/ });
		await reach(step);
		await page.keyboard.press('End');
		await expect.poll(() => step.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
	});

	test('nothing is wider than a 320px screen', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 568 });
		for (const path of ['/home', '/shopping', '/cooking', '/tasks', '/expenses', '/settings']) {
			await page.goto(path);
			const title = page.getByRole('heading', { level: 1 });
			const lines = await title.evaluate((el) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				return new Set([...range.getClientRects()].map((one) => Math.round(one.top))).size;
			});
			if (path !== '/home') expect(lines, `the title of ${path}`).toBe(1);
			const nav = page.getByRole('navigation', { name: 'Sections' });
			const over = await nav.evaluate((bar) =>
				[...bar.querySelectorAll('a')].map((tab) => tab.getBoundingClientRect().right)
			);
			expect(Math.max(...over), path).toBeLessThanOrEqual(320);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
				path
			).toBeLessThanOrEqual(320);
		}
		await page.context().clearCookies();
		const signUp = await page.request.post('/api/auth/sign-up/email', {
			data: { name: 'Small', email: `small-${Date.now()}@e2e.test`, password: 'e2e-password-small' }
		});
		expect(signUp.ok()).toBe(true);
		await page.goto('/onboarding/create');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			320
		);
	});

	test('the installed app turns with the phone', async ({ request }) => {
		const manifest = await (await request.get('/manifest.webmanifest')).json();
		expect(manifest.orientation).toBeUndefined();
	});
});
