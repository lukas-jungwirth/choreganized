/**
 * A text as a pattern that matches it literally. `-` stays unescaped: outside a
 * character class it is an ordinary character, and `\-` is an invalid identity
 * escape under the `u` flag.
 *
 * Pure, no `$lib` (→ `amounts.ts`).
 */
export function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
