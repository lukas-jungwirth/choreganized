/**
 * Route guards. Every `(app)` load and form action starts with `requireMember`;
 * every service function then takes the returned `householdId` as its first
 * argument. That pair is the whole multi-tenancy boundary
 * (→ docs/ARCHITECTURE.md "Server patterns").
 */
import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { adminMode } from './admin';
import type { Household, Member } from './db/schema';
import { getHousehold, isTabOff } from './services/household';
import { hasTestTools } from './stage';
import { tabOfRoute, type TabKey } from '$lib/utils/tabs';

export type SessionUser = NonNullable<App.Locals['user']>;

export type MemberContext = {
	user: SessionUser;
	member: Member;
	/** Always pass this as the first argument to service functions. */
	householdId: string;
};

/** Signed-in user, or redirect to the login screen. */
export function requireUser(event: RequestEvent): SessionUser {
	const { user } = event.locals;
	if (!user) redirect(303, '/login');
	return user;
}

/**
 * Signed-in user *with* a household membership, or redirect to onboarding.
 *
 * Also the one place a switched-off tab is closed (→ SPEC §14): every load and
 * action under it starts here, so an old notification, a bookmark or a page
 * left open on another phone all land on Home, and no route has to remember.
 */
export function requireMember(event: RequestEvent): MemberContext {
	const user = requireUser(event);
	const { member } = event.locals;
	if (!member) redirect(303, '/onboarding');
	const tab = tabOfRoute(event.route?.id);
	if (tab) requireTab(member.householdId, tab);
	return { user, member, householdId: member.householdId };
}

/**
 * The member's household itself, for its clock and its currency. Its members go
 * with it (the FK cascades), so a missing one was deleted mid-request, and a
 * redirect to onboarding would bounce a member straight back: say so instead.
 */
export function requireHousehold(event: RequestEvent, householdId: string): Household {
	const household = getHousehold(householdId);
	if (!household) error(500, catalog(event.locals.locale).errors.householdMissing);
	return household;
}

/**
 * For the few actions that reach into another tab's feature: a recipe's "Add to
 * list" posts to Cooking and writes to Lists.
 */
export function requireTab(householdId: string, tab: TabKey): void {
	if (isTabOff(householdId, tab)) redirect(303, '/home');
}

/**
 * The same two checks for the JSON endpoints (→ DECISIONS #20), which answer
 * with a status instead of a redirect: `fetch` follows a 303 to /login and hands
 * the caller a page of HTML with a 200 on it — a failure that arrives looking
 * exactly like a success.
 */
export function requireUserApi(event: RequestEvent): SessionUser {
	const { user } = event.locals;
	if (!user) error(401, catalog(event.locals.locale).errors.notSignedIn);
	return user;
}

export function requireMemberApi(event: RequestEvent): MemberContext {
	const user = requireUserApi(event);
	const { member } = event.locals;
	if (!member) error(403, catalog(event.locals.locale).errors.notInHousehold);
	return { user, member, householdId: member.householdId };
}

/**
 * The admin screens (→ plan 34, `server/admin.ts`): a member, an admin, and in
 * admin mode. Anything less is a 404 rather than a 403 — to everyone but an
 * admin, `/admin` doesn't exist.
 */
export function requireAdmin(event: RequestEvent): MemberContext {
	const context = requireMember(event);
	if (!adminMode(event)) error(404, catalog(event.locals.locale).errors.notFound);
	return context;
}

/**
 * The test tools (→ `services/test-tools.ts`): an admin in admin mode, on a
 * server whose data is there to be thrown away. On the household's deploy this
 * is a 404 for everyone, admins included.
 */
export function requireTestTools(event: RequestEvent): MemberContext {
	const context = requireAdmin(event);
	if (!hasTestTools()) error(404, catalog(event.locals.locale).errors.notFound);
	return context;
}
