/**
 * Household lifecycle, through the service the onboarding and Settings actions
 * call (→ services/household.ts, DECISIONS #7, #10, #11, #12).
 *
 * The rules pinned here are the ones a walkthrough can't show in one sitting:
 * one household per user, the owner as the only one who may manage members,
 * and what leaving does to a house of one versus a house of two.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { MAX_MEMBERS, MEMBER_COLORS } from '$lib/member-colors';
import { listActiveTimers, startTimer } from '$lib/server/services/cook-timers';
import {
	addGuest,
	guestPage,
	guestShareToken,
	guestsWithLink
} from '$lib/server/services/expense-guests';
import {
	createHousehold,
	getHousehold,
	getInvitePreview,
	HouseholdError,
	joinHousehold,
	leaveHousehold,
	listMembers,
	regenerateInviteCode,
	removeMember,
	renameHousehold,
	revokeInviteCode,
	setNotificationPrefs,
	transferOwnership,
	updateProfile
} from '$lib/server/services/household';
import { notificationPrefs } from '$lib/utils/notifications';
import { insertUser, makeHousehold, memberRow, readInviteCode } from '../helpers/db';

function codeOf(error: unknown): string {
	assert.ok(error instanceof HouseholdError, `expected a HouseholdError, got ${String(error)}`);
	return error.code;
}

describe('createHousehold', () => {
	it('makes the creator the owner and writes the first stores in walking order', () => {
		const { owner, householdId } = makeHousehold({ storeNames: ['Billa', 'dm'] });

		assert.equal(owner.role, 'owner');
		assert.equal(getHousehold(householdId)?.name, 'Test household');
		assert.deepEqual(
			listMembers(householdId).map((m) => m.displayName),
			['Owner']
		);
	});

	it('refuses a second household for the same user (v1: one per user)', () => {
		const { owner } = makeHousehold();

		assert.throws(
			() =>
				createHousehold(owner.userId, {
					householdName: 'Second home',
					displayName: 'Me',
					color: MEMBER_COLORS[0].value,
					timezone: 'Europe/Vienna',
					storeNames: []
				}),
			(error) => codeOf(error) === 'already-member'
		);
	});
});

describe('joinHousehold', () => {
	it('adds a housemate as a plain member, in join order', () => {
		const { householdId, members } = makeHousehold({ housemates: ['Elisabeth'] });

		assert.equal(members[1].role, 'member');
		assert.deepEqual(
			listMembers(householdId).map((m) => m.displayName),
			['Owner', 'Elisabeth']
		);
	});

	it('normalises the code the way the join screen does', () => {
		const { inviteCode } = makeHousehold();
		const sloppy = ` ${inviteCode.toLowerCase().slice(0, 3)}-${inviteCode.slice(3)} `;

		const member = joinHousehold(insertUser('Late'), sloppy, {
			displayName: 'Late',
			color: MEMBER_COLORS[1].value
		});
		assert.equal(member.role, 'member');
	});

	it('refuses an unknown code, a taken colour, and a user who already has a home', () => {
		const { inviteCode, owner } = makeHousehold();
		const profile = { displayName: 'X', color: MEMBER_COLORS[1].value };

		assert.throws(
			() => joinHousehold(insertUser(), 'ZZZZZZ', profile),
			(error) => codeOf(error) === 'invalid-code'
		);
		assert.throws(
			() => joinHousehold(insertUser(), inviteCode, { ...profile, color: owner.color }),
			(error) => codeOf(error) === 'color-taken'
		);
		assert.throws(
			() => joinHousehold(owner.userId, inviteCode, profile),
			(error) => codeOf(error) === 'already-member'
		);
	});

	it('holds eight people, one per colour, and turns the ninth away as full', () => {
		const housemates = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
		const { inviteCode, members } = makeHousehold({ housemates });

		assert.equal(MAX_MEMBERS, 8);
		assert.equal(members.length, MAX_MEMBERS);
		assert.equal(new Set(members.map((member) => member.color)).size, MAX_MEMBERS);
		assert.throws(
			() =>
				joinHousehold(insertUser(), inviteCode, {
					displayName: 'Ninth',
					color: MEMBER_COLORS[0].value
				}),
			(error) => codeOf(error) === 'household-full'
		);
	});

	it('the invite preview marks taken colours with an initial, never a name', () => {
		// → DECISIONS #301: the preview goes to anyone holding the code.
		const { inviteCode, owner, members } = makeHousehold({ housemates: ['élise'] });
		const preview = getInvitePreview(inviteCode)!;
		assert.deepEqual(preview.taken, [
			{ color: owner.color, initial: 'O' },
			{ color: members[1].color, initial: 'É' }
		]);
		assert.ok(!JSON.stringify(preview.taken).includes('lise'));
	});

	it('a revoked code stops working; a regenerated one is the only one that works', () => {
		const { householdId, owner, inviteCode } = makeHousehold();

		revokeInviteCode(householdId, owner.id);
		assert.equal(getInvitePreview(inviteCode), null);

		const fresh = regenerateInviteCode(householdId, owner.id);
		assert.notEqual(fresh, inviteCode);
		assert.equal(getInvitePreview(fresh)?.householdName, 'Test household');
		assert.equal(getInvitePreview(inviteCode), null);
	});
});

describe('the owner-only writes', () => {
	it('a plain member cannot rename, revoke, transfer or remove', () => {
		const { householdId, members } = makeHousehold({ housemates: ['Elisabeth'] });
		const housemate = members[1];

		for (const attempt of [
			() => renameHousehold(householdId, housemate.id, 'Mine now'),
			() => revokeInviteCode(householdId, housemate.id),
			() => transferOwnership(householdId, housemate.id, housemate.id),
			() => removeMember(householdId, housemate.id, members[0].id)
		]) {
			assert.throws(attempt, (error) => codeOf(error) === 'not-owner');
		}
		assert.equal(getHousehold(householdId)?.name, 'Test household');
	});

	it('an owner of another household is nobody here', () => {
		const a = makeHousehold({ name: 'A' });
		const b = makeHousehold({ name: 'B' });

		assert.throws(
			() => renameHousehold(a.householdId, b.owner.id, 'Taken over'),
			(error) => codeOf(error) === 'not-member'
		);
		assert.throws(
			() => removeMember(a.householdId, a.owner.id, b.owner.id),
			(error) => codeOf(error) === 'not-member'
		);
		assert.equal(getHousehold(a.householdId)?.name, 'A');
		assert.equal(listMembers(b.householdId).length, 1);
	});

	it('transferring leaves exactly one owner', () => {
		const { householdId, members } = makeHousehold({ housemates: ['Elisabeth'] });

		transferOwnership(householdId, members[0].id, members[1].id);

		const roles = listMembers(householdId).map((m) => [m.displayName, m.role]);
		assert.deepEqual(roles, [
			['Owner', 'member'],
			['Elisabeth', 'owner']
		]);
	});

	it('removing a housemate is not the same door as leaving', () => {
		const { householdId, members } = makeHousehold({ housemates: ['Elisabeth'] });

		assert.throws(
			() => removeMember(householdId, members[0].id, members[0].id),
			(error) => codeOf(error) === 'remove-self'
		);
		removeMember(householdId, members[0].id, members[1].id);
		assert.deepEqual(
			listMembers(householdId).map((m) => m.displayName),
			['Owner']
		);
	});
});

describe('leaveHousehold', () => {
	it('the owner cannot leave while there is someone to hand the house to', () => {
		const { householdId, members } = makeHousehold({ housemates: ['Elisabeth'] });

		assert.throws(
			() => leaveHousehold(householdId, members[0].id),
			(error) => codeOf(error) === 'transfer-first'
		);
	});

	it('a housemate leaves and the household stays', () => {
		const { householdId, members } = makeHousehold({ housemates: ['Elisabeth'] });

		assert.deepEqual(leaveHousehold(householdId, members[1].id), { householdDeleted: false });
		assert.equal(listMembers(householdId).length, 1);
	});

	it('the last member takes the household with them — but only when the screen said so', () => {
		const { householdId, owner } = makeHousehold();

		assert.throws(
			() => leaveHousehold(householdId, owner.id),
			(error) => codeOf(error) === 'stale-roster'
		);
		assert.deepEqual(leaveHousehold(householdId, owner.id, true), { householdDeleted: true });
		assert.equal(getHousehold(householdId), undefined);
	});
});

describe('updateProfile', () => {
	it('sets, keeps and clears the birthday, and never takes an impossible one', () => {
		const { householdId, owner } = makeHousehold();
		const profile = { displayName: owner.displayName, color: owner.color };

		assert.equal(
			updateProfile(householdId, owner.id, { ...profile, birthday: '02-29' }).birthday,
			'02-29'
		);
		// Left out — a name-only save from an older tab — it stays.
		assert.equal(updateProfile(householdId, owner.id, profile).birthday, '02-29');
		assert.equal(
			updateProfile(householdId, owner.id, { ...profile, birthday: '02-30' }).birthday,
			'02-29'
		);
		assert.equal(
			updateProfile(householdId, owner.id, { ...profile, birthday: null }).birthday,
			null
		);
	});

	it('only ever writes your own membership in your own household', () => {
		const home = makeHousehold();
		const other = makeHousehold();
		const profile = { displayName: 'X', color: home.owner.color, birthday: '01-01' };

		assert.throws(() => updateProfile(other.householdId, home.owner.id, profile));
		assert.equal(listMembers(home.householdId)[0].displayName, 'Owner');
	});
});

describe('setNotificationPrefs', () => {
	it('changes the answers it is given and leaves the others, and the housemates’, alone', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Elisabeth'] });
		const before = notificationPrefs(memberRow(owner.id));

		assert.ok(
			setNotificationPrefs(householdId, owner.id, {
				notifyShoppingUpdates: true,
				notifyExpenses: false
			})
		);
		assert.deepEqual(notificationPrefs(memberRow(owner.id)), {
			...before,
			notifyShoppingUpdates: true,
			notifyExpenses: false
		});
		assert.deepEqual(notificationPrefs(memberRow(members[1].id)), before);
	});

	it('writes nothing without an answer, and nothing from another household', () => {
		const here = makeHousehold();
		const elsewhere = makeHousehold();

		assert.equal(setNotificationPrefs(here.householdId, here.owner.id, {}), false);
		assert.equal(
			setNotificationPrefs(elsewhere.householdId, here.owner.id, { notifyExpenses: false }),
			false
		);
		assert.equal(memberRow(here.owner.id).notifyExpenses, true);
	});
});

/**
 * Someone who is gone keeps nothing that still opens the house (→ DECISIONS
 * #381): not the code, not a guest's link, not a timer that pushes them a
 * recipe's name.
 */
describe('what somebody who has gone still knows', () => {
	const rejoin = (userId: string, code: string) =>
		joinHousehold(userId, code, { displayName: 'Ex', color: MEMBER_COLORS[3].value });

	it('the invite code, replaced when they are removed', () => {
		const { householdId, owner, members, inviteCode } = makeHousehold({ housemates: ['Ex'] });
		removeMember(householdId, owner.id, members[1].id);

		assert.throws(
			() => rejoin(members[1].userId, inviteCode),
			(error) => codeOf(error) === 'invalid-code'
		);
		// A code was live and one still is: whoever is asked back gets the new one.
		assert.equal(rejoin(members[1].userId, readInviteCode(householdId)).householdId, householdId);
	});

	it('and when they leave', () => {
		const { householdId, members, inviteCode } = makeHousehold({ housemates: ['Ex'] });
		leaveHousehold(householdId, members[1].id);

		assert.throws(
			() => rejoin(members[1].userId, inviteCode),
			(error) => codeOf(error) === 'invalid-code'
		);
		assert.notEqual(readInviteCode(householdId), inviteCode);
	});

	it('a revoked invite stays revoked', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['A', 'B'] });
		revokeInviteCode(householdId, owner.id);

		removeMember(householdId, owner.id, members[1].id);
		leaveHousehold(householdId, members[2].id);
		assert.equal(getHousehold(householdId)?.inviteCode, null);
	});

	it('a guest’s link: closed by a removal, kept when they leave, made anew when asked for', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Left', 'Ex'] });
		const other = makeHousehold();
		const jonas = addGuest(householdId, 'Jonas');
		addGuest(householdId, 'Unshared');
		const token = guestShareToken(householdId, jonas);
		const elsewhere = guestShareToken(other.householdId, addGuest(other.householdId, 'Marco'));
		assert.deepEqual(guestsWithLink(householdId), ['Jonas']);

		leaveHousehold(householdId, members[1].id);
		assert.ok(guestPage(token), 'leaving is no falling-out');

		removeMember(householdId, owner.id, members[2].id);
		assert.equal(guestPage(token), null);
		assert.deepEqual(guestsWithLink(householdId), []);
		assert.ok(guestPage(elsewhere), 'another household’s guests are none of this');

		const fresh = guestShareToken(householdId, jonas);
		assert.notEqual(fresh, token);
		assert.ok(guestPage(fresh));
	});

	it('their running timers, which stop with the membership', () => {
		const { householdId, owner, members } = makeHousehold({ housemates: ['Left', 'Ex'] });
		for (const { userId } of members) {
			startTimer(householdId, userId, {
				label: 'Rice',
				seconds: 600,
				recipeId: null,
				stepIndex: null,
				replaces: null
			});
		}
		leaveHousehold(householdId, members[1].id);
		removeMember(householdId, owner.id, members[2].id);

		assert.deepEqual(
			members.map(({ userId }) => listActiveTimers(householdId, userId).length),
			[1, 0, 0]
		);
	});
});
