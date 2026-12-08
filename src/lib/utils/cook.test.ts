/**
 * Cook mode's text size, its parts and its ticks (→ plan 47, DECISIONS #350).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { readTicks, showsParts, stepTextSize, tickKey, TICKS_KEEP_MS } from './cook';

describe('tickKey', () => {
	it('survives a save that writes the rows anew, and tells two parts apart', () => {
		const before = { id: 'old', name: 'Salz', section: 'Bolognese' };
		const after = { id: 'new', name: 'Salz ', section: 'Bolognese' };
		assert.equal(tickKey(before), tickKey(after));
		assert.notEqual(tickKey(before), tickKey({ name: 'Salz', section: 'Béchamel' }));
		assert.notEqual(tickKey({ name: 'Salz', section: null }), tickKey(before));
	});
});

describe('stepTextSize', () => {
	it('keeps a short step large and draws every longer one at one readable size', () => {
		assert.equal(stepTextSize('Im Ofen bei 180 °C etwa 40 Min. backen.'), 'large');
		assert.equal(stepTextSize('x'.repeat(100)), 'large');
		assert.equal(stepTextSize('x'.repeat(101)), 'medium');
		// A 400-character step used to drop a size or two; it now scrolls instead.
		assert.equal(stepTextSize('x'.repeat(400)), 'medium');
		assert.equal(stepTextSize('x'.repeat(2000)), 'medium');
	});

	it('counts characters, not UTF-16 units, and ignores the edges', () => {
		assert.equal(stepTextSize(`  ${'ä'.repeat(100)}  `), 'large');
		assert.equal(stepTextSize('🍅'.repeat(100)), 'large');
	});
});

describe('showsParts', () => {
	it('names parts only when there are two or more', () => {
		assert.equal(showsParts([{ section: 'Bolognese' }, { section: 'Bolognese' }]), false);
		assert.equal(showsParts([{ section: null }, { section: null }]), false);
		assert.equal(showsParts([{ section: 'Bolognese' }, { section: 'Béchamel' }]), true);
		assert.equal(showsParts([{ section: null }, { section: 'Béchamel' }]), true);
	});
});

describe('readTicks', () => {
	const now = 1_800_000_000_000;

	it('keeps the ticks of this cook', () => {
		assert.deepEqual(readTicks(JSON.stringify({ at: now - 60_000, ids: ['a', 'b'] }), now), [
			'a',
			'b'
		]);
	});

	it('drops a cook that is over, and anything it cannot read', () => {
		assert.deepEqual(
			readTicks(JSON.stringify({ at: now - TICKS_KEEP_MS - 1, ids: ['a'] }), now),
			[]
		);
		assert.deepEqual(readTicks('not json', now), []);
		assert.deepEqual(readTicks(null, now), []);
		assert.deepEqual(readTicks(JSON.stringify({ ids: ['a'] }), now), []);
		assert.deepEqual(readTicks(JSON.stringify({ at: now, ids: ['a', 3] }), now), ['a']);
	});
});
