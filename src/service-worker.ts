/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * The service worker: push delivery first, a thin offline story second.
 *
 * SvelteKit builds and registers this file automatically. It is the only part
 * of the app that runs with no page open, which is the whole point — a task
 * reminder or a cook timer has to reach a locked phone (→ design [7h·2]).
 *
 * Two kinds of thing are kept. The build, so the shell loads instantly. And a
 * copy of each screen the page asks it to keep (→ `$lib/utils/offline`), as the
 * whole document the server would have sent, so a phone with no connection still
 * opens the shopping list. The network always goes first, a copy says how old
 * it is, and nothing can be changed offline (→ SPEC §8, DECISIONS #368).
 */
import { base, build, files, version } from '$service-worker';
import { DEFAULT_LOCALE, HTML_LANG, negotiateLocale } from '$lib/i18n/locale';
import { workerCopy as de } from '$lib/i18n/messages/de';
import { workerCopy as en } from '$lib/i18n/messages/en';
import { CHROME, chromeLightDark } from '$lib/theme';
import {
	ASSETS,
	BUILD_HEADER,
	COPY_HEADER,
	copyKey,
	openableCopies,
	PAGES,
	SAVED_AT_ATTRIBUTE,
	type CopiesMessage,
	type KeepMessage
} from '$lib/utils/offline';
import { TIMER_STOP_ACTION, type TimerStoppedMessage } from '$lib/utils/timer-parse';

const sw = self as unknown as ServiceWorkerGlobalScope;

/** New build ⇒ new cache. The old one goes once nothing needs it (→ `cleanUp`). */
const CACHE = `${ASSETS}${version}`;

/** On a stored copy: when it was made. */
const SAVED_AT = 'x-saved-at';

/**
 * On a stored copy: the content security policy it was sent with. It names the nonce
 * inside that very document, so the two are kept together (→ vite.config.ts).
 */
const POLICY = 'content-security-policy';

/** How long a screen with a copy waits for the server before the copy steps in. */
const PATIENCE_MS = 3000;
/** The same just after the network failed: the next tap shouldn't wait it out again. */
const SHORT_PATIENCE_MS = 500;
const RECENTLY_MS = 20_000;
let failedAt = 0;

/** How long the server gets to send a screen for its copy: nobody is waiting for it. */
const SAVE_MS = 15_000;
/** A main tab's copy younger than this isn't fetched again in the background. */
const FRESH_MS = 2 * 60 * 1000;
/** Copies per build. Past it the one saved longest ago goes. */
const COPIES_MAX = 80;

/**
 * Hashed build assets + everything in `static/`. Immutable, so cache-first.
 * Except the test deploy's icon set (→ $lib/server/stage): only the launcher
 * and the tab read it, never a page, so precaching it would be dead weight on
 * every device of the household's deploy.
 */
const PRECACHE = [...build, ...files.filter((file) => !file.startsWith(`${base}/icons/test/`))];
const PRECACHED = new Set(PRECACHE);

/** Android haptics for anything that doesn't ask for its own pattern. */
const DEFAULT_VIBRATE = [90, 60, 90];

/**
 * `NotificationOptions` in `lib.webworker` only covers the core spec; `vibrate`
 * and `renotify` are service-worker extensions every browser we target
 * implements and no browser chokes on.
 */
type PushNotificationOptions = NotificationOptions & {
	actions?: { action: string; title: string }[];
	renotify?: boolean;
	timestamp?: number;
	vibrate?: number[];
};

/** The other half of `PushPayload` in `src/lib/server/push.ts`. */
type PushPayload = {
	title: string;
	body?: string;
	tag: string;
	url: string;
	renotify?: boolean;
	vibrate?: number[];
	requireInteraction?: boolean;
	timestamp?: number;
	actions?: { action: string; title: string }[];
	timerId?: string;
};

/** The device's language: the app's own setting is in a cookie a worker can't read. */
const LOCALE = negotiateLocale(sw.navigator.languages.join(',')) ?? DEFAULT_LOCALE;
const m = { en, de }[LOCALE];

/** A push that arrives unreadable still has to show *something* — see `toPayload`. */
const FALLBACK_PAYLOAD: PushPayload = {
	title: 'Haushaltsheld',
	body: m.push,
	tag: 'haushaltsheld',
	url: `${base}/home`
};

/* ── Lifecycle ────────────────────────────────────────────────────────────── */

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE).then((cache) => cache.addAll(PRECACHE))
		// No `skipWaiting()`: an open tab is still running the previous build and
		// still lazy-loading its chunks. The new worker takes over once the last
		// one closes, which is also the moment the old cache stops being needed.
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			await cleanUp();
			// Claim the pages that were open when this worker first installed, so
			// push works without a reload.
			await sw.clients.claim();
		})()
	);
});

/**
 * Delete what older builds left, except a build whose copies haven't been made
 * again yet: this worker may be starting with no connection, and those copies
 * are then all there is. `renewOldCopies` empties them once the server answers.
 * Nor anything newer: that is the next worker's, waiting for its turn.
 */
async function cleanUp(): Promise<void> {
	const names = await caches.keys();
	const needed = new Set([CACHE, PAGES + version]);

	for (const name of names) {
		if (!name.startsWith(PAGES)) continue;
		if ((await (await caches.open(name)).keys()).length === 0) continue;
		needed.add(name);
		needed.add(ASSETS + name.slice(PAGES.length));
	}
	for (const name of names) {
		if (!name.startsWith(ASSETS) || needed.has(name)) continue;
		if (Number(name.slice(ASSETS.length)) > Number(version)) continue;
		await caches.delete(name);
	}
}

/* ── Fetch ────────────────────────────────────────────────────────────────── */

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;

	// Hashed filenames never change contents; going to the network for them is
	// pure latency.
	if (PRECACHED.has(url.pathname)) {
		event.respondWith(fromCache(url.pathname, request));
		return;
	}

	// Another build's assets: what a copy made just before or after a deploy loads.
	if (url.pathname.startsWith(`${base}/_app/immutable/`)) {
		event.respondWith(caches.match(url.pathname).then((cached) => cached ?? fetch(request)));
		return;
	}

	// Pages: network-first. Without it the screen's copy, marked with its age, and
	// without one of those, plainly that there is nothing to show.
	if (request.mode === 'navigate') {
		event.respondWith(page(request, url));
		return;
	}

	// Everything else (data for a tap inside the app, the API, uploads) goes to the
	// network untouched. A tap that gets no answer ends up above: SvelteKit loads
	// the page itself, or `connection` does when it takes too long.
});

async function fromCache(pathname: string, request: Request): Promise<Response> {
	// This version's cache, not `caches.match()` — that searches every cache in
	// creation order, and after a deploy the previous version's is still around
	// until the last tab closes. Build assets are hash-named so it wouldn't
	// matter, but nothing in `static/` is: a changed icon would keep serving the
	// old bytes for as long as the old cache lived.
	const cache = await caches.open(CACHE);
	const cached = await cache.match(pathname);
	if (cached) return cached;

	// The cache was evicted (storage pressure) — the network is still there.
	return fetch(request);
}

/** A server that isn't answering, as the proxy in front of it puts it: mid-deploy, mostly. */
const UNAVAILABLE = new Set([502, 503, 504]);

async function page(request: Request, url: URL): Promise<Response> {
	const copy = await findCopy(url);

	try {
		const response = await (copy ? inTime(fetch(request)) : fetch(request));
		if (!copy || !UNAVAILABLE.has(response.status)) {
			failedAt = 0;
			return response;
		}
	} catch {
		// Fall through to the copy.
	}
	failedAt = Date.now();

	return copy ? withAge(copy) : offlineNotice((await pageCaches()).length > 0);
}

function inTime(answer: Promise<Response>): Promise<Response> {
	const patience = Date.now() - failedAt < RECENTLY_MS ? SHORT_PATIENCE_MS : PATIENCE_MS;
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('too slow')), patience);
		answer.then(resolve, reject).finally(() => clearTimeout(timer));
	});
}

/**
 * Self-contained because it is served precisely when nothing else can be
 * fetched (→ DECISIONS #56) — so its colours are spelled out rather than taken
 * from `app.css`. They come from `$lib/theme`'s one table, which is what stops
 * them drifting from the metas and the manifest (→ DECISIONS #121). Its type is
 * in `rem` with the same opt-ins as the app, so it follows the reader's text
 * size too (→ DECISIONS #201) — on an iPhone a shade larger than the app, which
 * corrects for Dynamic Type's 17px default and this page doesn't need to.
 *
 * This page follows the *device* even when the app itself has a theme pinned:
 * the choice lives in an httpOnly cookie a worker can't read (→ `$lib/theme`),
 * and an offline notice is the wrong place to start exposing it. Being briefly
 * light on a phone set to dark is a far smaller problem than the reverse — a
 * white flash at night — which `color-scheme` prevents either way. Its language
 * is the device's for the same reason.
 */
function offlineNotice(copies: boolean): Response {
	const html = `<!doctype html>
<html lang="${HTML_LANG[LOCALE]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="text-scale" content="scale">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="${CHROME.bg[0]}">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${CHROME.bg[1]}">
<title>${m.pageTitle}</title>
<style>
	:root { color-scheme: light dark }
	html { height: 100% }
	@supports (font: -apple-system-body) and (-webkit-touch-callout: default) {
		html { font: -apple-system-body }
	}
	body {
		margin: 0; min-height: 100%; display: flex; align-items: center; justify-content: center;
		padding: 32px;
		background: ${chromeLightDark('bg')}; color: ${chromeLightDark('ink')};
		font: 500 1.0625rem/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif;
	}
	main { max-width: 320px; text-align: center }
	.tile {
		width: 88px; height: 88px; margin: 0 auto 22px; border-radius: 26px;
		background: ${chromeLightDark('sunken')};
		display: flex; align-items: center; justify-content: center;
	}
	.tile svg { stroke: ${chromeLightDark('faint')} }
	h1 { margin: 0 0 8px; font: 600 1.5rem/1.2 Georgia, serif }
	p { margin: 0 0 22px; color: ${chromeLightDark('muted')} }
	button {
		font: 700 1.0625rem/1 ui-sans-serif, system-ui, -apple-system, sans-serif;
		color: ${chromeLightDark('onSage')}; background: ${chromeLightDark('sage')};
		border: 0; border-radius: 14px; padding: 14px 22px;
	}
	a {
		display: block; margin-top: 8px; padding: 14px 22px;
		font-weight: 700; color: ${chromeLightDark('sage')}; text-decoration: none;
	}
</style>
</head>
<body>
	<main>
		<div class="tile">
			<svg width="40" height="40" viewBox="0 0 60 60" fill="none"
					 stroke-width="3.2" stroke-linejoin="round" aria-hidden="true">
				<path d="M12 33 L27 19 L42 33 V46 a3 3 0 0 1 -3 3 H15 a3 3 0 0 1 -3 -3 Z"/>
			</svg>
		</div>
		<h1>${m.title}</h1>
		<p>${m.copy}</p>
		<button onclick="location.reload()">${m.retry}</button>
		${copies ? `<a href="${base}/home">${m.home}</a>` : ''}
	</main>
</body>
</html>`;

	return new Response(html, {
		status: 200,
		headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
	});
}

/* ── Copies ───────────────────────────────────────────────────────────────── */

async function pageCaches(): Promise<string[]> {
	return (await caches.keys()).filter((name) => name.startsWith(PAGES));
}

const savedAt = (copy: Response) => Number(copy.headers.get(SAVED_AT) ?? 0);

/** The newest copy of this screen that can be opened, from whichever build. */
async function findCopy(url: URL): Promise<Response | null> {
	const key = copyKey(url);
	if (key === null) return null;

	const copies = await openableCopies(key);
	return copies.sort((a, b) => savedAt(b) - savedAt(a))[0] ?? null;
}

/** The copy as a page, told on `<html>` how old it is (→ `$lib/connection.svelte`). */
async function withAge(copy: Response): Promise<Response> {
	const html = (await copy.text()).replace(
		/<html\b/,
		`<html ${SAVED_AT_ATTRIBUTE}="${savedAt(copy)}"`
	);
	return new Response(html, { headers: { ...pageHeaders(copy), 'cache-control': 'no-store' } });
}

/** What a copy keeps of the answer it was made from. */
function pageHeaders(from: Response): Record<string, string> {
	const policy = from.headers.get(POLICY);
	return { 'content-type': 'text/html; charset=utf-8', ...(policy && { [POLICY]: policy }) };
}

/** One request at a time, so two screens in quick succession don't fetch the tabs twice. */
let keeping = Promise.resolve();
/** Goes up on sign-out: a copy asked for before it must not land after it. */
let signedOut = 0;
/** The build the server last answered with: after a deploy, not this worker's. */
let serverBuild: string | null = null;

sw.addEventListener('message', (event) => {
	const message = event.data as CopiesMessage | null;

	if (message?.type === 'server-slow') {
		failedAt = Date.now();
		return;
	}

	if (message?.type === 'forget-copies') {
		signedOut++;
		event.waitUntil(forget());
		return;
	}

	// The dev server has no build to open a copy with.
	if (!message || build.length === 0) return;
	keeping = keeping
		.then(() => (message.type === 'renew-copies' ? renewAll() : keep(message)))
		.catch(() => {});
	event.waitUntil(keeping);
});

async function keep({ now, soon }: KeepMessage): Promise<void> {
	for (const key of now) if (!(await save(key))) return;

	for (const key of soon) {
		const copy = await findCopy(new URL(key, sw.location.origin));
		if (copy && Date.now() - savedAt(copy) < FRESH_MS) continue;
		if (!(await save(key))) return;
	}

	await renewOldCopies();
}

/**
 * Fetch a screen and keep it. False when there is no point going on: no
 * connection, or nobody signed in.
 *
 * Always the whole document, whatever the page already has: after a tap inside
 * the app the browser holds only the part that changed.
 */
async function save(key: string): Promise<boolean> {
	const url = new URL(key, sw.location.origin);
	if (copyKey(url) !== key) return true;

	const session = signedOut;
	let response: Response;
	let html: string;
	try {
		response = await fetch(url, {
			headers: { accept: 'text/html', [COPY_HEADER]: '1' },
			cache: 'no-store',
			// One that is never answered would hold up every copy after it.
			signal: AbortSignal.timeout(SAVE_MS)
		});
		html = await response.text();
	} catch {
		return false;
	}
	if (session !== signedOut) return false;

	if (response.redirected) {
		// To sign-in or onboarding: whoever these copies were for is no longer a
		// member here. Anywhere else: this screen isn't one any more.
		if (/^\/(login|onboarding)\b/.test(new URL(response.url).pathname)) {
			await forget();
			return false;
		}
		await drop(key);
		return true;
	}

	// Without the header it wasn't the app that answered, but the proxy in front of
	// it: a 404 then is a server being swapped, not a recipe that is gone.
	const from = response.headers.get(BUILD_HEADER);
	if (!from) return false;
	if (response.status === 404) {
		await drop(key);
		return true;
	}
	if (!response.ok) return true;

	// A newer build is up. The browser looks for its worker on a page load, which
	// an app left open for days may not make.
	if (from !== version && from !== serverBuild) void sw.registration.update().catch(() => {});
	serverBuild = from;

	const cache = await caches.open(PAGES + from);
	await cache.put(
		key,
		new Response(html, {
			headers: { ...pageHeaders(response), [SAVED_AT]: String(Date.now()) }
		})
	);
	await trim(cache);
	return true;
}

/** Gone from the server, so gone from here: a deleted recipe, a deleted list. */
async function drop(key: string): Promise<void> {
	for (const name of await pageCaches()) await (await caches.open(name)).delete(key);
}

async function forget(): Promise<void> {
	for (const name of await pageCaches()) await caches.delete(name);
}

async function trim(cache: Cache): Promise<void> {
	const keys = await cache.keys();
	if (keys.length <= COPIES_MAX) return;

	const aged = await Promise.all(
		keys.map(async (key) => {
			const copy = await cache.match(key);
			return { key, at: copy ? savedAt(copy) : 0 };
		})
	);
	aged.sort((a, b) => a.at - b.at);
	for (const { key } of aged.slice(0, keys.length - COPIES_MAX)) await cache.delete(key);
}

/**
 * After a deploy: every copy the old build left is fetched again from the new
 * one, so an update doesn't cost you the recipes you had opened. One at a time,
 * each crossed off as it is done, so being cut short only means going on later.
 *
 * Only while the server runs this worker's build. Once there is a newer one,
 * what it sends is kept under its own name, and its own worker does this.
 */
async function renewOldCopies(): Promise<void> {
	if (serverBuild !== version) return;
	const current = PAGES + version;
	let emptied = false;

	for (const name of await pageCaches()) {
		// Newer than this worker: its own is waiting to take over.
		if (name === current || Number(name.slice(PAGES.length)) > Number(version)) continue;

		const old = await caches.open(name);
		const saved = await caches.open(current);
		for (const request of await old.keys()) {
			const key = copyKey(new URL(request.url));
			if (key !== null && !(await saved.match(key))) {
				if (!(await save(key)) || serverBuild !== version) return;
				// Still here and not there: the server failed at it. Keep the old one.
				if ((await old.match(request)) && !(await saved.match(key))) continue;
			}
			await old.delete(request);
		}
		if ((await old.keys()).length === 0) emptied = true;
	}

	if (emptied) await cleanUp();
}

/** Every copy again, for what isn't the screen's own news: its language, its colours. */
async function renewAll(): Promise<void> {
	const kept = new Set<string>();
	for (const name of await pageCaches()) {
		for (const request of await (await caches.open(name)).keys()) {
			const key = copyKey(new URL(request.url));
			if (key !== null) kept.add(key);
		}
	}
	for (const key of kept) if (!(await save(key))) return;
}

/* ── Push ─────────────────────────────────────────────────────────────────── */

sw.addEventListener('push', (event) => {
	// `userVisibleOnly` is a promise to the browser: show a notification for
	// every push, or lose the subscription. Hence the fallback payload.
	event.waitUntil(show(toPayload(event.data)));
});

function toPayload(data: PushMessageData | null): PushPayload {
	if (!data) return FALLBACK_PAYLOAD;

	try {
		const parsed = data.json() as Partial<PushPayload> | null;
		if (!parsed?.title) return FALLBACK_PAYLOAD;

		return {
			title: parsed.title,
			body: parsed.body,
			// `renotify` without a tag is a TypeError in Chrome, so the tag has a
			// floor rather than being optional.
			tag: parsed.tag || FALLBACK_PAYLOAD.tag,
			url: parsed.url || FALLBACK_PAYLOAD.url,
			renotify: parsed.renotify,
			vibrate: parsed.vibrate,
			requireInteraction: parsed.requireInteraction,
			timestamp: parsed.timestamp,
			actions: parsed.actions,
			timerId: parsed.timerId
		};
	} catch {
		return FALLBACK_PAYLOAD;
	}
}

function show(payload: PushPayload): Promise<void> {
	const options: PushNotificationOptions = {
		body: payload.body,
		tag: payload.tag,
		renotify: payload.renotify ?? false,
		vibrate: payload.vibrate ?? DEFAULT_VIBRATE,
		// A timer asks for this: it is the one notification the app sends that
		// somebody is standing in a kitchen waiting for (→ DECISIONS #134).
		requireInteraction: payload.requireInteraction ?? false,
		timestamp: payload.timestamp,
		actions: payload.actions,
		icon: `${base}/icons/icon-192.png`,
		// Android's status-bar glyph: a monochrome silhouette it tints itself.
		badge: `${base}/icons/badge-72.png`,
		data: { url: payload.url, timerId: payload.timerId }
	};

	return sw.registration.showNotification(payload.title, options);
}

/* ── Notification click ───────────────────────────────────────────────────── */

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();

	const data = event.notification.data as { url?: unknown; timerId?: unknown } | null;

	if (event.action === TIMER_STOP_ACTION && typeof data?.timerId === 'string') {
		event.waitUntil(stopTimer(data.timerId));
		return;
	}

	const url = typeof data?.url === 'string' ? data.url : FALLBACK_PAYLOAD.url;

	event.waitUntil(open(url));
});

/**
 * Stop from the notification, without opening anything. The pages hear first,
 * because one of them may be playing the ring, and silence shouldn't wait for a
 * round trip. The row goes next. A page gone or asleep finds it stopped at its next load.
 */
async function stopTimer(id: string): Promise<void> {
	const message: TimerStoppedMessage = { type: 'timer-stopped', id };
	const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
	for (const client of windows) client.postMessage(message);

	try {
		await fetch(`${base}/api/timers/${encodeURIComponent(id)}`, { method: 'DELETE' });
	} catch {
		// No network. It comes back on the next load, still counting, to stop again.
	}
}

/**
 * Reuse the tab that is already open — tapping "the bedsheets are overdue"
 * should land in the app you left, not in a third copy of it.
 */
async function open(url: string): Promise<void> {
	// Resolved against our own origin: the payload comes from our server, but a
	// notification is a link and a link gets checked.
	const target = new URL(url, sw.location.origin);
	if (target.origin !== sw.location.origin) target.href = `${sw.location.origin}${base}/home`;

	const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });

	for (const client of windows) {
		if (new URL(client.url).origin !== target.origin) continue;

		try {
			// Navigate *before* focusing. `navigate()` rejects for a client this
			// worker doesn't control (a tab from before the first install), and
			// focusing first would leave that tab in front on the wrong screen with
			// a second window opening behind it.
			if (client.url !== target.href) await client.navigate(target.href);
			await client.focus();
			return;
		} catch {
			// Nothing was touched, so a new window is a clean fallback.
			break;
		}
	}

	await sw.clients.openWindow(target.href);
}
