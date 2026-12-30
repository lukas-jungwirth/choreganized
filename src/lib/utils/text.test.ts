import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { cleanLine, cleanLines } from './text';

describe('cleanLine', () => {
	it('takes out what nobody can see', () => {
		assert.equal(cleanLine('\u200b\u200b'), '');
		assert.equal(cleanLine(' \u00a0\u2028 '), '');
		assert.equal(cleanLine('An\u200b\u00adna\ufeff'), 'Anna');
		assert.equal(cleanLine('a\u0000b\u001b[2J'), 'a b [2J');
	});

	it('takes out the marks that turn text round', () => {
		assert.equal(cleanLine('a\u202egnp.exe'), 'agnp.exe');
		assert.equal(cleanLine('\u2066Bee\u2069\u200f'), 'Bee');
	});

	it('keeps the joiner a family emoji needs, and only that one', () => {
		assert.equal(cleanLine('Wir 👩‍👩‍👧 daheim'), 'Wir 👩‍👩‍👧 daheim');
		assert.equal(cleanLine('🏳️‍🌈'), '🏳️‍🌈');
		assert.equal(cleanLine('\u200d'), '');
		assert.equal(cleanLine('Anna\u200d'), 'Anna');
	});

	it('leaves ordinary writing alone', () => {
		for (const text of ['Müsli & Brot', '½ l Milch', 'Οδός 7', 'שלום', '寿司', '1️⃣', '…']) {
			assert.equal(cleanLine(text), text);
		}
		assert.equal(cleanLine('  zwei \t Wörter\n'), 'zwei Wörter');
		assert.equal(cleanLine('ㅤ'), '');
	});
});

describe('cleanLines', () => {
	it('keeps the line breaks and the spacing', () => {
		assert.equal(cleanLines(' Erstens\r\n\r\n  - zwei\u200b\r '), 'Erstens\n\n  - zwei');
		assert.equal(cleanLines('\n\u200b\n'), '');
	});
});
