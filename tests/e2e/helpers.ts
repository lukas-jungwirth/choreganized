/** What more than one browser spec does before it gets to its own subject. */
import Database from 'better-sqlite3';
import { ACCOUNTS, DATABASE_PATH } from './accounts';
import { expect, request, type Browser, type BrowserContext, type Page } from './test';

/**
 * Somebody who has just signed up and has no household, in a browser context of
 * their own (close it when done). `freshAccount` in `../visual/screens` does it
 * in the page a test already has.
 */
export async function newPerson(
	browser: Browser,
	baseURL: string | undefined,
	person: { name?: string; email?: string } = {}
): Promise<{ context: BrowserContext; page: Page; email: string }> {
	const {
		name = 'Fresh Person',
		email = `fresh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.test`
	} = person;
	const api = await request.newContext({ baseURL });
	const signUp = await api.post('/api/auth/sign-up/email', {
		data: { name, email, password: 'e2e-password-fresh' }
	});
	expect(signUp.ok(), await signUp.text()).toBe(true);
	const context = await browser.newContext({ storageState: await api.storageState() });
	await api.dispose();
	return { context, page: await context.newPage(), email };
}

/** The timers still running for the e2e account, straight from the database. */
export function runningTimers(): { id: string }[] {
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
