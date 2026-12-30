/**
 * A few colours have to exist outside app.css: the member palette is stored in the
 * database, and the offline page, the manifest and the status bar can't read a custom
 * property. These are those copies, held to the tokens they copy (→ DECISIONS #121,
 * #398), and the one contrast axe can't promise for every household: an initial on
 * each member's colour.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { MEMBER_COLORS } from '../../src/lib/member-colors';
import { CHROME, type ChromeColor } from '../../src/lib/theme';

const css = readFileSync('src/app.css', 'utf8');

/** A token as `[light, dark]`, upper case; a bare value is both. */
function token(name: string): string[] {
	const value = css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1];
	assert.ok(value, `--${name} is not in app.css`);
	const hexes = (value.match(/#[0-9a-f]{6}/gi) ?? []).map((hex) => hex.toUpperCase());
	return hexes.length === 1 ? [hexes[0], hexes[0]] : hexes;
}

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5]
		.map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
		.map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
	const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
	return (light + 0.05) / (dark + 0.05);
}

const COPIED_FROM: Record<ChromeColor, string> = {
	bg: 'bg',
	cookBg: 'cook-bg',
	ink: 'ink',
	sunken: 'sunken',
	muted: 'text-4',
	faint: 'text-disabled',
	sage: 'sage',
	onSage: 'on-sage'
};

describe('colours outside app.css', () => {
	it.each(Object.entries(COPIED_FROM))('theme.ts `%s` is --%s', (name, copied) => {
		assert.deepEqual([...CHROME[name as ChromeColor]], token(copied));
	});

	it.each(MEMBER_COLORS.map(({ key, value }) => [key, value]))(
		'member colour %s is its token, and a white initial reads on it',
		(key, value) => {
			assert.equal(value, token(`member-${key}`)[0]);
			const ratio = contrast(value, token('on-member')[0]);
			assert.ok(ratio >= 4.5, `${value} is ${ratio.toFixed(2)}:1 under a white initial, needs 4.5`);
		}
	);
});
