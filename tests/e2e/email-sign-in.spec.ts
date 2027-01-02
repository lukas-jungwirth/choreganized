/**
 * Sign in with an emailed code (→ SPEC §1.1, plan 31). The server under test
 * writes its mail to an outbox file instead of sending it (→ scripts/e2e-server.ts,
 * `lib/server/mail.ts`), which is where the code is read from — the same text a
 * person would read in their inbox.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from './test';
import { DATABASE_PATH } from './accounts';

test.use({ storageState: { cookies: [], origins: [] } });

const OUTBOX = join(dirname(DATABASE_PATH), 'outbox.jsonl');

/** The code in the newest mail to `email`, waiting for it to be written. */
async function codeFor(email: string): Promise<string> {
	let code: string | undefined;
	await expect
		.poll(() => {
			const lines = readOutbox().filter((mail) => mail.to === email);
			code = lines.at(-1)?.text.match(/\b\d{6}\b/)?.[0];
			return code;
		})
		.toBeTruthy();
	return code!;
}

function readOutbox(): { to: string; subject: string; text: string }[] {
	try {
		return readFileSync(OUTBOX, 'utf8')
			.trim()
			.split('\n')
			.filter(Boolean)
			.map((line) => JSON.parse(line));
	} catch {
		return [];
	}
}

test('a new address signs up with the code from its email and lands on onboarding', async ({
	page
}) => {
	const email = `code-${Date.now()}@e2e.test`;
	await page.goto('/login');

	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();
	await expect(page.getByText(`We sent a 6-digit code to ${email}`)).toBeVisible();

	// A wrong code first: refused, and the screen says so.
	const code = await codeFor(email);
	const wrong = code === '000000' ? '111111' : '000000';
	await page.getByLabel('Code').fill(wrong);
	await expect(page.getByRole('alert')).toHaveText(/That code isn’t right/);

	// The sixth digit signs in — no button press, as with iOS's code autofill.
	await page.getByLabel('Code').fill(code);
	await expect(page).toHaveURL(/\/onboarding$/);
	// No Google profile, so no name to greet by yet.
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome');
});

test('a bad address never leaves the page', async ({ page }) => {
	await page.goto('/login');
	await page.getByLabel('Email').fill('not-an-address');
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();
	await expect(page.getByRole('alert')).toHaveText('Enter a valid email address.');
});

test('a mail that could not be sent says so, and stays on the email step', async ({ page }) => {
	// The E2E outbox refuses this domain the way a wrong SMTP password does
	// (→ lib/server/mail.ts). Before the fix the page said "We sent a code".
	await page.goto('/login');
	await page.getByLabel('Email').fill('someone@mail-fails.test');
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();

	await expect(page.getByRole('alert')).toHaveText(
		/The email couldn’t be sent, so no code is on its way/
	);
	await expect(page.getByText('We sent a 6-digit code')).toHaveCount(0);
	await expect(page.getByLabel('Email')).toHaveValue('someone@mail-fails.test');
});

test('the code shows one digit per box, and a pasted code fills them all', async ({ page }) => {
	const email = `boxes-${Date.now()}@e2e.test`;
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();

	// One real input (autofill, paste and screen readers see one field)…
	const input = page.getByLabel('Code');
	await expect(input).toHaveAttribute('autocomplete', 'one-time-code');
	await expect(input).toHaveAttribute('inputmode', 'numeric');

	// …drawn as six boxes. Three digits fill three; letters never land.
	await input.pressSequentially('4a8 2');
	const boxes = page.locator('.box');
	await expect(boxes).toHaveCount(6);
	await expect(boxes).toHaveText(['4', '8', '2', '', '', '']);

	// "Send again" counts down first (a minute on a deploy, 3 s here), then says
	// a new code is coming and the old one is dead.
	await expect(page.getByRole('button', { name: /^Send again in 0:0\d$/ })).toBeDisabled();
	await page.getByRole('button', { name: 'Send again', exact: true }).click();
	await expect(page.getByTestId('said')).toHaveText(/We sent a new code/);

	// A pasted code with a space in it ("123 456" from the mail) still signs in.
	const code = await codeFor(email);
	await input.fill(`${code.slice(0, 3)} ${code.slice(3)}`);
	await expect(page).toHaveURL(/\/onboarding$/);
});

test('the same address cannot be sent a second code straight away', async ({ page }) => {
	const email = `cooldown-${Date.now()}@e2e.test`;
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();
	await expect(page.getByLabel('Code')).toBeVisible();

	// Back to the email step and ask again at once: the server refuses.
	await page.getByRole('button', { name: 'Use a different email' }).click();
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		/^Wait \d seconds? before asking for another code\.$/
	);
});

/** The e2e server lets everybody in, so the refusal itself is played back here; that
 * the server gives it is tests/integration/allowed-emails.test.ts's to show. */
test('an address the deploy does not let in is told so, by code and by Google', async ({
	page
}) => {
	await page.route('**/api/auth/email-otp/send-verification-otp', (route) =>
		route.fulfill({
			status: 403,
			json: { code: 'EMAIL_NOT_ALLOWED', message: 'EMAIL_NOT_ALLOWED' }
		})
	);
	await page.goto('/login');
	await page.getByLabel('Email').fill('stranger@e2e.test');
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();
	await expect(page.getByRole('alert')).toHaveText(/Only certain email addresses can sign in/);
	await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');

	// Where Better Auth sends somebody back to after Google.
	await page.goto('/login?error=EMAIL_NOT_ALLOWED');
	await expect(page.getByRole('alert')).toHaveText(/Only certain email addresses can sign in/);
	await page.goto('/login?error=access_denied');
	await expect(page.getByRole('alert')).toHaveText(/Sign-in didn’t complete/);
});

test('after a refused Google account, a new try starts clean', async ({ page }) => {
	await page.goto('/login?error=EMAIL_NOT_ALLOWED');
	await expect(page.getByRole('alert')).toBeVisible();

	// Google is asked to offer the accounts, or it would bring the refused one again.
	let asked: unknown;
	await page.route('**/api/auth/sign-in/social', (route) => {
		asked = route.request().postDataJSON().additionalParams;
		return route.fulfill({ status: 500, json: {} });
	});
	await page.getByRole('button', { name: 'Continue with Google' }).click();
	await expect(page.getByRole('alert')).toHaveText(/Sign-in didn’t complete/);
	expect(asked).toEqual({ prompt: 'select_account' });

	// An allowed address gets its code, and the refusal is gone.
	await page.getByLabel('Email').fill(`second-try-${Date.now()}@e2e.test`);
	await page.getByRole('button', { name: 'Get a sign-in code' }).click();
	await expect(page.getByLabel('Code')).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);
});
