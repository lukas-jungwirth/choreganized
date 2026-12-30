/**
 * Typed text without what nobody can see: control characters, zero-width
 * spaces, soft hyphens and the marks that turn text round (U+202E and its
 * kind). A name made only of those would be a blank row nobody can name, and
 * two that look the same would be different names (→ DECISIONS #386).
 *
 * Browser-safe and pure; a form's fields come through it in `server/form.ts`.
 */

/** Line breaks and tabs are whitespace, not in here. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const INVISIBLE =
	/[\u00AD\u061C\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;
/** The zero-width joiner holds "👩‍👧" together, so it stays between two characters. */
const LOOSE_JOINER = /(?<![^\s\u200D])\u200D+|\u200D+(?![^\s\u200D])/gu;
/** Something to see: not only marks, joiners and letters that draw nothing. */
const VISIBLE = /[^\p{C}\p{Z}\p{M}\u115F\u1160\u2800\u3164\uFFA0]|\p{Cn}|\p{Co}/u;

function clean(value: string): string {
	return value.replace(CONTROL, ' ').replace(INVISIBLE, '').replace(LOOSE_JOINER, '');
}

/** One line: cleaned, every run of whitespace one space, trimmed. '' when nothing is left to see. */
export function cleanLine(value: string): string {
	const line = clean(value).replace(/\s+/g, ' ').trim();
	return VISIBLE.test(line) ? line : '';
}

/** Several lines: cleaned and trimmed, with their line breaks (as `\n`) and spacing kept. */
export function cleanLines(value: string): string {
	const text = clean(value.replace(/\r\n?/g, '\n')).trim();
	return VISIBLE.test(text) ? text : '';
}
