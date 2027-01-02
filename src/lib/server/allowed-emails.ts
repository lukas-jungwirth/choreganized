/**
 * Who may sign in at all (→ SPEC §1.1, DECISIONS #399).
 *
 * `ALLOWED_EMAILS` is for the test environment, whose address anybody can find:
 * with it set, only the addresses on it get a code, an account or a session.
 * Unset or blank means everybody, which is the household's deploy. Something in
 * it that is no address (a lone comma) lets nobody in rather than everybody.
 *
 * An account counts only with a *verified* address, as for `ADMIN_EMAILS`: Google
 * can hand over one nobody has proved is theirs. The mailed code is the proof itself.
 *
 * Asked in four places, because there is more than one way in, and one way out:
 *
 * - `auth.ts`, before a code is mailed: a stranger costs no mail;
 * - `auth.ts`, before a user or a session is stored: every method there is, Google
 *   included, and whatever comes next;
 * - `hooks.server.ts`, on every request: taking somebody off the list ends the
 *   session they already had;
 * - `push.ts`, before a notification goes out: their phone is still registered.
 *
 * Read per call rather than at import (→ `version.ts`: the env is empty while
 * the app builds).
 */
import { env } from '$env/dynamic/private';
import { e2eMode } from './e2e-mode';
import { emailList } from './email-list';

/** What the login page is told, as an error's code or as `?error=`. */
export const EMAIL_NOT_ALLOWED = 'EMAIL_NOT_ALLOWED';

export type Account = { email: string; emailVerified?: boolean | null };

/** Whether the address is on the list, with the variable passed in so it can be tested. */
export function isListed(email: string, value: string | undefined): boolean {
	if (!value?.trim()) return true;
	return emailList(value).has(email.trim().toLowerCase());
}

/**
 * Whether an account may be here. `trustUnverified` is E2E mode only, whose accounts
 * are all password sign-ups (→ `admin.ts`, the same exception).
 */
export function isAllowedBy(
	{ email, emailVerified }: Account,
	value: string | undefined,
	trustUnverified: boolean
): boolean {
	if (!value?.trim()) return true;
	return (!!emailVerified || trustUnverified) && isListed(email, value);
}

/** May a code be mailed to this address? */
export function emailAllowed(email: string): boolean {
	return isListed(email, env.ALLOWED_EMAILS);
}

/** May this account be made, sign in, stay signed in, be notified? */
export function accountAllowed(account: Account): boolean {
	return isAllowedBy(account, env.ALLOWED_EMAILS, e2eMode());
}
