import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { withSecurityHeaders } from './security-headers';

const HTTPS = new URL('https://home.example/home');

function headersOf(init: Record<string, string>, url = HTTPS): Headers {
	return withSecurityHeaders(new Response('x', { headers: init }), url).headers;
}

describe('withSecurityHeaders', () => {
	it('puts the same guards on a page, a photo and JSON', () => {
		for (const type of ['text/html; charset=utf-8', 'image/webp', 'application/json']) {
			const headers = headersOf({ 'content-type': type });
			assert.equal(headers.get('x-content-type-options'), 'nosniff');
			assert.equal(headers.get('x-frame-options'), 'DENY');
			assert.equal(headers.get('referrer-policy'), 'same-origin');
			assert.equal(headers.get('strict-transport-security'), 'max-age=31536000');
			assert.match(headers.get('permissions-policy') ?? '', /\bcamera=\(\)/);
		}
	});

	it('leaves alone what the app uses', () => {
		const policy = headersOf({}).get('permissions-policy') ?? '';
		assert.doesNotMatch(policy, /wake-lock|share|clipboard|autoplay/);
	});

	it('keeps a page out of every cache, and a photo’s own cache as it is', () => {
		assert.equal(
			headersOf({ 'content-type': 'text/html' }).get('cache-control'),
			'private, no-store'
		);
		const photo = { 'content-type': 'image/webp', 'cache-control': 'private, immutable' };
		assert.equal(headersOf(photo).get('cache-control'), 'private, immutable');
	});

	it('leaves a page’s policy to SvelteKit and closes everything else', () => {
		assert.equal(headersOf({ 'content-type': 'text/html' }).get('content-security-policy'), null);
		assert.match(
			headersOf({ 'content-type': 'application/json' }).get('content-security-policy') ?? '',
			/^default-src 'none'/
		);
	});

	it('keeps a guest page’s stricter referrer, and says nothing about HTTPS over HTTP', () => {
		assert.equal(
			headersOf({ 'referrer-policy': 'no-referrer' }).get('referrer-policy'),
			'no-referrer'
		);
		const local = headersOf({}, new URL('http://127.0.0.1:4173/'));
		assert.equal(local.get('strict-transport-security'), null);
	});
});
