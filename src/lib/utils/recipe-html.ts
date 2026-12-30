/**
 * A fetched page's HTML, cut down to what the recipe readers can go through quickly
 * (→ SPEC §4.7, DECISIONS #392).
 *
 * Whoever writes the page decides how long the server spends on it, and the server is
 * one process: while it reads, nobody's app answers. So everything here takes time in
 * proportion to the page and no more: plain scans, no regular expression that can start
 * over at every `<`. And what comes out has a size the HTML parser copes with.
 *
 * Pure, like the readers.
 */

/** Elements a page may have. The largest of our real pages has 2,300. */
const MAX_ELEMENTS = 30_000;
/** Elements inside each other. The deepest of our real pages has 32. */
const MAX_DEPTH = 200;
/** Markup without what `readableMarkup` skips: 20 to 250 KB on a real page. */
const MAX_MARKUP_CHARS = 1024 * 1024;

/** No child ever goes in here, or (the second line) a page may leave the end tag out. */
const NOT_NESTING = new Set(
	(
		'area base br col embed hr img input link meta param source track wbr ' +
		'p li dt dd tr td th thead tbody tfoot colgroup option optgroup rt rp'
	).split(' ')
);

/** What no reader reads, content and all (the JSON-LD is taken from the page as it came). */
const SKIPPED = new Set(['script', 'style', 'svg']);

/**
 * The page's markup without scripts, styles, drawings and comments. Where it gets absurd (too long,
 * too many elements, too deep), it ends: a page's recipe comes before its ten thousandth
 * comment, and a page made to be absurd has none.
 */
export function readableMarkup(html: string): string {
	const kept: string[] = [];
	let length = 0;
	let elements = 0;
	let depth = 0;
	/** Up to here everything is kept or skipped. */
	let done = 0;
	/** Once a drawing has no end, none after it has: don't look again. */
	let svgsEnd = true;

	const keepTo = (end: number) => {
		kept.push(html.slice(done, Math.min(end, done + MAX_MARKUP_CHARS - length)));
		length += end - done;
		done = end;
	};

	let at = html.indexOf('<');
	while (at !== -1) {
		if (length + (at - done) >= MAX_MARKUP_CHARS) break;

		if (html.startsWith('<!--', at)) {
			keepTo(at);
			const end = html.indexOf('-->', at + 4);
			if (end === -1) return kept.join('');
			done = end + 3;
			at = html.indexOf('<', done);
			continue;
		}

		const closing = html[at + 1] === '/';
		const name = tagName(html, closing ? at + 2 : at + 1);
		if (name) {
			if (!closing && SKIPPED.has(name) && (name !== 'svg' || svgsEnd)) {
				const end = endOfElement(html, name, at + 1);
				if (end !== -1) {
					keepTo(at);
					done = end;
					at = html.indexOf('<', done);
					continue;
				}
				// A script without an end takes the rest of the page with it, in a browser too.
				if (name !== 'svg') {
					keepTo(at);
					return kept.join('');
				}
				svgsEnd = false;
			}
			if (!closing) elements++;
			if (!NOT_NESTING.has(name)) depth = Math.max(0, depth + (closing ? -1 : 1));
			if (elements > MAX_ELEMENTS || depth > MAX_DEPTH) {
				keepTo(at);
				return kept.join('');
			}
		}
		at = html.indexOf('<', at + 1);
	}

	keepTo(html.length);
	return kept.join('');
}

/** The lower-case name of the tag whose name starts at `from`, or '' when none does. */
function tagName(html: string, from: number): string {
	let end = from;
	// The longest name we ask about has 8 letters; a custom element's end doesn't matter.
	while (end < from + 12 && isNameCharacter(html.charCodeAt(end))) end++;
	return html.slice(from, end).toLowerCase();
}

function isNameCharacter(code: number): boolean {
	return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57);
}

/** Behind the `</script>` that ends the element opened before `from`, or -1 without one. */
function endOfElement(html: string, name: string, from: number): number {
	const open = html.indexOf('>', from);
	if (name === 'svg' && html[open - 1] === '/') return open + 1;

	let at = html.indexOf('</', from);
	while (at !== -1) {
		if (tagName(html, at + 2) === name) {
			const end = html.indexOf('>', at);
			return end === -1 ? -1 : end + 1;
		}
		at = html.indexOf('</', at + 2);
	}
	return -1;
}

/**
 * The content of every `<script type="application/ld+json">`. `type` may have other
 * attributes or a charset around it, and a minifier may have dropped its quotes.
 */
export function* jsonLdScripts(html: string): Generator<string> {
	let at = html.indexOf('<');
	while (at !== -1) {
		if (tagName(html, at + 1) !== 'script') {
			at = html.indexOf('<', at + 1);
			continue;
		}
		const open = html.indexOf('>', at);
		const end = open === -1 ? -1 : endOfElement(html, 'script', at + 1);
		// Nothing after this one can be complete either.
		if (end === -1) return;
		const attributes = html.slice(at + 7, Math.min(open, at + 7 + MAX_TAG_CHARS));
		if (LD_TYPE.test(attributes)) yield html.slice(open + 1, html.lastIndexOf('<', end - 1));
		at = html.indexOf('<', end);
	}
}

/** How much of a script's start tag is searched for its type. */
const MAX_TAG_CHARS = 2000;
const LD_TYPE = /\btype\s*=\s*["']?\s*application\/ld\+json/i;

/**
 * `text.replace(tags, by)` for a pattern that runs from `<` to `>`. Behind the last `>`
 * there is no tag left to find, and looking for one from every `<` there is what takes
 * minutes on a text of nothing but `<`.
 */
export function replaceTags(text: string, tags: RegExp, by: string): string {
	const end = text.lastIndexOf('>') + 1;
	return text.slice(0, end).replace(tags, by) + text.slice(end);
}

/** Every tag a space. */
export function stripTags(text: string): string {
	return replaceTags(text, /<[^>]*>/g, ' ');
}
