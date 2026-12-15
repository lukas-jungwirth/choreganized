/**
 * From a bare account to a household (→ SPEC §1.2–1.4). A brand-new sign-up
 * each run, so the journey starts where a real first sign-in does.
 */
import { expect, request, test, type Page } from '@playwright/test';
import { ALPHABET } from '../../src/lib/utils/invite-code';
import { freshAccount } from '../visual/screens';

test.use({ storageState: { cookies: [], origins: [] } });

test('create a household: chooser → set up → tabs → invite → home', async ({
	browser,
	baseURL
}) => {
	const api = await request.newContext({ baseURL });
	const email = `fresh-${Date.now()}@e2e.test`;
	const signUp = await api.post('/api/auth/sign-up/email', {
		data: { name: 'Fresh Person', email, password: 'e2e-password-fresh' }
	});
	expect(signUp.ok()).toBe(true);
	const context = await browser.newContext({ storageState: await api.storageState() });
	await api.dispose();
	const page = await context.newPage();

	await page.goto('/');
	await expect(page).toHaveURL(/\/onboarding$/);
	await expect(page.getByRole('heading', { name: 'Welcome, Fresh' })).toBeVisible();

	await page.getByText('Create a household').click();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/onboarding\/create$/);

	await page.getByLabel('Household name').fill('Testgasse 1');

	// 20 characters at most (→ DECISIONS #267): the field stops there, and a 21st
	// that gets past the attribute is refused with the reason under the field.
	const name = page.getByLabel('Your display name');
	await expect(name).toHaveAttribute('maxlength', '20');
	await name.evaluate((input) => input.removeAttribute('maxlength'));
	await name.fill('x'.repeat(21));
	await page.locator('label', { has: page.getByRole('radio', { name: 'Terracotta' }) }).click();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Keep it under 20 characters.')).toBeVisible();
	await expect(page).toHaveURL(/\/onboarding\/create$/);

	await page.getByLabel('Your display name').fill('Fresh');
	// The radio itself is visually hidden behind the swatch; the label takes the tap.
	await page.locator('label', { has: page.getByRole('radio', { name: 'Terracotta' }) }).click();
	await expect(page.getByRole('radio', { name: 'Terracotta' })).toBeChecked();
	await page.getByRole('button', { name: 'Continue' }).click();

	// Everything is on, and Continue takes it as it is.
	await expect(page).toHaveURL(/\/onboarding\/tabs$/);
	await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(4);
	await page.getByRole('button', { name: 'Continue' }).click();

	await expect(page).toHaveURL(/\/onboarding\/invite$/);
	await expect(page.locator('.code')).toHaveText(/^[A-Z2-9]{3}\W?[A-Z2-9]{3}$/);

	await page.goto('/');
	await expect(page).toHaveURL(/\/home$/);
	await expect(page.getByText('Testgasse 1')).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link')).toHaveCount(5);

	// Nothing planned, nothing due: the dashed "add dinner" card is the first
	// card, the raccoon sits on it, and its waist must not show through.
	const addDinner = page.locator('a.empty[href="/cooking"]');
	await expect(addDinner).toBeVisible();
	const [card, screen] = await Promise.all([
		addDinner.evaluate((element) => getComputedStyle(element).backgroundColor),
		page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
	]);
	expect(card).toBe(screen);

	await context.close();
});

test('the creator leaves tabs off, and whoever joins gets the same ones unasked', async ({
	browser,
	baseURL
}) => {
	const newcomer = async () => {
		const page = await (await browser.newContext({ baseURL })).newPage();
		await freshAccount(page);
		return page;
	};
	const bar = (page: Page) =>
		page
			.getByRole('navigation', { name: 'Sections' })
			.getByRole('link')
			.evaluateAll((links) => links.map((link) => link.getAttribute('href')));

	const page = await newcomer();
	await page.goto('/onboarding/create');
	await page.getByLabel('Household name').fill('Testgasse 2');
	await page.getByLabel('Your display name').fill('Fresh');
	await page.getByRole('button', { name: 'Continue' }).click();

	const tab = (name: string) => page.getByRole('checkbox', { name });
	await tab('Lists').uncheck();
	await tab('Cooking').uncheck();
	await tab('Expenses').uncheck();
	// The last one can't go, and still counts as on although its switch is locked.
	await expect(tab('Tasks')).toBeDisabled();
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/onboarding\/invite$/);

	// Back from the invite the answer is still there, and can change.
	await page.getByRole('link', { name: 'Back to choosing features' }).click();
	await expect(tab('Tasks')).toBeChecked();
	await expect(tab('Lists')).not.toBeChecked();
	await tab('Lists').check();
	await page.getByRole('button', { name: 'Continue' }).click();
	const code = (await page.locator('.code').innerText()).replace(/\W/g, '');
	await page.getByRole('link', { name: 'Continue' }).click();
	// Both ways in end on the install step, and "Later" is the way Home.
	await expect(page).toHaveURL(/\/onboarding\/install$/);
	await page.getByRole('link', { name: 'Later' }).click();
	await expect(page).toHaveURL(/\/home$/);
	expect(await bar(page)).toEqual(['/home', '/shopping', '/tasks']);

	const joiner = await newcomer();
	await joiner.goto(`/onboarding/join?code=${code}`);
	await joiner.getByLabel('Your display name').fill('Elisabeth');
	await joiner.locator('label', { has: joiner.getByRole('radio', { name: 'Blue' }) }).click();
	await joiner.getByRole('button', { name: 'Join household' }).click();
	await expect(joiner).toHaveURL(/\/onboarding\/install$/);
	await joiner.getByRole('link', { name: 'Later' }).click();
	await expect(joiner).toHaveURL(/\/home$/);
	expect(await bar(joiner)).toEqual(['/home', '/shopping', '/tasks']);
	// The question is the owner's.
	await joiner.goto('/onboarding/tabs');
	await expect(joiner).toHaveURL(/\/home$/);

	// Settings → Features changes it later.
	await page.goto('/settings');
	await expect(page.getByRole('button', { name: /^Features/ })).toContainText('2 of 4');

	await joiner.context().close();
	await page.context().close();
});

test('the chooser shows who is signed in and lets them switch account', async ({
	browser,
	baseURL
}) => {
	const api = await request.newContext({ baseURL });
	const email = `wrong-account-${Date.now()}@e2e.test`;
	const signUp = await api.post('/api/auth/sign-up/email', {
		data: { name: 'Wrong Account', email, password: 'e2e-password-wrong' }
	});
	expect(signUp.ok()).toBe(true);
	const context = await browser.newContext({ storageState: await api.storageState() });
	await api.dispose();
	const page = await context.newPage();

	await page.goto('/onboarding');
	await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
	// Continue stays on screen at the phone width the app is built for.
	await page.setViewportSize({ width: 390, height: 700 });
	await expect(page.getByRole('button', { name: 'Continue' })).toBeInViewport({ ratio: 1 });

	await page.getByRole('button', { name: 'Use another account' }).click();
	await expect(page).toHaveURL(/\/login$/);
	// Signed out for real: onboarding sends us back to login.
	await page.goto('/onboarding');
	await expect(page).toHaveURL(/\/login$/);

	await context.close();
});

test('every invite code stays on one line, however wide its letters', async ({
	browser,
	baseURL
}) => {
	const api = await request.newContext({ baseURL });
	const email = `fresh-code-${Date.now()}@e2e.test`;
	const signUp = await api.post('/api/auth/sign-up/email', {
		data: { name: 'Fresh Person', email, password: 'e2e-password-fresh' }
	});
	expect(signUp.ok()).toBe(true);
	const context = await browser.newContext({ storageState: await api.storageState() });
	await api.dispose();
	const page = await context.newPage();

	await page.goto('/onboarding/create');
	await page.getByLabel('Household name').fill('Breite Gasse 1');
	await page.getByLabel('Your display name').fill('Fresh');
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.waitForURL(/\/onboarding\/tabs$/);
	await page.goto('/onboarding/invite');
	await page.evaluate(() => document.fonts.ready);

	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 800 });
		const tooWide = await page.evaluate((alphabet) => {
			const code = document.querySelector<HTMLElement>('.code')!;
			const room = code.clientWidth;
			return [...alphabet].flatMap((char) => {
				code.textContent = `${char.repeat(3)}-${char.repeat(3)}`;
				const text = document.createRange();
				text.selectNodeContents(code);
				const box = text.getBoundingClientRect();
				const lines = text.getClientRects().length;
				return box.width > room || lines > 1 ? [code.textContent] : [];
			});
		}, ALPHABET);
		expect(tooWide, `codes that don't fit at ${width}px`).toEqual([]);
	}
	await context.close();
});

test('the colour picker fills the row: six 38px dots, then the rest', async ({ page }) => {
	// → DECISIONS #300: the last dot of the first row ends where the name field
	// ends, instead of four to a row leaving a third of it empty.
	await freshAccount(page);
	await page.goto('/onboarding/create');
	const dots = page.getByRole('radiogroup', { name: 'Your colour' }).locator('.dot');
	await expect(dots).toHaveCount(8);
	const boxes = await dots.evaluateAll((all) =>
		all.map((dot) => {
			const { left, right, top, width } = dot.getBoundingClientRect();
			return { left, right, top: Math.round(top), width };
		})
	);
	expect(boxes.every((box) => box.width === 38)).toBe(true);
	const rows = [...new Set(boxes.map((box) => box.top))];
	expect(rows.map((top) => boxes.filter((box) => box.top === top).length)).toEqual([6, 2]);
	const field = (await page.getByLabel('Your display name').boundingBox())!;
	expect(Math.abs(boxes[5].right - (field.x + field.width))).toBeLessThanOrEqual(1);
	expect(boxes[6].left).toBe(boxes[0].left);
});
