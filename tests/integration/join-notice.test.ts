/**
 * Everybody already in a household hears that somebody joined (→ SPEC §1.5, DECISIONS
 * #379): the one sign that a code got into the wrong hands.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it, vi } from 'vitest';
import { catalog } from '$lib/i18n';
import { MEMBER_COLORS } from '$lib/member-colors';
import type { MemberSendOptions, PayloadFor } from '$lib/server/push';
import { joinHousehold } from '$lib/server/services/household';
import { insertUser, makeHousehold } from '../helpers/db';

const { sent } = vi.hoisted(() => ({
	sent: [] as { householdId: string; payload: PayloadFor; options?: MemberSendOptions }[]
}));

vi.mock('$lib/server/push', async (original) => ({
	...(await original<typeof import('$lib/server/push')>()),
	sendToMembers: async (householdId: string, payload: PayloadFor, options?: MemberSendOptions) => {
		sent.push({ householdId, payload, options });
		return 1;
	}
}));

describe('somebody joins', () => {
	beforeEach(() => void (sent.length = 0));

	it('tells the household who, but not the one who joined', () => {
		const { householdId, inviteCode } = makeHousehold({ name: 'Sonnengasse 12' });
		const eve = joinHousehold(insertUser('Eve'), inviteCode, {
			displayName: 'Eve',
			color: MEMBER_COLORS[1].value
		});

		assert.equal(sent.length, 1);
		const [notice] = sent;
		assert.equal(notice.householdId, householdId);
		assert.equal(notice.options?.except, eve.id);
		assert.equal(notice.payload(catalog('en')).title, '👋 Eve joined Sonnengasse 12');
		assert.equal(notice.payload(catalog('de')).title, '👋 Eve ist jetzt bei Sonnengasse 12 dabei');
		assert.equal(notice.payload(catalog('en')).url, '/settings/members');
	});

	it('says nothing when the join is refused', () => {
		const { inviteCode, owner } = makeHousehold();
		const taken = { displayName: 'Eve', color: owner.color };
		assert.throws(() => joinHousehold(insertUser(), inviteCode, taken));
		assert.throws(() => joinHousehold(insertUser(), 'ZZZZZZ', taken));
		assert.equal(sent.length, 0);
	});
});
