import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, vi } from 'vitest';
import { createInviteLimiter, INVITE_LIMITS } from './invite-limit';

const NOW = Date.UTC(2026, 11, 30, 12);
const { perHome, perSite, busy, windowMs, perHomeWhenBusy } = INVITE_LIMITS;

/** Tries codes from the address until it is refused, at most `most` times. */
function guess(
	limiter: ReturnType<typeof createInviteLimiter>,
	address: string | null,
	{ most = 1000, now = NOW } = {}
): number {
	let tries = 0;
	while (tries < most && limiter.allows(address, now)) {
		limiter.record(address, now);
		tries++;
	}
	return tries;
}

describe('createInviteLimiter', () => {
	beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
	afterEach(() => void vi.restoreAllMocks());

	it('gives an address its tries, and new ones in the next window', () => {
		const limiter = createInviteLimiter(INVITE_LIMITS);
		assert.equal(guess(limiter, '203.0.113.7'), perHome);
		assert.equal(limiter.allows('203.0.113.8', NOW), true);
		assert.equal(limiter.allows('203.0.113.7', NOW + windowMs - 1), false);
		assert.equal(guess(limiter, '203.0.113.7', { now: NOW + windowMs }), perHome);
	});

	it('doesn’t give more to who changes their IPv6 address for every try', () => {
		const limiter = createInviteLimiter(INVITE_LIMITS);
		let tries = 0;
		for (let n = 1; n <= 500; n++)
			tries += guess(limiter, `2001:db8:1:2::${n.toString(16)}`, { most: 1 });
		assert.equal(tries, perHome);
		// A whole /48 of /64s, which one rented server can have.
		for (let n = 3; n <= 500; n++) tries += guess(limiter, `2001:db8:1:${n.toString(16)}::1`);
		assert.equal(tries, perSite);
	});

	it('leaves fewer tries to everybody once many are guessing, but never none', () => {
		const limiter = createInviteLimiter(INVITE_LIMITS);
		for (let n = 0; n < busy / perHome; n++) guess(limiter, `198.51.100.${n}`);
		assert.equal(vi.mocked(console.warn).mock.calls.length, 1);
		assert.equal(guess(limiter, '203.0.113.7'), perHomeWhenBusy);
		assert.equal(guess(limiter, '203.0.113.8'), perHomeWhenBusy);
		assert.equal(limiter.allows('203.0.113.9', NOW), true);
	});

	it('has one allowance for requests from nobody knows where', () => {
		const limiter = createInviteLimiter(INVITE_LIMITS);
		assert.equal(guess(limiter, null), perSite);
		assert.equal(limiter.allows('203.0.113.7', NOW), true);
	});
});
