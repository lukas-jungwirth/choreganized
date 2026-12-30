import { redirect } from '@sveltejs/kit';
import { formatInviteCode } from '$lib/utils/invite-code';
import { requireMember } from '$lib/server/guards';
import { getHousehold, listMembers } from '$lib/server/services/household';
import type { PageServerLoad } from './$types';

/**
 * Step 3 of creating a household — so like the tabs before it, this one
 * *requires* a membership. Settings → Members links here too [6b], and says
 * so with `?from=members`: same screen, but you already live here, so it closes
 * with "Done" back to the members list rather than going on to the install step (→ DECISIONS #28, #366).
 */
export const load: PageServerLoad = (event) => {
	const { householdId, member } = requireMember(event);
	const fromMembers = event.url.searchParams.get('from') === 'members';

	const household = getHousehold(householdId);
	if (!household) redirect(303, '/onboarding');

	return {
		fromMembers,
		householdName: household.name,
		inviteCode: household.inviteCode,
		formattedCode: household.inviteCode ? formatInviteCode(household.inviteCode) : null,
		inviteUrl: household.inviteCode
			? new URL(`/j/${household.inviteCode}`, event.url.origin).toString()
			: null,
		currentMemberId: member.id,
		members: listMembers(householdId).map(({ id, displayName, color, role }) => ({
			id,
			displayName,
			color,
			role
		}))
	};
};
