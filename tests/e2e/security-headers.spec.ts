/**
 * The headers on what the built server really answers (→ docs/ARCHITECTURE.md
 * "Security headers", DECISIONS #391). That the policy breaks nothing is the business
 * of every other spec: `./test` fails any of them when a page is refused something.
 */
import { expect, test } from './test';

const COMMON = {
	'x-content-type-options': 'nosniff',
	'x-frame-options': 'DENY',
	'referrer-policy': 'same-origin'
};

test('every kind of answer carries them', async ({ page }) => {
	const kinds = {
		page: '/home',
		'a page that is not there': '/nothing-here',
		redirect: '/',
		JSON: '/api/health',
		'Better Auth': '/api/auth/get-session',
		manifest: '/manifest.webmanifest',
		'a photo that is not there': '/api/uploads/nope.webp'
	};
	for (const [kind, path] of Object.entries(kinds)) {
		const response = await page.request.get(path, { maxRedirects: 0 });
		expect(response.headers(), kind).toMatchObject(COMMON);
		expect(response.headers()['permissions-policy'], kind).toContain('geolocation=()');
		expect(response.headers()['content-security-policy'], kind).toContain("frame-ancestors 'none'");
	}

	// The live stream never ends, so only its head is read.
	await page.goto('/home');
	const stream = await page.evaluate(async () => {
		const controller = new AbortController();
		const response = await fetch('/api/live?topics=shopping', { signal: controller.signal });
		const headers = Object.fromEntries(response.headers);
		controller.abort();
		return headers;
	});
	expect(stream).toMatchObject({ ...COMMON, 'content-type': 'text/event-stream; charset=utf-8' });
});

test('a page runs only its own scripts and is stored nowhere', async ({ page }) => {
	const first = await page.request.get('/home');
	const policy = first.headers()['content-security-policy'];
	expect(policy).toMatch(/script-src 'self' 'nonce-[^']+'(;|$)/);
	expect(policy).toContain("object-src 'none'");
	expect(first.headers()['cache-control']).toBe('private, no-store');

	// Every inline script of the page has the nonce, and the next page another one.
	const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
	const inline = [...(await first.text()).matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)];
	expect(inline.length).toBeGreaterThan(1);
	for (const [, attributes] of inline) expect(attributes).toContain(`nonce="${nonce}"`);
	const second = await page.request.get('/home');
	expect(second.headers()['content-security-policy']).not.toBe(policy);
});

test('an imported photo, a picked one and the timer’s sound may load', async ({ page }) => {
	await page.goto('/home');
	const loaded = await page.evaluate(async () => {
		const canvas = Object.assign(document.createElement('canvas'), { width: 4, height: 4 });
		const picked = await new Promise<Blob | null>((done) => canvas.toBlob(done));
		const load = (src: string) =>
			new Promise<boolean>((done) => {
				const image = new Image();
				image.onload = () => done(true);
				image.onerror = () => done(false);
				image.src = src;
			});
		// Silence, 8 samples of it: a WAV header and nothing else to say.
		const wav = new Uint8Array(52);
		const view = new DataView(wav.buffer);
		const text = (at: number, value: string) =>
			[...value].forEach((letter, index) => view.setUint8(at + index, letter.charCodeAt(0)));
		text(0, 'RIFF');
		view.setUint32(4, 44, true);
		text(8, 'WAVEfmt ');
		view.setUint32(16, 16, true);
		view.setUint16(20, 1, true);
		view.setUint16(22, 1, true);
		view.setUint32(24, 8000, true);
		view.setUint32(28, 8000, true);
		view.setUint16(32, 1, true);
		view.setUint16(34, 8, true);
		text(36, 'data');
		view.setUint32(40, 8, true);
		const sound = await new Promise<boolean>((done) => {
			const audio = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
			audio.onloadedmetadata = () => done(true);
			audio.onerror = () => done(false);
		});
		return {
			imported: await load(canvas.toDataURL()),
			picked: await load(URL.createObjectURL(picked!)),
			sound
		};
	});
	expect(loaded).toEqual({ imported: true, picked: true, sound: true });
});

test('the service worker still takes over', async ({ page }) => {
	await page.goto('/home');
	const script = await page.evaluate(async () => {
		return (await navigator.serviceWorker.ready).active?.scriptURL;
	});
	expect(script).toMatch(/\/service-worker\.js$/);
});

test.describe('signed out', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('"Continue with Google" gets to Google', async ({ page }) => {
		// Google itself is never asked: the test only watches where the page goes.
		await page.route('https://accounts.google.com/**', (route) =>
			route.fulfill({ contentType: 'text/html', body: '<h1>Google</h1>' })
		);
		await page.goto('/login');
		await page.getByRole('button', { name: 'Continue with Google' }).click();
		await expect(page.getByRole('heading', { name: 'Google' })).toBeVisible();
		expect(page.url()).toContain('https://accounts.google.com/');
	});
});
