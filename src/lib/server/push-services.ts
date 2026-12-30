/**
 * The push services browsers use, as their makers name them. A subscription is
 * an address the browser gives us and we later POST to, so anything else would
 * let an account aim this server at a host of its choice (→ DECISIONS #383).
 *
 * - Chrome and everything built on it: Chromium's `push_messaging_constants.cc`.
 *   `jmt17` is what its non-stable channels use.
 * - Firefox: Mozilla's autopush documentation.
 * - Safari: Apple, "allow access for https://*.push.apple.com".
 * - Edge on Windows: Microsoft's WNS allowlist, `*.notify.windows.com`.
 */
const HOSTS = ['fcm.googleapis.com', 'jmt17.google.com'];
const DOMAINS = ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

/** Devices one person may have registered; the oldest makes room. */
export const DEVICES_MAX = 20;

export function isPushEndpoint(endpoint: string): boolean {
	const url = URL.parse(endpoint);

	return (
		url !== null &&
		// Written the way a browser writes it: no port, no spelling that web-push,
		// which has a URL parser of its own, could take for another host.
		url.href === endpoint &&
		url.protocol === 'https:' &&
		url.port === '' &&
		url.username === '' &&
		url.password === '' &&
		(HOSTS.includes(url.hostname) || DOMAINS.some((domain) => url.hostname.endsWith(domain)))
	);
}

/** For the log: the host says which service it was, the rest is the device's secret. */
export function hostOf(endpoint: string): string {
	return URL.parse(endpoint)?.host || 'not a URL';
}
