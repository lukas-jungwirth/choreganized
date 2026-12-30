/**
 * The roster (→ SPEC §7): the owner wears the crown, the invite lives here.
 */
import { expect, test } from '@playwright/test';
import { SEED, storageStateFor } from './accounts';

test('members lists the household in join order and crowns the owner', async ({ page }) => {
	await page.goto('/settings/members');
	const rows = page.getByRole('list').getByRole('listitem');
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(0)).toContainText('Lukas');
	await expect(rows.nth(0)).toContainText('Owner');
	await expect(rows.nth(1)).toContainText(SEED.housemate);
	await expect(rows.nth(1)).toContainText('Member');
});

test('removing a housemate says which recurring expenses stop, and Cancel keeps them', async ({
	page
}) => {
	await page.goto('/settings/members');
	await page.getByRole('list').getByRole('listitem').nth(1).getByRole('button').click();
	await page.getByRole('button', { name: /Remove from household/ }).click();

	// The seed's Strom repeats monthly and is split with the housemate.
	const confirm = page.getByRole('dialog', { name: 'Remove member' });
	await expect(confirm).toContainText(/Strom · Wien Energie.* will stop repeating\./);
	await expect(confirm).toContainText('Old invites stop working.');
	await confirm.getByRole('button', { name: 'Cancel' }).click();

	await page.goto('/expenses/recurring');
	await expect(page.getByTestId('series-row').filter({ hasText: 'Strom' })).toHaveCount(1);
});

test.describe('with a guest who has a link', () => {
	test.use({ storageState: storageStateFor('guests') });

	test('removing a housemate says that the link stops, and what to do', async ({ page }) => {
		await page.goto('/settings/members');
		await page.getByRole('list').getByRole('listitem').nth(1).getByRole('button').click();
		await page.getByRole('button', { name: /Remove from household/ }).click();

		const confirm = page.getByRole('dialog', { name: 'Remove member' });
		await expect(confirm).toContainText(
			'The link you sent Jonas stops working too. Share it again afterwards.'
		);
		await confirm.getByRole('button', { name: 'Cancel' }).click();
	});
});
