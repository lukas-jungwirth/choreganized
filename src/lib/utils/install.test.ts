import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { installWay, isIos } from './install';

const IPHONE =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1';
const MAC_OR_IPAD =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const ANDROID =
	'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';

describe('isIos', () => {
	it('knows an iPhone in any browser, and an iPad that says it is a Mac', () => {
		assert.equal(isIos(IPHONE, 5), true);
		assert.equal(isIos(IPHONE_CHROME, 5), true);
		assert.equal(isIos(MAC_OR_IPAD, 5), true);
	});

	it('leaves a Mac and an Android phone alone', () => {
		assert.equal(isIos(MAC_OR_IPAD, 0), false);
		assert.equal(isIos(ANDROID, 5), false);
	});
});

describe('installWay', () => {
	it('offers the dialog as soon as the browser hands one over', () => {
		assert.equal(installWay({ installed: false, offered: true, ios: false }), 'offer');
	});

	it('without one, explains the way that exists', () => {
		assert.equal(installWay({ installed: false, offered: false, ios: true }), 'ios');
		assert.equal(installWay({ installed: false, offered: false, ios: false }), 'menu');
	});

	it('has nothing to say inside the installed app', () => {
		assert.equal(installWay({ installed: true, offered: true, ios: false }), 'installed');
		assert.equal(installWay({ installed: true, offered: false, ios: true }), 'installed');
	});
});
