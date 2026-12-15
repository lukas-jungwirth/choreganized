/**
 * Installing the app (→ SPEC §1.5a, DECISIONS #365). Playwright's browser never
 * makes a real offer (its contexts are private ones), so each test hands the
 * page a stand-in for Chromium's `beforeinstallprompt`.
 */
import { expect, test, type Page } from '@playwright/test';
import { freshAccount } from '../visual/screens';

const IPHONE =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

type Asked = Window & { asked?: number };

/** What Chromium fires: cancelable, with a dialog to open and an answer to wait for. */
function offerInstall(outcome: 'accepted' | 'dismissed') {
	const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
		prompt: async () => {
			(window as Asked).asked = ((window as Asked).asked ?? 0) + 1;
		},
		userChoice: Promise.resolve({ outcome })
	});
	window.dispatchEvent(offer);
}

const asked = (page: Page) => page.evaluate(() => (window as Asked).asked ?? 0);
const tab = (page: Page, name: string) =>
	page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name });
const card = (page: Page) => page.getByText('Add to your home screen', { exact: true });

/** Everything up to the install step, the way a new household gets there. */
async function toInstallStep(page: Page) {
	await freshAccount(page);
	await page.goto('/onboarding/create');
	await page.getByLabel('Household name').fill('Testgasse 3');
	await page.getByLabel('Your display name').fill('Fresh');
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.waitForURL(/\/onboarding\/tabs$/);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.waitForURL(/\/onboarding\/invite$/);
	await page.getByRole('link', { name: 'Continue' }).click();
}

test('an offer made on another tab reaches Home, and survives leaving it', async ({ page }) => {
	await page.goto('/tasks');
	await expect(tab(page, 'Home')).toBeVisible();
	await page.evaluate(offerInstall, 'dismissed' as const);

	await tab(page, 'Home').click();
	await expect(card(page)).toBeVisible();
	await tab(page, 'Tasks').click();
	await expect(page).toHaveURL(/\/tasks/);
	await tab(page, 'Home').click();
	await expect(card(page)).toBeVisible();
});

test('an offer made before the app’s code has loaded is not lost', async ({ page }) => {
	await page.addInitScript((fire) => {
		document.addEventListener('readystatechange', () => new Function(`(${fire})('dismissed')`)(), {
			once: true
		});
	}, offerInstall.toString());
	await page.goto('/home');
	await expect(card(page)).toBeVisible();
});

test('"Not now" on Home is not the end: Settings still opens the dialog', async ({ page }) => {
	await page.goto('/home');
	await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
	await page.evaluate(offerInstall, 'accepted' as const);
	await expect(card(page)).toBeVisible();
	await page.getByRole('button', { name: 'Not now' }).click();
	await expect(card(page)).toBeHidden();

	await page.getByRole('link', { name: 'Settings' }).click();
	const row = page.getByRole('button', { name: 'Install app' });
	await row.click();
	await expect.poll(() => asked(page)).toBe(1);
	// Installed: nothing left to offer.
	await expect(row).toBeHidden();
});

test('without an offer, Settings explains the browser menu', async ({ page }) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Install app' }).click();
	const sheet = page.getByRole('dialog', { name: 'Install the app' });
	await expect(sheet.getByText('Open your browser’s menu.')).toBeVisible();
});

test('onboarding ends with a button that opens the dialog', async ({ page }) => {
	await toInstallStep(page);
	await expect(page).toHaveURL(/\/onboarding\/install$/);
	await expect(page.getByText('Open your browser’s menu.')).toBeVisible();

	// The offer may well arrive while the step is open; the button replaces the steps.
	await page.evaluate(offerInstall, 'accepted' as const);
	await expect(page.getByText('Open your browser’s menu.')).toBeHidden();
	await page.getByRole('button', { name: 'Install app' }).click();
	await expect.poll(() => asked(page)).toBe(1);

	await expect(page.getByRole('heading', { name: 'All set' })).toBeVisible();
	await page.getByRole('link', { name: 'Move in' }).click();
	await expect(page).toHaveURL(/\/home$/);
});

test('"Later" isn’t followed by the same question on Home', async ({ page }) => {
	await toInstallStep(page);
	await expect(page).toHaveURL(/\/onboarding\/install$/);
	await page.evaluate(offerInstall, 'dismissed' as const);
	await expect(page.getByRole('button', { name: 'Install app' })).toBeVisible();
	await page.getByRole('link', { name: 'Later' }).click();
	await expect(page).toHaveURL(/\/home$/);
	await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
	await expect(card(page)).toBeHidden();

	// Next visit it may ask.
	await page.reload();
	await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
	await page.evaluate(offerInstall, 'dismissed' as const);
	await expect(card(page)).toBeVisible();
});

test.describe('on an iPhone', () => {
	test.use({ userAgent: IPHONE });

	test('the step shows the Share sheet’s way', async ({ page }) => {
		await toInstallStep(page);
		await expect(page.getByText('Scroll down and choose “Add to Home Screen”.')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Install app' })).toBeHidden();
	});

	test('inside the installed app nothing asks to install it', async ({ page }) => {
		await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
		await toInstallStep(page);
		await expect(page).toHaveURL(/\/home$/);
		// A reload of the step itself leads Home too.
		await page.goto('/onboarding/install');
		await expect(page).toHaveURL(/\/home$/);

		await page.getByRole('link', { name: 'Settings' }).click();
		await expect(page.getByText('This device', { exact: true })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Install app' })).toBeHidden();
	});
});
