/**
 * The headers every answer of the app carries (→ docs/ARCHITECTURE.md "Security
 * headers", DECISIONS #391). Called once, around everything `hooks.server.ts` does.
 *
 * The content security policy of a page is not here: SvelteKit writes it, because it
 * has to name that page's own nonce (→ `csp` in vite.config.ts). Files in `static/`
 * and the hashed build assets never reach a hook, adapter-node serves them itself.
 */

/** For an answer that is no page (JSON, a photo, a stream), should a browser ever open it as one. */
const NO_PAGE_POLICY = "default-src 'none'; frame-ancestors 'none'";

/**
 * What the app never asks a browser for, so nothing injected into it can either. It
 * does use the wake lock, sharing, the clipboard and sound, which stay at their default.
 * `camera` is the live one: a photo field's own "take a photo" is not covered by it.
 */
const PERMISSIONS = [
	'accelerometer',
	'camera',
	'display-capture',
	'geolocation',
	'gyroscope',
	'magnetometer',
	'microphone',
	'payment',
	'usb'
]
	.map((feature) => `${feature}=()`)
	.join(', ');

const YEAR_SECONDS = 365 * 24 * 60 * 60;

export function withSecurityHeaders(response: Response, url: URL): Response {
	const { headers } = response;
	const page = headers.get('content-type')?.startsWith('text/html') ?? false;
	/** Keeps what a route said for itself: a guest's page is stricter about referrers. */
	const fallback = (name: string, value: string) => {
		if (!headers.has(name)) headers.set(name, value);
	};

	headers.set('X-Content-Type-Options', 'nosniff');
	headers.set('X-Frame-Options', 'DENY');
	headers.set('Permissions-Policy', PERMISSIONS);
	// Nothing for another site: an address can hold an invite code. Not `no-referrer`
	// everywhere, which also turns a form's `Origin` into `null`, and Kit refuses that.
	fallback('Referrer-Policy', 'same-origin');
	if (!page) fallback('Content-Security-Policy', NO_PAGE_POLICY);
	// The household's data stays out of every cache on the way and of the browser's own.
	// The offline copies are not affected: the service worker puts those away by hand.
	if (page) fallback('Cache-Control', 'private, no-store');
	// No `includeSubDomains`, no preload: neighbours on the same domain are not ours.
	if (url.protocol === 'https:') {
		headers.set('Strict-Transport-Security', `max-age=${YEAR_SECONDS}`);
	}

	return response;
}
