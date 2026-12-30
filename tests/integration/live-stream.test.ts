/**
 * Who the live stream goes on talking to (→ `api/live`, DECISIONS #381). It is
 * let in once and then stays open for up to half an hour, in which its member
 * can be shown the door, move to another household or sign out.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { listenerCount } from '$lib/server/live';
import { joinHousehold, leaveHousehold, removeMember } from '$lib/server/services/household';
import { addItem } from '$lib/server/services/shopping';
import { MEMBER_COLORS } from '$lib/member-colors';
import type { Member } from '$lib/server/db/schema';
import { GET } from '../../src/routes/api/live/+server';
import { db, makeHousehold, tables } from '../helpers/db';
import { insertSession, requestAs } from '../helpers/request';

const HEARTBEAT = 25_000;

async function open(member: Member) {
	const sessionId = insertSession(member.userId);
	const response = await GET(
		requestAs(
			{ userId: member.userId, memberId: member.id },
			{ routeId: '/api/live', query: '?topics=shopping', sessionId }
		) as Parameters<typeof GET>[0]
	);
	const reader = response.body!.getReader();
	let heard = '';
	let ended = false;
	void (async () => {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			heard += new TextDecoder().decode(value);
		}
		ended = true;
	})();
	return {
		sessionId,
		/** What has arrived by now. */
		heard: async () => {
			await vi.advanceTimersByTimeAsync(0);
			return heard;
		},
		ended: () => ended
	};
}

describe('an open live stream', () => {
	beforeEach(() => void vi.useFakeTimers({ now: Date.now() }));
	afterEach(() => void vi.useRealTimers());

	it('tells a member what a housemate added, and stays open', async () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Mate'] });
		const stream = await open(members[1]);
		addItem(householdId, owner.id, { name: 'Milk' });
		assert.match(await stream.heard(), /"name":"Milk"/);

		await vi.advanceTimersByTimeAsync(HEARTBEAT * 3);
		assert.match(await stream.heard(), /: ping/);
		assert.equal(stream.ended(), false);
	});

	it('ends with the membership, also for someone who has moved in elsewhere', async () => {
		const old = makeHousehold({ housemates: ['Removed', 'Left'] });
		const next = makeHousehold();
		const removed = await open(old.members[1]);
		const left = await open(old.members[2]);

		removeMember(old.householdId, old.owner.id, old.members[1].id);
		joinHousehold(old.members[1].userId, next.inviteCode, {
			displayName: 'New here',
			color: MEMBER_COLORS[2].value
		});
		leaveHousehold(old.householdId, old.members[2].id);
		addItem(old.householdId, old.owner.id, { name: 'Pregnancy test' });

		for (const stream of [removed, left]) {
			assert.doesNotMatch(await stream.heard(), /Pregnancy/);
			assert.equal(stream.ended(), true);
		}
		assert.equal(listenerCount(old.householdId), 0);
	});

	it('ends within a heartbeat when nothing happens in the household', async () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Ex'] });
		const stream = await open(members[1]);
		removeMember(householdId, owner.id, members[1].id);

		await vi.advanceTimersByTimeAsync(HEARTBEAT);
		assert.equal(stream.ended(), true);
	});

	it('ends with the session that opened it, and only that one', async () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Mate'] });
		const phone = await open(members[1]);
		const tablet = await open(members[1]);
		// What signing out does to the row.
		db.delete(tables.session).where(eq(tables.session.id, phone.sessionId)).run();
		addItem(householdId, owner.id, { name: 'Milk' });

		assert.doesNotMatch(await phone.heard(), /Milk/);
		assert.equal(phone.ended(), true);
		assert.match(await tablet.heard(), /Milk/);
		assert.equal(tablet.ended(), false);
	});
});
