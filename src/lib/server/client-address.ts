/**
 * Where a request comes from, as far as limits per address care (→ DECISIONS #394). One
 * source for all of them: the invite codes (`invite-limit.ts`) and Better Auth's own
 * limits, which read it from the header set here (`hooks.server.ts`, `auth.ts`).
 *
 * On a deploy that is `X-Forwarded-For`'s **last** address, the one written by the proxy
 * in front of us (`ADDRESS_HEADER` in the Dockerfile). Everything before it came with the
 * request, and a client can send what it likes. Without a proxy it is the connection.
 */
import { isIP, isIPv4 } from 'node:net';
import type { RequestEvent } from '@sveltejs/kit';
import { expandV6 } from './public-address';

/** Ours alone: whatever a client sends under this name is replaced or dropped. */
export const CLIENT_ADDRESS_HEADER = 'x-client-address';

type Origin = Pick<RequestEvent, 'getClientAddress' | 'platform'>;

/** The address, or null when nothing usable says. Never throws. */
export function clientAddress(event: Origin): string | null {
	for (const read of [
		event.getClientAddress,
		// adapter-node throws when the header it was told to read is missing, as it is for
		// a request that didn't come through the proxy (a health check, `docker run`).
		() => (event.platform as NodePlatform)?.req?.socket?.remoteAddress ?? ''
	]) {
		try {
			// A v4 client on a v6 socket is written `::ffff:192.0.2.1`.
			const address = read().replace(/^::ffff:(?=[\d.]+$)/i, '');
			if (isIP(address)) return address;
		} catch {
			// The next one, or nobody knows.
		}
	}
	return null;
}

type NodePlatform = { req?: { socket?: { remoteAddress?: string } } } | undefined;

/** Put the address where Better Auth looks for it, whatever was there before. */
export function stampClientAddress(event: RequestEvent): void {
	const address = clientAddress(event);
	if (address) event.request.headers.set(CLIENT_ADDRESS_HEADER, address);
	else event.request.headers.delete(CLIENT_ADDRESS_HEADER);
}

/**
 * Who is behind an address: one IPv4 address, or a /64, since a home or a rented server
 * gets at least that many IPv6 addresses to itself and could use a new one per try.
 * `site` is the /48 around it, the most that providers hand to one customer.
 */
export function addressGroups(address: string): { home: string; site: string | null } {
	const groups = isIPv4(address) ? null : expandV6(address);
	if (!groups) return { home: address, site: null };
	const prefix = (count: number) =>
		`${groups
			.slice(0, count)
			.map((group) => group.toString(16))
			.join(':')}::/${count * 16}`;
	return { home: prefix(4), site: prefix(3) };
}
