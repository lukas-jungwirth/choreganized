/**
 * Home writes when it loads: the raccoon you meet goes into your album. The
 * copy kept for offline is the same load with nobody looking (→ DECISIONS #368).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { albumSummary } from '$lib/server/services/raccoons';
import { getHousehold, listMembers } from '$lib/server/services/household';
import { todayIn } from '$lib/utils/dates';
import { COPY_HEADER } from '$lib/utils/offline';
import { load } from '../../src/routes/(app)/home/+page.server';
import { makeHousehold } from '../helpers/db';

function openHome(home: ReturnType<typeof makeHousehold>, headers: Record<string, string>) {
	const household = getHousehold(home.householdId)!;
	const event = {
		locals: { user: { id: home.owner.userId }, member: home.owner, locale: 'en' },
		route: { id: '/(app)/home' },
		url: new URL('https://home.test/home'),
		request: new Request('https://home.test/home', { headers }),
		parent: async () => ({
			household,
			today: todayIn(household.timezone),
			members: listMembers(home.householdId),
			overdue: [],
			adminMode: false
		})
	};
	return load(event as unknown as Parameters<typeof load>[0]);
}

describe('Home, saved for offline', () => {
	it('puts no raccoon in the album, where opening it does', async () => {
		const home = makeHousehold();
		const found = () => JSON.stringify(albumSummary(home.householdId, home.owner.id));
		const before = found();

		await openHome(home, { [COPY_HEADER]: '1' });
		assert.equal(found(), before);

		await openHome(home, {});
		assert.notEqual(found(), before);
	});
});
