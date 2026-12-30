/**
 * Which addresses the server may open for somebody who typed a link (→ DECISIONS #109,
 * `recipe-import.ts`). An address is judged, never a name: a name says something else a
 * moment later.
 */
import { isIPv4, isIPv6 } from 'node:net';

/**
 * Whether an address is one the server must not be steered onto — the SSRF
 * blocklist. Covers loopback, RFC 1918 private, link-local, CGNAT and the
 * reserved/multicast ranges, for both families; an unrecognised string is
 * refused rather than trusted. Exported for its tests.
 */
export function isBlockedAddress(ip: string): boolean {
	if (isIPv4(ip)) return isBlockedV4(ip);
	if (isIPv6(ip)) return isBlockedV6(ip.toLowerCase());
	return true;
}

function isBlockedV4(ip: string): boolean {
	const parts = ip.split('.').map(Number);
	if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
		return true;
	}

	const [a, b] = parts;
	if (a === 0) return true; // 0.0.0.0/8   "this host"
	if (a === 10) return true; // 10.0.0.0/8  private
	if (a === 127) return true; // 127.0.0.0/8 loopback
	if (a === 169 && b === 254) return true; // 169.254/16  link-local (incl. cloud metadata)
	if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12   private
	if (a === 192 && b === 168) return true; // 192.168/16  private
	if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0/24  IETF protocol
	if (a === 192 && b === 88 && parts[2] === 99) return true; // 192.88.99/24 6to4 relays
	if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10   CGNAT
	if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15   benchmarking
	if (a >= 224) return true; // 224/4 multicast, 240/4 reserved, 255.255.255.255

	return false;
}

function isBlockedV6(ip: string): boolean {
	const groups = expandV6(ip);
	if (!groups) return true;

	if (groups.every((g) => g === 0)) return true; // ::   unspecified
	if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true; // ::1 loopback

	// An IPv4 address carried inside an IPv6 one is routed as that IPv4, so it
	// is classified as one. The WHATWG URL parser writes `[::ffff:127.0.0.1]` as
	// `[::ffff:7f00:1]` — hex, no dots — so the dotted spelling can't be the test.
	const embedded = embeddedV4(groups);
	if (embedded) return isBlockedV4(embedded);

	// 2000::/3 is all of the public internet there is. The rest is private, link-local,
	// multicast, a translator's own (64:ff9b:1::/48) or nobody's.
	if ((groups[0] & 0xe000) !== 0x2000) return true;
	if (groups[0] === 0x2001 && groups[1] === 0) return true; // 2001::/32 Teredo, a tunnel
	if ((groups[4] & 0xfdff) === 0 && groups[5] === 0x5efe) return true; // ISATAP, another

	return false;
}

/**
 * The IPv4 address an IPv6 one wraps, if it is one of the forms that reach it:
 * mapped (`::ffff:a.b.c.d`), compatible (`::a.b.c.d`), translated
 * (`::ffff:0:a.b.c.d`), NAT64 (`64:ff9b::a.b.c.d`) and 6to4 (`2002:aabb:ccdd::`).
 */
function embeddedV4(groups: number[]): string | null {
	const zero = (from: number, to: number) => groups.slice(from, to).every((g) => g === 0);
	const v4 = (high: number, low: number) =>
		[high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');

	if (zero(0, 5) && (groups[5] === 0xffff || groups[5] === 0)) return v4(groups[6], groups[7]);
	if (zero(0, 4) && groups[4] === 0xffff && groups[5] === 0) return v4(groups[6], groups[7]);
	if (groups[0] === 0x64 && groups[1] === 0xff9b && zero(2, 6)) return v4(groups[6], groups[7]);
	if (groups[0] === 0x2002) return v4(groups[1], groups[2]);
	return null;
}

/**
 * A validated IPv6 string to its eight 16-bit groups, `::` expanded — and a
 * dotted IPv4 tail (`::ffff:1.2.3.4`) read as the two groups it stands for.
 */
export function expandV6(ip: string): number[] | null {
	let text = ip.split('%')[0];

	const dotted = /^(.*:)([^:]*\.[^:]*)$/.exec(text);
	if (dotted) {
		if (!isIPv4(dotted[2])) return null;
		const [a, b, c, d] = dotted[2].split('.').map(Number);
		text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
	}

	const halves = text.split('::');
	if (halves.length > 2) return null;

	const toGroups = (part: string) => (part ? part.split(':').map((h) => parseInt(h, 16)) : []);
	const head = toGroups(halves[0]);
	const tail = halves.length === 2 ? toGroups(halves[1]) : [];
	if ([...head, ...tail].some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) return null;

	if (halves.length === 2) {
		const fill = 8 - head.length - tail.length;
		if (fill < 0) return null;
		return [...head, ...Array(fill).fill(0), ...tail];
	}

	return head.length === 8 ? head : null;
}
