/**
 * The membership gate. Everything below `(app)` runs inside a household, so the
 * guard, the roster and the tab-bar badge are loaded once here rather than in
 * every page (→ docs/ARCHITECTURE.md "Server patterns").
 *
 * `today` and the overdue rows are returned as well as used: Home needs exactly
 * these, and taking them from here is what keeps the tab badge and the overdue
 * banner agreeing across household-local midnight.
 */
import { error } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { adminMode } from '$lib/server/admin';
import { requireMember } from '$lib/server/guards';
import { listActiveTimers } from '$lib/server/services/cook-timers';
import { holidayNoticeFor } from '$lib/server/services/holidays';
import { getHousehold, listMembers } from '$lib/server/services/household';
import { listOverdueForMember } from '$lib/server/services/tasks';
import { settleReturns } from '$lib/server/services/away';
import { todayIn } from '$lib/utils/dates';
import { visibleTabs } from '$lib/utils/tabs';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = (event) => {
	const { user, member, householdId } = requireMember(event);

	// The FK cascades, so a membership without its household can't survive a
	// delete. Sending them to /onboarding would be a redirect loop — that route
	// bounces members straight back here — so say so plainly instead.
	const household = getHousehold(householdId);
	if (!household) error(500, catalog(event.locals.locale).errors.householdMissing);

	const today = todayIn(household.timezone);

	// A holiday that has run out is settled before anything below can call its
	// tasks overdue (→ DECISIONS #293). The guard's `member` was read before
	// that, so a return date already behind us is reported as the null it now is.
	settleReturns(householdId, today);
	const tabs = visibleTabs(member.tabOrder, household.tabsOff);
	const awayUntil = member.awayUntil !== null && member.awayUntil < today ? null : member.awayUntil;

	return {
		household: { name: household.name, timezone: household.timezone },
		/**
		 * The tabs after Home: this member's order of what the household uses
		 * (→ SPEC §14). Also what every screen asks before it points at, or shows
		 * something of, another tab.
		 */
		tabs,
		/** In join order — the order avatars stack in. */
		members: listMembers(householdId),
		currentMember: {
			id: member.id,
			displayName: member.displayName,
			color: member.color,
			role: member.role,
			awayUntil,
			/** Your own only — the profile sheet's, never a housemate's. */
			birthday: member.birthday
		},
		today,
		/** Drives the Tasks tab badge [4e]; Home reads the same rows for its banner. */
		overdue: tabs.includes('tasks') ? listOverdueForMember(householdId, member, today) : [],
		/**
		 * The holiday shopping notice, on Home and on Shopping (→ SPEC §3.6). Read
		 * here for the same reason the timers are: two screens show it, and neither
		 * of them owns it. Cheap on the ~330 days a year with no closure in view —
		 * pure calendar arithmetic, and no query at all.
		 */
		holidayNotice: tabs.includes('shopping')
			? holidayNoticeFor(householdId, member.id, household.timezone, today)
			: null,
		/**
		 * The dock above the tab bar and cook mode's ring are both a rendering of
		 * these [7h]. Read here rather than only in cook mode, because a timer
		 * outlives the screen that started it and this is the one load that runs
		 * on every page (→ DECISIONS #103).
		 *
		 * This load reads no `event.url`, so it re-runs on a document load, on any
		 * form action and on `refetchOnFocus`'s `invalidateAll` — but *not* on
		 * plain client-side navigation. That is exactly why the dock is driven by
		 * the store rather than straight off this data.
		 */
		timers: listActiveTimers(householdId, user.id),
		/**
		 * When that list was read. The store needs it to tell "cancelled on the
		 * other phone" from "this payload is simply older than the row I just
		 * started" — two loads can be in flight at once (→ `cookTimers.sync`).
		 */
		timersFetchedAt: Date.now(),
		/**
		 * Admin mode (→ plan 34): one boolean, never the list it was checked
		 * against. It only decides what to *show*; every admin load and action
		 * asks the server again.
		 */
		adminMode: adminMode(event)
	};
};
