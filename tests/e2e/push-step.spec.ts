/**
 * Choosing notifications at the end of onboarding, and the card on Home that
 * leads there later (→ SPEC §1.5b, DECISIONS #369). Each test has an account of
 * its own: the answers belong to the member.
 */
import { expect, test, type Page } from '@playwright/test';
import { freshAccount } from '../visual/screens';
import { answerPush, canGetPush, pushAsked } from './push-device';

const STEP = /\/onboarding\/notifications$/;

const toggle = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page) => page.getByText('Want a heads-up?', { exact: true });

/** Everything up to the invite, the way a new household gets there. */
async function toInvite(page: Page, off: string[] = []) {
	await freshAccount(page);
	await page.goto('/onboarding/create');
	await page.getByLabel('Household name').fill('Testgasse 4');
	await page.getByLabel('Your display name').fill('Fresh');
	await button(page, 'Continue').click();
	await page.waitForURL(/\/onboarding\/tabs$/);
	for (const tab of off) await toggle(page, tab).uncheck();
	await button(page, 'Continue').click();
	await page.waitForURL(/\/onboarding\/invite$/);
}

async function toStep(page: Page, off?: string[]) {
	await toInvite(page, off);
	await page.getByRole('link', { name: 'Continue' }).click();
	await expect(page).toHaveURL(STEP);
}

/** On Home, and at its own address. */
async function atHome(page: Page) {
	await expect(page).toHaveURL(/\/home$/);
	await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
}

/**
 * The card appears a moment after Home, once the browser has been asked, so its
 * absence only counts after that moment has passed.
 */
async function noCard(page: Page) {
	await atHome(page);
	await page.waitForTimeout(500);
	await expect(card(page)).toBeHidden();
}

test('the choices are saved, and this device is switched on', async ({ page }) => {
	await canGetPush(page);
	await toStep(page);

	// The defaults of a new member (→ SPEC §6).
	await expect(page.getByRole('checkbox')).toHaveCount(6);
	await expect(toggle(page, 'Shopping list updates')).not.toBeChecked();
	await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(5);

	await toggle(page, 'Shopping list updates').check();
	await toggle(page, 'Expenses').uncheck();
	const registered = page.waitForResponse('**/api/push/subscribe');
	await button(page, 'Turn on notifications').click();
	expect((await registered).ok()).toBe(true);
	await expect(page).toHaveURL(/\/onboarding\/install$/);
	expect(await pushAsked(page)).toBe(1);

	await page.getByRole('link', { name: 'Later' }).click();
	await noCard(page);

	await page.getByRole('link', { name: 'Settings' }).click();
	await expect(toggle(page, 'Enable notifications on this device')).toBeChecked();
	await expect(toggle(page, 'Shopping list updates')).toBeChecked();
	await expect(toggle(page, 'Expenses')).not.toBeChecked();
	await expect(toggle(page, 'Birthdays')).toBeChecked();
});

test('"Don’t allow" saves the choices and goes on just the same', async ({ page }) => {
	await canGetPush(page, 'denied');
	await toStep(page);
	await toggle(page, 'Birthdays').uncheck();
	await button(page, 'Turn on notifications').click();
	await expect(page).toHaveURL(/\/onboarding\/install$/);

	await page.goto('/settings');
	await expect(toggle(page, 'Birthdays')).not.toBeChecked();
});

test('"Later" is quiet for the visit; then Home’s card leads back to the step', async ({
	page
}) => {
	await canGetPush(page, 'default');
	await toStep(page);
	await page.getByRole('link', { name: 'Later' }).click();
	await page.getByRole('link', { name: 'Later' }).click();
	await noCard(page);
	expect(await pushAsked(page)).toBe(0);

	// Next visit. The card opens the step, which leads back Home from there.
	await page.reload();
	await expect(card(page)).toBeVisible();
	await button(page, 'Choose').click();
	await expect(page).toHaveURL(/\/onboarding\/notifications\?from=home$/);
	// Closing the browser's dialog is no answer, but not asked again right away.
	await button(page, 'Turn on notifications').click();
	await noCard(page);
	expect(await pushAsked(page)).toBe(1);

	// "Not now" on the card is for good.
	await page.reload();
	await button(page, 'Not now').click();
	await expect(card(page)).toBeHidden();
	await page.reload();
	await noCard(page);
});

test('once answered, the step is gone from the way Back', async ({ page }) => {
	await canGetPush(page);
	await toInvite(page);
	await page.goto('/settings');
	await page.goto('/home');
	await button(page, 'Choose').click();
	await button(page, 'Turn on notifications').click();
	await noCard(page);

	// Left in the history it would draw Home under its own address, where Home's
	// forms go nowhere. Instead one Back is the Home before it, the next Settings.
	await page.goBack();
	await atHome(page);
	await page.goBack();
	await expect(page).toHaveURL(/\/settings$/);
});

test('with every switch off there is nothing to allow, then or later', async ({ page }) => {
	await canGetPush(page);
	await toStep(page);
	for (const name of [
		'Task reminders',
		'Overdue nudges',
		'Shop closing days',
		'Expenses',
		'Birthdays'
	]) {
		await toggle(page, name).uncheck();
	}
	await expect(button(page, 'Turn on notifications')).toBeHidden();
	await expect(page.getByRole('link', { name: 'Later' })).toBeHidden();
	await button(page, 'Continue').click();
	await expect(page).toHaveURL(/\/onboarding\/install$/);
	expect(await pushAsked(page)).toBe(0);

	await page.goto('/home');
	await noCard(page);
	await page.goto('/settings');
	await expect(toggle(page, 'Birthdays')).not.toBeChecked();
});

test('only what the household uses is asked about, and the rest stays as it was', async ({
	page
}) => {
	await canGetPush(page, 'denied');
	await toStep(page, ['Tasks', 'Expenses']);
	await expect(page.getByRole('checkbox')).toHaveCount(3);
	await expect(toggle(page, 'Task reminders')).toBeHidden();
	await button(page, 'Turn on notifications').click();
	await expect(page).toHaveURL(/\/onboarding\/install$/);

	// The tab comes back, and its reminders were never switched off.
	await page.goto('/settings');
	await button(page, 'Features 2 of 4').click();
	await page.getByRole('dialog').getByRole('checkbox', { name: 'Tasks' }).check();
	await expect(toggle(page, 'Task reminders')).toBeChecked();
});

test('a device that couldn’t be registered can try again', async ({ page, context }) => {
	await canGetPush(page);
	await toStep(page);
	await context.route('**/api/push/subscribe', (route) => route.fulfill({ status: 500 }));
	await button(page, 'Turn on notifications').click();
	await expect(page.getByRole('alert')).toHaveText(/That didn’t work/);
	await expect(page).toHaveURL(STEP);

	await context.unroute('**/api/push/subscribe');
	await button(page, 'Turn on notifications').click();
	await expect(page).toHaveURL(/\/onboarding\/install$/);
});

test('answering the dialog after "Later" doesn’t pull anyone back', async ({ page }) => {
	await canGetPush(page, 'open');
	await toStep(page);
	const saved = page.waitForResponse((response) => response.request().method() === 'POST');
	await button(page, 'Turn on notifications').click();
	await expect(button(page, 'Turning on…')).toBeDisabled();
	await saved;

	await page.getByRole('link', { name: 'Later' }).click();
	await expect(page).toHaveURL(/\/onboarding\/install$/);
	await page.getByRole('link', { name: 'Later' }).click();
	await atHome(page);

	const registered = page.waitForResponse('**/api/push/subscribe');
	await answerPush(page, 'granted');
	await registered;
	await page.waitForTimeout(500);
	await expect(page).toHaveURL(/\/home$/);
});

test('where notifications can’t work, the step is skipped', async ({ page }) => {
	// Headless Chromium as it is: blocked. An iPhone before installing looks the same.
	await toInvite(page);
	await page.getByRole('link', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/onboarding\/install$/);
	await page.goto('/onboarding/notifications?from=home');
	await noCard(page);
});
