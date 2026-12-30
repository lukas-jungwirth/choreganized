import { requireMember } from '$lib/server/guards';
import { holidayNoticeAction } from '$lib/server/holiday-actions';
import { homeBalance } from '$lib/server/services/expenses';
import { getHomeSummary, wakeRaccoon } from '$lib/server/services/home';
import { albumSummary, recordSighting } from '$lib/server/services/raccoons';
import { clockOf, taskActions } from '$lib/server/task-actions';
import { COPY_HEADER } from '$lib/utils/offline';
import { isHomeRaccoon } from '$lib/utils/raccoon';
import { isAlbumName } from '$lib/utils/raccoon-album';
import type { Actions, PageServerLoad } from './$types';

/**
 * Home is a read-only dashboard: one service call (→ SPEC §2). The timezone,
 * today, the roster and the overdue rows all come from the layout, which has
 * already read them for the shell — so the page adds queries rather than
 * repeating them, and every card is answering the same clock.
 *
 * The one exception is the next-chore card [8b], which can be acted on without
 * leaving the screen, through the very actions the Tasks page has.
 */
export const load: PageServerLoad = async (event) => {
	const { member, householdId } = requireMember(event);
	const { household, today, members, overdue, adminMode } = await event.parent();

	const summary = getHomeSummary(householdId, {
		member,
		timezone: household.timezone,
		today,
		members,
		overdue
	});

	// The raccoon picker (→ plan 34): `?raccoon=` swaps the pose, but only in
	// admin mode and only for one of Home's own raccoons, never a section's.
	// Anyone else can type the parameter; the server just doesn't listen.
	const asked = event.url.searchParams.get('raccoon');
	const picked = asked && adminMode && isHomeRaccoon(asked) ? asked : null;

	// Meeting a raccoon here puts it in your album (→ plan 35). A write in a
	// load, on purpose: the server decides the pose, and a second request from
	// the browser to report it is one Home could lose (→ DECISIONS #231). A
	// picked raccoon was never met, so the picker unlocks nothing. A pose the
	// album doesn't number yet (the convention test's business) just isn't
	// recorded: Home still renders.
	//
	// Nor does the copy of Home kept for offline: nobody is looking at that one
	// (→ DECISIONS #368).
	const met = summary.raccoon;
	const copying = event.request.headers.has(COPY_HEADER);
	if (!picked && !copying && isAlbumName(met)) {
		recordSighting(householdId, member.id, met, today, summary.slot);
	}

	return {
		...summary,
		raccoon: picked ?? summary.raccoon,
		/** The pose the date and hour chose — the picker's "back to today's raccoon". */
		todaysRaccoon: summary.raccoon,
		/** Home's album card, read after the sighting so a raccoon met just now is on it. */
		album: albumSummary(householdId, member.id),
		/** The expenses line under the stat tiles; null when square (→ SPEC §11.13). */
		balance: homeBalance(householdId, member.id)
	};
};

export const actions: Actions = {
	// The next-chore card's, shared with Tasks (→ `lib/server/task-actions`).
	...taskActions,

	holidayNotice: holidayNoticeAction,

	/**
	 * The sleeping raccoon poked awake (→ `RaccoonPoke`, DECISIONS #261): the
	 * woken raccoon goes in the album, once a night, if the raccoon on Home
	 * really is asleep. The pose itself is the browser's few seconds of fun.
	 */
	woke: async (event) => {
		const { householdId, member } = requireMember(event);
		const { today, timezone } = clockOf(event, householdId);
		return { woke: wakeRaccoon(householdId, member, timezone, today) };
	}
};
