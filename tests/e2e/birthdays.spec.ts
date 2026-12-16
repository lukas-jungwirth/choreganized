/**
 * Housemates' birthdays on Home (→ SPEC §15), as the `birthdays` household sees
 * them: two share today, a third has tomorrow. Who is told what, and when, is
 * `integration/birthdays.test.ts`; this is that the cards are really there.
 */
import { expect, test } from '@playwright/test';
import { storageStateFor } from './accounts';

test.use({ storageState: storageStateFor('birthdays') });

test('one card per day opens Home, today’s in party hats', async ({ page }) => {
	await page.goto('/home');
	const cards = page.locator('.birthday');
	await expect(cards).toHaveCount(2);

	const today = cards.nth(0);
	await expect(today).toContainText('Today');
	await expect(
		today.getByRole('heading', { name: 'Elisabeth and Jakob’s birthday', exact: true })
	).toBeVisible();
	await expect(today.locator('.hat')).toHaveCount(2);

	const tomorrow = cards.nth(1);
	await expect(tomorrow).toContainText('Tomorrow');
	await expect(
		tomorrow.getByRole('heading', { name: 'Mira’s birthday', exact: true })
	).toBeVisible();
	await expect(tomorrow.locator('.hat')).toHaveCount(0);

	// Above the chores.
	const chore = page.getByRole('region', { name: 'Your next chore' });
	expect((await tomorrow.boundingBox())!.y).toBeLessThan((await chore.boundingBox())!.y);
});
