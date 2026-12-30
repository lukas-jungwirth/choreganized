/**
 * How many wrong invite codes somebody may try (→ DECISIONS #394). A code is six
 * characters, 887 million of them, and finding one opens a household. Every place that
 * takes a code asks through `lookUpInvite`, so none of them is the one without a limit.
 *
 * Only failures count: a household joining from one Wi-Fi never gets near it. In memory
 * like the sign-in codes' limit (→ `send-limit.ts`): one process, ten minutes, and a
 * restart forgets at most one round of tries.
 */
import type { RequestEvent } from '@sveltejs/kit';
import { INVITE_CODE_LENGTH, normalizeInviteCode } from '$lib/utils/invite-code';
import { addressGroups, clientAddress } from './client-address';
import { getInvitePreview, type InvitePreview } from './services/household';

export type InviteLimits = {
	windowMs: number;
	/** Wrong codes per address (IPv6: per /64) in one window. */
	perHome: number;
	/** Wrong codes per IPv6 /48, which one customer can have to themselves. */
	perSite: number;
	/** Wrong codes from everybody together before the two above shrink. */
	busy: number;
	/** What is left of them then. Never nothing: a right code still gets through. */
	perHomeWhenBusy: number;
	perSiteWhenBusy: number;
};

export const INVITE_LIMITS: InviteLimits = {
	windowMs: 10 * 60 * 1000,
	perHome: 10,
	perSite: 30,
	busy: 300,
	perHomeWhenBusy: 3,
	perSiteWhenBusy: 6
};

export function createInviteLimiter(limits: InviteLimits) {
	// One window for everybody, thrown away whole: nothing to sweep, however many
	// addresses an attacker has.
	let failures = new Map<string, number>();
	let total = 0;
	let ends = 0;

	function groupsOf(address: string | null) {
		// Nobody knows where it came from: those share one allowance, the larger one.
		if (!address) return { home: null, site: 'unknown' };
		return addressGroups(address);
	}

	function turn(now: number) {
		if (now < ends) return;
		failures = new Map();
		total = 0;
		ends = now + limits.windowMs;
	}

	return {
		/** May this address try another code? */
		allows(address: string | null, now = Date.now()): boolean {
			turn(now);
			const { home, site } = groupsOf(address);
			const busy = total >= limits.busy;
			const failed = (group: string | null) => (group ? (failures.get(group) ?? 0) : 0);
			return (
				failed(home) < (busy ? limits.perHomeWhenBusy : limits.perHome) &&
				failed(site) < (busy ? limits.perSiteWhenBusy : limits.perSite)
			);
		},

		/** It was wrong. */
		record(address: string | null, now = Date.now()): void {
			turn(now);
			const { home, site } = groupsOf(address);
			for (const group of [home, site]) {
				if (group) failures.set(group, (failures.get(group) ?? 0) + 1);
			}
			if (++total === limits.busy) {
				console.warn(
					`[invite] ${total} wrong invite codes within ${limits.windowMs / 60_000} minutes: somebody may be guessing`
				);
			}
		}
	};
}

const limiter = createInviteLimiter(INVITE_LIMITS);

/** The household behind a code, null when there is none, or `'limited'`: not looked up. */
export function lookUpInvite(
	event: Pick<RequestEvent, 'getClientAddress' | 'platform'>,
	code: string
): InvitePreview | null | 'limited' {
	// Half a code is a slip, not a guess.
	if (normalizeInviteCode(code).length !== INVITE_CODE_LENGTH) return null;

	const address = clientAddress(event);
	if (!limiter.allows(address)) return 'limited';
	const preview = getInvitePreview(code);
	if (!preview) limiter.record(address);
	return preview;
}
