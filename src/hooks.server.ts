/**
 * Server wiring: boot tasks (`init`) and per-request auth + language context
 * (`handle`).
 */
import { building, dev, version } from '$app/environment';
import { isAuthPath, svelteKitHandler } from 'better-auth/svelte-kit';
import { eq } from 'drizzle-orm';
import { json, text, type Handle, type RequestEvent, type ServerInit } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import {
	DEFAULT_LOCALE,
	HTML_LANG,
	isLocale,
	LOCALE_COOKIE,
	negotiateLocale,
	type Locale
} from '$lib/i18n/locale';
import { emailAllowed } from '$lib/server/allowed-emails';
import { auth } from '$lib/server/auth';
import { stampClientAddress } from '$lib/server/client-address';
import { registerCronJobs, stopCronJobs } from '$lib/server/cron';
import { db, runMigrations } from '$lib/server/db';
import { members } from '$lib/server/db/schema';
import { env } from '$env/dynamic/private';
import { installFixedClock } from '$lib/fixed-clock';
import { assertE2EModeAllowed, e2eMode } from '$lib/server/e2e-mode';
import { AUTH_BODY_MAX, bodyMax, takeBody, type RefusedBody } from '$lib/server/request-body';
import { withSecurityHeaders } from '$lib/server/security-headers';
import { branding } from '$lib/server/stage';
import { isTheme, THEME_COOKIE, type Theme } from '$lib/theme';
import { BUILD_HEADER } from '$lib/utils/offline';

/** Runs once before the first request — safe with a single instance. */
export const init: ServerInit = () => {
	assertE2EModeAllowed();
	runMigrations();
	registerCronJobs();
	// adapter-node emits this once SIGTERM has closed the HTTP server. Node would still
	// not exit: the cron tick and any running cook timer keep it alive until Docker's
	// SIGKILL, and under Litestream that SIGKILL would also cut its last upload
	// (→ docs/BACKUP.md, DECISIONS #160). Only the built server emits it.
	if (!dev) process.once('sveltekit:shutdown', () => void shutDown());
};

/** Stop the schedule, close the database, exit. Timers that were running resume on boot. */
async function shutDown() {
	let code = 0;
	try {
		await stopCronJobs();
		db.$client.close();
	} catch (error) {
		console.error('[shutdown] could not stop cleanly:', error);
		code = 1;
	}
	process.exit(code);
}

/** `/g/<token>`, a guest's read-only page (→ SPEC §11.15). */
function isGuestPage(pathname: string): boolean {
	return pathname === '/g' || pathname.startsWith('/g/');
}

/**
 * A guest's page leaves out app.html's manifest link: there is nothing for a
 * guest to install, and without it the browser offers no "Add to home screen"
 * for the household's app.
 */
function withoutManifest(html: string): string {
	return html.replace(/<link rel="manifest"[^>]*>/, '');
}

/**
 * What the app uses of Better Auth's endpoints; the plugin and the core bring some
 * thirty more, which would take a name of any length, or delete an account past our own
 * rules (→ DECISIONS #396). The two with a password answer that it is off
 * (→ `e2e-mode.ts`, `scripts/smoke.ts`).
 */
const AUTH_ENDPOINTS = new Set([
	'/api/auth/get-session',
	'/api/auth/sign-in/social',
	'/api/auth/callback/google',
	'/api/auth/email-otp/send-verification-otp',
	'/api/auth/sign-in/email-otp',
	'/api/auth/sign-out',
	'/api/auth/error',
	'/api/auth/sign-in/email',
	'/api/auth/sign-up/email'
]);

/** A body that wasn't taken, said the way whoever sent it reads answers. */
function refuseBody(event: RequestEvent, { status }: RefusedBody): Response {
	const { errors } = catalog(event.locals.locale);
	const message = status === 413 ? errors.bodyTooLarge : errors.busy;
	return event.request.headers.has('x-sveltekit-action')
		? json({ type: 'error', status, error: { message } }, { status })
		: text(message, { status });
}

export const handle: Handle = async (input) =>
	withSecurityHeaders(await respond(input), input.event.url);

const respond: Handle = async ({ event, resolve }) => {
	// Set before the branch below: `App.Locals.locale` promises it is always
	// there, and `svelteKitHandler` hands the event back to `resolve` while the
	// app is building — a render with no language is a 500 on the first `m.…`.
	// The member isn't loaded yet here, so this is the signed-out answer; the
	// full resolution happens once there is one.
	event.locals.locale = resolveLocale(event);

	// Unlike language, the theme is settled here for good: it is only ever the
	// cookie, so nothing the session lookup turns up could change it
	// (→ `$lib/theme`).
	event.locals.theme = resolveTheme(event);

	stampClientAddress(event);

	// Better Auth owns /api/auth/** end-to-end; no locals needed there.
	if (isAuthPath(event.url.toString(), auth.options)) {
		if (!building && !AUTH_ENDPOINTS.has(event.url.pathname)) return text('', { status: 404 });
		const taken = await takeBody(event.request, AUTH_BODY_MAX);
		if ('status' in taken) return refuseBody(event, taken);
		event.request = taken.request;
		taken.done();
		return svelteKitHandler({ auth, event, resolve, building });
	}

	// A guest's page (→ SPEC §11.15) is the same for whoever holds the link:
	// nobody is signed in there, not even a member opening it, so it speaks the
	// request's own language and knows nothing of an account.
	const guestPage = isGuestPage(event.url.pathname);
	const found = guestPage ? null : await auth.api.getSession({ headers: event.request.headers });
	// Off the deploy's list since they signed in: signed out (→ `allowed-emails.ts`).
	const session = found && emailAllowed(found.user.email) ? found : null;
	event.locals.user = session?.user ?? null;
	event.locals.sessionId = session?.session.id ?? null;
	// A form can take minutes to arrive. All of it is here before the membership is
	// looked up, or somebody removed in between would still act in the household. Who
	// isn't signed in has nothing read: every guard turns them away first.
	const taken = session ? await takeBody(event.request, bodyMax(event.url.pathname)) : null;
	if (taken && 'status' in taken) return refuseBody(event, taken);
	if (taken) event.request = taken.request;
	event.locals.member = session
		? (db.select().from(members).where(eq(members.userId, session.user.id)).get() ?? null)
		: null;
	event.locals.locale = resolveLocale(event);

	// `<html lang>` and `<html data-theme>` are placeholders in app.html because
	// they are per-request: one tells a screen reader which voice to read the
	// page in, the other decides the palette before a single byte of CSS is
	// applied. Both are attributes of the document that no component can reach.
	//
	// With no cookie, `%theme%` expands to nothing rather than to some "system"
	// value: the absence of the attribute is what leaves `color-scheme:
	// light dark` in charge, so the device's own setting wins with no
	// client-side script and no flash (→ app.css).
	const brand = branding();
	const answer = resolve(event, {
		transformPageChunk: ({ html }) =>
			(guestPage ? withoutManifest(html) : html)
				.replace('%lang%', HTML_LANG[event.locals.locale])
				// No leading space: app.html already separates the placeholder from
				// `lang`, so an empty expansion just leaves a harmless one inside the
				// tag rather than gluing two attributes together.
				.replace('%theme%', event.locals.theme ? `data-theme="${event.locals.theme}"` : '')
				// The deploy's name and icon set (→ $lib/server/stage): the test
				// environment's installed app must not look like the household's.
				.replaceAll('%icons%', brand.icons)
				.replace('%app_name%', brand.name)
				.replace('%app_short_name%', brand.shortName)
				.replace('<head>', (head) => head + fixedClockScript(html))
	});
	const response = await Promise.resolve(answer).finally(() => taken?.done());

	// Ask for the device's colour preference on *subsequent* requests to this
	// origin. Deliberately not `Critical-CH`: the document never waits for it —
	// it answers "follow the device" in CSS (→ app.css). The one consumer that
	// can't do that is the manifest, which is fetched after a page has already
	// been served and so gets the hint for free
	// (→ `routes/manifest.webmanifest`, `$lib/theme`).
	response.headers.append('Accept-CH', 'Sec-CH-Prefers-Color-Scheme');

	// Which build's scripts this page loads: the service worker keeps a copy of a
	// screen only together with the build that can open it.
	response.headers.set(BUILD_HEADER, version);

	if (guestPage) {
		// Kept out of search engines, never cached, and the link itself never
		// passed on as a referrer (→ DECISIONS #289).
		response.headers.set('X-Robots-Tag', 'noindex, nofollow');
		response.headers.set('Referrer-Policy', 'no-referrer');
		response.headers.set('Cache-Control', 'private, no-store');
	}

	return response;
};

/**
 * Which theme this request is painted in, or `null` for "follow the device".
 *
 * The whole resolution: there is no membership column to outrank the cookie and
 * no header to fall back to (`Sec-CH-Prefers-Color-Scheme` is Chromium-only and
 * needs a `Critical-CH` round trip to arrive at all). "Follow the device" is
 * therefore answered in CSS rather than here — which is also why this returns
 * null instead of guessing light (→ `$lib/theme`, app.css).
 */
function resolveTheme(event: RequestEvent): Theme | null {
	const cookie = event.cookies.get(THEME_COOKIE);
	return isTheme(cookie) ? cookie : null;
}

/**
 * Which language this request is answered in (→ SPEC §6, `$lib/i18n`).
 *
 * 1. **The member's own choice**, when they have made one. It lives on the
 *    membership rather than in the cookie so a phone and a laptop agree, and so
 *    the cron sweep can address a notification in its recipient's language.
 * 2. **The cookie** — what a *signed-out* screen has to go on (login, an invite
 *    link), and what makes the first paint after a switch already correct.
 * 3. **`Accept-Language`** — the phone's own setting, which is the right guess
 *    for someone who has never been asked.
 * 4. English.
 *
 * A NULL `members.locale` is the "System" option, not an absence: it means
 * "follow this device", so it deliberately falls through to 2/3 rather than
 * pinning anything. That is also why nothing here *writes* a cookie — only an
 * explicit choice does (→ `settings/+page.server.ts`), or changing the phone's
 * language would stop changing the app's.
 */
function resolveLocale(event: RequestEvent): Locale {
	const chosen = event.locals.member?.locale;
	if (isLocale(chosen)) return chosen;

	const cookie = event.cookies.get(LOCALE_COOKIE);
	if (isLocale(cookie)) return cookie;

	return negotiateLocale(event.request.headers.get('accept-language')) ?? DEFAULT_LOCALE;
}

/**
 * A test run's browser on the server's clock: the shift that makes `Date` read
 * this server's (already shifted) time, run before any of the app's scripts.
 * Only under E2E mode with `FIXED_CLOCK` set — `scripts/e2e-server.ts` — and
 * nothing on any other server (→ `$lib/fixed-clock`, docs/TESTING.md). It borrows
 * the nonce of app.html's own script, or the page's policy would refuse it.
 */
function fixedClockScript(html: string): string {
	if (!e2eMode() || !env.FIXED_CLOCK) return '';
	const nonce = /<script nonce="([^"]+)"/.exec(html)?.[1] ?? '';
	return `<script nonce="${nonce}">(${installFixedClock.toString()})(${Date.now()} - Date.now())</script>`;
}
