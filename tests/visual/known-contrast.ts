/**
 * KNOWN contrast failures, written colour on ground, as axe measures them.
 *
 * They wait for one decision that isn't a builder's: how far the greys, the sage and
 * the terracotta of the design may darken (audit of 2026-12-30, → DECISIONS #442). A
 * pair that isn't here fails, wherever it turns up. When the colours are decided,
 * delete this file and its two uses in `a11y.spec.ts`.
 */
export const KNOWN_CONTRAST: Record<'light' | 'dark', ReadonlySet<string>> = {
	light: new Set([
		// --text-4
		'#8a867e on #ffffff',
		'#8a867e on #f5f3ee',
		'#8a867e on #efebe2',
		'#8a867e on #eae6dd',
		'#8a867e on #e6efe8',
		'#8a867e on #f6ead0',
		'#8a867e on #f1f0f0',
		'#8a867e on #dde7ef',
		// --text-5
		'#a7a29a on #ffffff',
		'#a7a29a on #f5f3ee',
		'#a7a29a on #efebe2',
		// --text-disabled
		'#b7b2a9 on #ffffff',
		'#b7b2a9 on #f5f3ee',
		// --sage: words in it, and words on it
		'#5f8d72 on #ffffff',
		'#5f8d72 on #f5f3ee',
		'#5f8d72 on #ecf1ee',
		'#5f8d72 on #edf3ee',
		'#5f8d72 on #f7faf7',
		'#ffffff on #5f8d72',
		'#e7eeea on #5f8d72',
		'#d7e3dc on #5f8d72',
		// --terracotta: the same
		'#c67c51 on #ffffff',
		'#c67c51 on #f8efea',
		'#ffffff on #c67c51',
		// --danger and --danger-soft on their tint, --info-soft on its own
		'#c0473a on #f7e9e6',
		'#a65648 on #f7e9e6',
		'#7c8a83 on #eef1f0'
	]),
	dark: new Set([
		// --text-5, --text-disabled, and sage and terracotta that don't lift
		'#857f74 on #221e18',
		'#857f74 on #1c1813',
		'#6e675e on #221e18',
		'#6e675e on #191510',
		'#5f8d72 on #292b23',
		'#5f8d72 on #221e18',
		'#c67c51 on #36291f'
	])
};
