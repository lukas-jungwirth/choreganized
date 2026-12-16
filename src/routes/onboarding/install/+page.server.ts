import { requireMember } from '$lib/server/guards';
import type { PageServerLoad } from './$types';

/** The last step for whoever creates a household and whoever joins one (→ SPEC §1.5a). */
export const load: PageServerLoad = (event) => {
	requireMember(event);
};
