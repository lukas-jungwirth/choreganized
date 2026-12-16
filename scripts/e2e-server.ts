/**
 * The server Playwright tests against (→ playwright.config.ts, docs/TESTING.md).
 *
 * Starts `build/index.js` — the production build — on a throwaway database
 * under data/e2e/, wiped first so every run begins from migration zero. The
 * child's environment is built from scratch rather than inherited: the shell
 * this runs from may carry a real `GITHUB_FEEDBACK_TOKEN` or `DATABASE_PATH`,
 * and a test that files a GitHub issue or writes into somebody's household is
 * not a test. `E2E_MODE=true` is what lets the setup project sign up without
 * Google (→ src/lib/server/e2e-mode.ts).
 *
 * Every AI provider is pointed at `scripts/fake-ai.ts`, started here first, so
 * AI imports run end to end with no key and no network — and fail on cue for
 * the backup's tests (→ docs/TESTING.md "Fake AI").
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { fakeAiEnv, startFakeAi } from './fake-ai.ts';
import webpush from 'web-push';
import { E2E_IMPRINT, E2E_PRIVACY } from './e2e-legal.ts';

const port = process.env.PORT ?? '4173';
const origin = `http://127.0.0.1:${port}`;
// One source for the path: playwright.config.ts passes what tests/e2e/accounts.ts
// exports, so the seed and the server can never disagree on the file.
const databasePath = process.env.E2E_DATABASE_PATH;

if (!databasePath) {
	console.error('e2e-server: E2E_DATABASE_PATH is not set — start this through `playwright test`.');
	process.exit(1);
}
if (!existsSync('build/index.js')) {
	console.error(
		'e2e-server: no build/index.js — run `npm run build` first (or `npm run test:e2e`).'
	);
	process.exit(1);
}

const dataDir = dirname(databasePath);
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

// A fixed port, so a test can read `/__requests` off it (→ tests/e2e/ai.spec.ts).
const fakeAi = await startFakeAi(Number(process.env.FAKE_AI_PORT ?? 4174));

// The run's fixed clock (→ playwright.config.ts): the env below is built from
// scratch, so it is handed on explicitly — the preload and the two variables.
const fixedClock = process.env.FIXED_CLOCK
	? {
			FIXED_CLOCK: process.env.FIXED_CLOCK,
			FIXED_CLOCK_ANCHOR: process.env.FIXED_CLOCK_ANCHOR ?? ''
		}
	: {};
const preload = process.env.FIXED_CLOCK ? ['--import', './scripts/fixed-clock.ts'] : [];

const child = spawn(process.execPath, [...preload, 'build/index.js'], {
	stdio: 'inherit',
	env: {
		PATH: process.env.PATH ?? '',
		HOME: process.env.HOME ?? '',
		TZ: 'Europe/Vienna',
		NODE_ENV: 'production',
		PORT: port,
		ORIGIN: origin,
		BETTER_AUTH_URL: origin,
		BETTER_AUTH_SECRET: 'e2e-only-not-a-real-secret-00000000000000',
		GOOGLE_CLIENT_ID: 'e2e-placeholder',
		GOOGLE_CLIENT_SECRET: 'e2e-placeholder',
		DATABASE_PATH: databasePath,
		UPLOADS_DIR: `${dataDir}/uploads`,
		BACKUPS_DIR: `${dataDir}/backups`,
		BODY_SIZE_LIMIT: '20M',
		// Both seeded accounts may enter admin mode (→ plan 34); a fresh sign-up
		// is the non-admin. Nothing changes until the seven taps set the cookie.
		// The `tools` ones are test-tools.spec.ts's, one per try: it deletes its
		// household, which no shared account could lend it.
		ADMIN_EMAILS: 'owner@e2e.test,visual@e2e.test,tools-0@e2e.test,tools-1@e2e.test',
		// Push is half on: the browser can subscribe (→ tests/e2e/push-device.ts),
		// but without the private key the server never sends anything anywhere.
		PUBLIC_VAPID_PUBLIC_KEY: webpush.generateVAPIDKeys().publicKey,
		// The GitHub mirror stays off: no token.
		GITHUB_FEEDBACK_TOKEN: '',
		// A constant label, on purpose: the Settings screenshot shows it, and a
		// build id that read the commit would differ between CI and a laptop.
		APP_VERSION: 'e2e',
		APP_COMMIT: '',
		E2E_MODE: 'true',
		// Sign-in codes land here, not in a mailbox (→ tests/e2e/email-sign-in.spec.ts).
		MAIL_OUTBOX: `${dataDir}/outbox.jsonl`,
		// A journey watches "Send again" count down and come back; a minute is too
		// long to wait (→ lib/server/send-limit.ts, honoured in E2E mode only).
		SIGN_IN_CODE_COOLDOWN_SECONDS: '3',
		// Both legal pages, with made-up text (→ SPEC §13): sign-in, Settings and
		// the pages themselves are tested and screenshotted with them on. Unset
		// they hide, which tests/integration/legal-pages.test.ts covers. One
		// written on one line with `\n`, the way a single-line variable is. The
		// made-up text is English, and says so (the default is German).
		LEGAL_IMPRINT: E2E_IMPRINT,
		LEGAL_PRIVACY: E2E_PRIVACY,
		LEGAL_LANG: 'en',
		...fakeAiEnv(fakeAi.url),
		...fixedClock
	}
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
	process.on(signal, () => child.kill(signal));
}
child.on('exit', (code, signal) => {
	void fakeAi.close();
	process.exit(code ?? (signal ? 1 : 0));
});
