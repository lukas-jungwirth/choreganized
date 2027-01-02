/**
 * Better Auth instance — Google OAuth, and a code sent by email (plan 31).
 * Passwords stay off outside E2E mode (→ docs/DECISIONS.md #1, plan 31's entry).
 *
 * The four auth tables live in `db/schema.ts` and are handed to the drizzle
 * adapter explicitly; the adapter maps Better Auth's field names onto the
 * drizzle *property* names, so those must keep matching the installed version's
 * core schema (`@better-auth/core/db/get-tables`, cross-checked in plan 00).
 */
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { emailOTP } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { eq } from 'drizzle-orm';
import { building } from '$app/environment';
import { getRequestEvent } from '$app/server';
import { env } from '$env/dynamic/private';
import { DEFAULT_LOCALE, type Locale } from '$lib/i18n';
import { accountAllowed, EMAIL_NOT_ALLOWED, emailAllowed } from './allowed-emails';
import { CLIENT_ADDRESS_HEADER } from './client-address';
import { db } from './db';
import { account, session, user, verification } from './db/schema';
import { e2eMode } from './e2e-mode';
import { SIGN_IN_CODE_MINUTES, sendMail, signInCodeMail } from './mail';
import { activeSendLimits, createSendLimiter } from './send-limit';

/**
 * `vite build` imports server modules just to read their route options, so a
 * missing secret must fail the *server start*, not the build. The build-time
 * value must be **non-empty**: Better Auth throws "You are using the default
 * secret" on a falsy secret even when nothing authenticates, which would fail
 * `docker build` (where `.env` is absent). At runtime `building` is false, so a
 * genuinely missing variable still throws before the server serves a request.
 */
function requireEnv(name: string): string {
	const value = env[name];
	if (value) return value;
	if (building) return `build-time-placeholder-${name}`;
	throw new Error(`Missing required environment variable ${name} — see .env.example.`);
}

/** The language of the login page that asked for the code, so the mail matches it. */
function requestLocale(): Locale {
	try {
		return getRequestEvent().locals.locale ?? DEFAULT_LOCALE;
	} catch {
		// `auth.api.*` called outside a request (the integration tests).
		return DEFAULT_LOCALE;
	}
}

/**
 * Requests whose code mail could not be sent, keyed by Better Auth's
 * per-request context: the send callback and the after-hook below see the same
 * object. Better Auth runs the callback through `runInBackgroundOrAwait`, which
 * logs a thrown error and answers 200 anyway, so without this the login page
 * said "We sent a code" for a mail that never left (→ DECISIONS #178).
 */
const failedSends = new WeakSet<object>();

/** The code the login page maps to "couldn't send" (→ `routes/login`, which spells it out). */
const MAIL_SEND_FAILED = 'MAIL_SEND_FAILED';

const SEND_CODE_PATH = '/email-otp/send-verification-otp';
const USE_CODE_PATH = '/sign-in/email-otp';

/** Guesses per code. */
const CODE_TRIES = 3;

/**
 * One code a minute and five an hour per address (→ `send-limit.ts`,
 * DECISIONS #183) — on top of the plugin's per-IP limit, which can't stop
 * someone with many IPs filling one inbox through our mail account. Made on
 * first use: the environment is empty while the app builds.
 */
let sendLimiter: ReturnType<typeof createSendLimiter> | undefined;
const limiter = () => (sendLimiter ??= createSendLimiter(activeSendLimits()));

/**
 * Turns away whoever isn't on the deploy's list (→ `allowed-emails.ts`).
 * The message is the code too: coming back from Google, Better Auth puts one or
 * the other in the login page's `?error=`, depending on whether the account was new.
 */
function refuseUnless(allowed: boolean) {
	if (allowed) return;
	throw new APIError('FORBIDDEN', { code: EMAIL_NOT_ALLOWED, message: EMAIL_NOT_ALLOWED });
}

export const auth = betterAuth({
	appName: 'Haushaltsheld',
	secret: requireEnv('BETTER_AUTH_SECRET'),
	// Falls back to the request origin when unset; set it so the Google redirect
	// URI stays stable behind a proxy.
	baseURL: env.BETTER_AUTH_URL,
	database: drizzleAdapter(db, {
		provider: 'sqlite',
		schema: { user, session, account, verification }
	}),
	/**
	 * Only under `E2E_MODE=true` (→ `e2e-mode.ts`, docs/TESTING.md): the way
	 * Playwright — and a verification session with no Google account — mints a
	 * session, via Better Auth's own `/api/auth/sign-up/email`. Off, the endpoint
	 * still exists and answers that the method is disabled, which is what
	 * production has always done.
	 */
	emailAndPassword: { enabled: e2eMode() },
	// Better Auth rate-limits in production — three sign-ups per ten seconds per
	// IP — and the tests run the production build from one IP: a retried
	// journey would 429 and report it as bad credentials. Off in E2E mode only;
	// `undefined` leaves the production default untouched.
	rateLimit: e2eMode() ? { enabled: false } : undefined,
	// The address the rest of the app goes by, not a header a client can write
	// (→ `client-address.ts`). An IPv6 one counts by its /64 here too.
	advanced: { ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] } },
	socialProviders: {
		google: {
			clientId: requireEnv('GOOGLE_CLIENT_ID'),
			clientSecret: requireEnv('GOOGLE_CLIENT_SECRET')
		}
	},
	// Under every way in there is, so a new one can't forget the list.
	databaseHooks: {
		user: { create: { before: async (account) => refuseUnless(accountAllowed(account)) } },
		session: {
			create: {
				before: async ({ userId }) => {
					const row = db
						.select({ email: user.email, emailVerified: user.emailVerified })
						.from(user)
						.where(eq(user.id, userId))
						.get();
					if (row) refuseUnless(accountAllowed(row));
				}
			}
		}
	},
	hooks: {
		before: createAuthMiddleware(async (ctx) => {
			if (ctx.path !== SEND_CODE_PATH && ctx.path !== USE_CODE_PATH) return;
			const email = (ctx.body as { email?: unknown } | undefined)?.email;
			if (typeof email !== 'string') return; // the plugin's own validation answers
			refuseUnless(emailAllowed(email));
			if (ctx.path === USE_CODE_PATH) {
				if (limiter().mayTry(email, CODE_TRIES)) return;
				throw new APIError('FORBIDDEN', {
					code: 'TOO_MANY_ATTEMPTS',
					message: 'Too many attempts'
				});
			}
			const check = limiter().check(email);
			if (!check.ok) {
				// The same answer whether or not the address has an account.
				throw new APIError('TOO_MANY_REQUESTS', {
					code: check.reason === 'cooldown' ? 'CODE_COOLDOWN' : 'CODE_HOURLY_LIMIT',
					message: 'Too many sign-in codes for this address.',
					retryAfter: check.retryAfterSeconds
				});
			}
			limiter().record(email);
		}),
		after: createAuthMiddleware(async (ctx) => {
			if (ctx.path === SEND_CODE_PATH && failedSends.has(ctx.context)) {
				// A mail that never left shouldn't hold the address back.
				const email = (ctx.body as { email?: unknown } | undefined)?.email;
				if (typeof email === 'string') limiter().forget(email);
				throw new APIError('SERVICE_UNAVAILABLE', {
					code: MAIL_SEND_FAILED,
					message: 'The sign-in code could not be sent.'
				});
			}
		})
	},
	plugins: [
		/**
		 * Sign in with a six-digit code sent by email (plan 31, SPEC §1.1). A
		 * code rather than a magic link: an installed iOS PWA keeps its own
		 * cookies, so a link tapped in Mail would sign Safari in and leave the
		 * app signed out, and mail scanners that open links would burn it. The
		 * codes live hashed in `verification`; three wrong tries kill one, and
		 * the plugin's own rate limit allows three sends and three sign-ins per
		 * minute per IP. A first code for a new address creates the account,
		 * exactly as a first Google sign-in does.
		 */
		emailOTP({
			otpLength: 6,
			expiresIn: SIGN_IN_CODE_MINUTES * 60,
			allowedAttempts: CODE_TRIES,
			storeOTP: 'hashed',
			async sendVerificationOTP({ email, otp, type }, ctx) {
				// Only sign-in exists: no passwords to reset, and no address
				// changes. The plugin's other endpoints mail nothing.
				if (type !== 'sign-in') return;
				// Awaited, against the plugin's timing advice: sign-up is open, so
				// every address gets a code and the timing reveals nothing — and a
				// mail that couldn't be sent must say so on the login page.
				try {
					await sendMail(signInCodeMail(email, otp, requestLocale()));
				} catch (error) {
					// The plugin would swallow this; the hook below turns it into a 503.
					console.error('[mail] the sign-in code could not be sent:', error);
					if (!ctx) throw error;
					failedSends.add(ctx.context);
				}
			}
		}),
		// Must stay last: writes cookies from server-side `auth.api.*` calls (the
		// session refresh in hooks.server.ts) onto the SvelteKit response.
		sveltekitCookies(getRequestEvent)
	]
});
