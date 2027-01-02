/**
 * Who may sign in at all (→ SPEC §1.1, DECISIONS #399).
 *
 * `ALLOWED_EMAILS` is for the test environment, whose address anybody can find:
 * with it set, only the addresses on it get a code, an account or a session.
 * Unset or blank means everybody, which is the household's deploy. Something in
 * it that is no address (a lone comma) lets nobody in rather than everybody.
 *
 * Asked in three places, because there is more than one way in:
 *
 * - `auth.ts`, before a code is mailed: a stranger costs no mail;
 * - `auth.ts`, before a user or a session is stored: every method there is, Google
 *   included, and whatever comes next;
 * - `hooks.server.ts`, on every request: taking somebody off the list ends the
 *   session they already had.
 *
 * Read per call rather than at import (→ `version.ts`: the env is empty while
 * the app builds).
 */
import { env } from '$env/dynamic/private';
import { emailList } from './email-list';

/** What the login page is told, as an error's code or as `?error=`. */
export const EMAIL_NOT_ALLOWED = 'EMAIL_NOT_ALLOWED';

/** The rule itself, with the variable passed in so it can be tested without an env. */
export function isAllowedBy(email: string, value: string | undefined): boolean {
	if (!value?.trim()) return true;
	return emailList(value).has(email.trim().toLowerCase());
}

export function emailAllowed(email: string): boolean {
	return isAllowedBy(email, env.ALLOWED_EMAILS);
}
