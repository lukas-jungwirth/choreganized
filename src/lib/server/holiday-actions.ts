/** The shop-closure banner's answer (→ SPEC §3.6), posted from Home and from Lists. */
import type { RequestEvent } from '@sveltejs/kit';
import { requireMember } from './guards';
import { answerHolidayNotice, readHolidayAnswer } from './services/holidays';

/**
 * "Remind me tomorrow" / "Got it". The state is a row rather than a screen's
 * flag, so answering on either screen puts the banner away on both.
 */
export async function holidayNoticeAction(event: RequestEvent) {
	const { householdId, member } = requireMember(event);
	const answered = readHolidayAnswer(await event.request.formData());

	// A stale tab answering a notice that is no longer up writes nothing — and
	// needs no error either, since the banner it was answering is already gone.
	// Reported honestly all the same rather than as a blanket success.
	return {
		holidayAnswered: answered
			? answerHolidayNotice(householdId, member.id, answered.closureDate, answered.answer)
			: false
	};
}
