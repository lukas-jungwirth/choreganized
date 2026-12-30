/**
 * Import a recipe from a link (→ SPEC §4.7, plans 12 & 22): fetch the page, read
 * its own recipe card — Schema.org `Recipe` as JSON-LD (→ `$lib/utils/recipe-jsonld`),
 * else as Microdata (→ `$lib/utils/recipe-microdata`) — strip it to readable text
 * for a model, download the photo, and hand back what the import screen needs.
 * Whether a model then reads or improves it is `services/ai-import.ts`'s business.
 *
 * The one interesting risk is that **the server fetches a URL the user typed**,
 * so this is where the SSRF guard lives: `http(s)` only, no loopback / private /
 * link-local address, every redirect hop checked like the first, redirects capped, and
 * the response bounded in time and size. The check sits in the connection's own name
 * lookup, so the address that was checked is the one that is connected to, whatever the
 * name's DNS server answers a moment later (→ DECISIONS #109, #377).
 *
 * Every failure is a typed `RecipeImportError`, so the UI can translate it into
 * the language the form was filled in (→ `importErrorMessage`).
 */
import { parse, type HTMLElement, type Node } from 'node-html-parser';
import dns from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { pipeline, Readable } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Messages } from '$lib/i18n';
import { readableMarkup, stripTags } from '$lib/utils/recipe-html';
import {
	decodeEntities,
	isBlobCard,
	parseRecipeJsonLd,
	tidySteps,
	type RecipeJsonLd
} from '$lib/utils/recipe-jsonld';
import { markedUpSteps, parseRecipeMicrodata } from '$lib/utils/recipe-microdata';
import { pageIngredientSections } from '$lib/utils/recipe-plugins';
import { tagsFromLabels } from '$lib/utils/recipe-tag-words';
import { type RecipePrefill, type TagSuggestion } from '$lib/utils/recipes';
import { isBlockedAddress } from './public-address';
import { storePhotoFromBytes } from './uploads';

/** Enough hops for the usual `http → https → www` shuffle, not enough to loop. */
const MAX_REDIRECTS = 5;
const PAGE_TIMEOUT_MS = 10_000;
const IMAGE_TIMEOUT_MS = 10_000;
/** A recipe page is 300 KB to 2 MB, most of it scripts (→ `readableMarkup` for the rest). */
const MAX_PAGE_BYTES = 3 * 1024 * 1024;
/** A hero photo, not a poster — capped well below the upload limit. */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** The most text the AI is sent, of a page or a paste; past this it isn't a recipe (→ plan 13). */
export const MAX_READABLE_CHARS = 40_000;

/**
 * An honest, generic User-Agent in the `compatible` form crawlers use
 * (→ DECISIONS #322). A bare `node`/`undici` string gets a 403 from a share of
 * recipe sites, so it still starts with `Mozilla/5.0`. It no longer claims to be
 * Chrome: Cloudflare challenges a client that says Chrome and does not talk like
 * one (TLS, client hints), which turned sallysbakingaddiction.com and others
 * away. It names no app: the project's name does not travel to outside sites.
 */
export const IMPORT_UA = 'Mozilla/5.0 (compatible; recipe-importer)';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Why an import was refused — the words live in `$lib/i18n` (`cooking.import.error`). */
export type RecipeImportErrorCode =
	'invalid-url' | 'blocked' | 'unreachable' | 'refused' | 'not-html' | 'too-large' | 'no-recipe';

export class RecipeImportError extends Error {
	constructor(readonly code: RecipeImportErrorCode) {
		super(code);
		this.name = 'RecipeImportError';
	}
}

/** What an action sends back with its failure — ours by code, anything else generic. */
export function importErrorMessage(cause: unknown, m: Messages): string {
	const code: RecipeImportErrorCode =
		cause instanceof RecipeImportError ? cause.code : 'unreachable';

	switch (code) {
		case 'invalid-url':
			return m.cooking.import.error.invalidUrl;
		case 'blocked':
			return m.cooking.import.error.blocked;
		case 'unreachable':
			return m.cooking.import.error.unreachable;
		case 'refused':
			return m.cooking.import.error.refused;
		case 'not-html':
			return m.cooking.import.error.notHtml;
		case 'too-large':
			return m.cooking.import.error.tooLarge;
		case 'no-recipe':
			return m.cooking.import.error.noRecipe;
	}
}

/** One fetched recipe page, read every way the import may need it. */
export type RecipePage = {
	/** Where the redirects ended — what relative image links resolve against. */
	finalUrl: string;
	/** The page's own recipe card: JSON-LD, else Microdata — null when it has neither. */
	card: RecipeJsonLd | null;
	/** Which reader found the card — what the import probe reports (→ plan 25). */
	reader: 'json-ld' | 'microdata' | null;
	/** The page as readable lines, for a model to read when there is no card (→ plan 13). */
	text: string;
	/** A photo to offer: the card's own, else the page's `og:image` (unresolved). */
	image: string | null;
};

/**
 * Fetch a recipe page once and read it every way: its card, its text, its
 * photo. A blocked or unreachable page throws (`RecipeImportError`) — there is
 * nothing to hand anyone. A page with no card is not an error: that is the
 * import screen's "no recipe data here — try with AI?".
 */
export async function readRecipePage(url: string): Promise<RecipePage> {
	return readFetchedPage(await fetchRecipePage(url));
}

/**
 * The reading half of `readRecipePage`, for HTML already in hand — split out
 * so `npm run import:probe` can keep the raw page for `--save` and still read
 * it exactly the way an import does (→ plan 25).
 */
export function readFetchedPage({
	html,
	finalUrl
}: {
	html: string;
	finalUrl: string;
}): RecipePage {
	// The blob test after the plugin's steps are in: a one-row card whose method
	// is in the markup is a real card with a long line, not a recipe box in one row.
	const page = parseMarkup(html);
	const read = withMarkedUpSteps(parseRecipeJsonLd(html), page);
	const jsonLd = read && !isBlobCard(read) ? read : null;
	const card = withPageSections(jsonLd ?? parseRecipeMicrodata(page), page);
	const reader = jsonLd ? 'json-ld' : card ? 'microdata' : null;
	// Last: it takes the page apart.
	const { text, ogImage } = readableParts(page);

	return { finalUrl, card, reader, text, image: card?.image ?? ogImage };
}

/**
 * The page as a tree, once for all the readers, and never more of it than they get
 * through in a moment (→ `readableMarkup`, DECISIONS #376).
 */
function parseMarkup(html: string): HTMLElement {
	const markup = readableMarkup(html);
	try {
		return parse(markup, { comment: false });
	} catch {
		// A parser that chokes is no reason to fail the import: the words are still there
		// for a model to read.
		return parse(stripTags(markup));
	}
}

/**
 * A JSON-LD card that lists the ingredients but no method, on a page whose
 * recipe plugin shows the method in its own markup: the steps are read from
 * there rather than opening a recipe with nothing to do (→ `markedUpSteps`).
 */
function withMarkedUpSteps(card: RecipeJsonLd | null, page: HTMLElement): RecipeJsonLd | null {
	if (!card || card.steps.length) return card;
	const { steps, sections } = tidySteps(markedUpSteps(page));
	return { ...card, steps, stepSections: sections };
}

/**
 * A card whose ingredient list names no parts, on a page that shows them in
 * its plugin's markup or in a table per part: the parts are read from there
 * (→ `$lib/utils/recipe-plugins`, plan 44). A card's own headings win.
 */
function withPageSections(card: RecipeJsonLd | null, page: HTMLElement): RecipeJsonLd | null {
	if (!card || card.ingredientSections.some(Boolean)) return card;
	const sections = pageIngredientSections(page, card.ingredientLines);
	return sections ? { ...card, ingredientSections: sections } : card;
}

/**
 * The tags a page's card names — its category, keywords and diet, mapped
 * onto our list (→ plan 41). Null when it names none.
 */
export function cardSuggestion(card: Pick<RecipeJsonLd, 'labels'>): TagSuggestion | null {
	const { tags, diet } = tagsFromLabels(card.labels);
	return tags.length || diet ? { tags, diet } : null;
}

/** The page's photo, downloaded and re-encoded — or null, never an error (→ SPEC §4.7). */
export function importPagePhoto(page: RecipePage): Promise<RecipePrefill['photo']> {
	return page.image ? importPhoto(page.image, page.finalUrl) : Promise.resolve(null);
}

/** Elements whose content is never the recipe: code, chrome, and the page's furniture. */
const NOT_PROSE =
	'script, style, head, nav, header, footer, aside, noscript, svg, template, form, iframe, button, select';

/**
 * A page stripped to the readable text a model extracts from (→ plans 13, 22).
 * Kept as **lines** — headings, paragraphs and list items each on their own —
 * because "Zutaten" above a list reads as a structure, where one run-on
 * paragraph made the model guess where the ingredients ended. Chrome
 * (`nav`/`header`/`footer`/…) and comment sections go first; if the page marks
 * up its content as `<main>` or `<article>` and that holds a real amount of
 * text, only that is kept. Fewer tokens is kinder to a free tier.
 */
export function htmlToReadableText(html: string): string {
	return readableParts(parseMarkup(html)).text;
}

/** Changes `root`: what is no prose is taken out of it. */
function readableParts(root: HTMLElement): { text: string; ogImage: string | null } {
	const ogImage =
		root
			.querySelectorAll('meta')
			.find((meta) => /^og:image(?::url)?$/i.test(meta.getAttribute('property') ?? ''))
			?.getAttribute('content')
			?.trim() || null;

	const dropped = new Set<Node>(root.querySelectorAll(NOT_PROSE));
	for (const element of root.querySelectorAll('[id], [class]')) {
		const names = `${element.id} ${element.getAttribute('class') ?? ''}`.toLowerCase();
		if (/comment|kommentar/.test(names)) dropped.add(element);
	}
	// Per parent and not per element: `remove()` goes through all its siblings each time.
	for (const parent of new Set([...dropped].map((element) => element.parentNode))) {
		if (parent) parent.childNodes = parent.childNodes.filter((child) => !dropped.has(child));
	}

	const content = [root.querySelector('main'), root.querySelector('article')].find(
		(candidate) => candidate && candidate.text.trim().length >= MIN_CONTENT_CHARS
	);

	const text = (content ?? root).structuredText
		.split('\n')
		.map((line) => decodeEntities(line).replace(/\s+/g, ' ').trim())
		.filter(Boolean)
		.join('\n')
		.slice(0, MAX_READABLE_CHARS);

	return { text, ogImage };
}

/** Below this a `<main>` is a wrapper around a hero image, not the page's content. */
const MIN_CONTENT_CHARS = 400;

/** Fetch a recipe page as HTML, or throw the reason it couldn't. */
export async function fetchRecipePage(rawUrl: string): Promise<{ html: string; finalUrl: string }> {
	const { response, finalUrl } = await fetchGuarded(rawUrl, {
		accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
		timeoutMs: PAGE_TIMEOUT_MS
	});

	const contentType = response.headers.get('content-type') ?? '';
	if (!/\btext\/html\b|\bapplication\/xhtml\+xml\b/i.test(contentType)) {
		await discard(response);
		throw new RecipeImportError('not-html');
	}

	const bytes = await readCapped(response, MAX_PAGE_BYTES);
	return { html: decodeHtml(bytes, contentType), finalUrl };
}

/**
 * Decode a page to text honoring the `Content-Type` charset, defaulting to
 * UTF-8. A German recipe site served as ISO-8859-1 / Windows-1252 (still out
 * there, and exactly where umlauts live) would turn `ä ö ü ß` into replacement
 * characters if forced through UTF-8 — so the imported name and ingredients
 * would carry mojibake. An unknown charset label makes `TextDecoder` throw, and
 * we fall back to UTF-8 (which is what JSON-LD is supposed to be anyway).
 */
function decodeHtml(bytes: Buffer, contentType: string): string {
	const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1];
	try {
		return new TextDecoder(charset ?? 'utf-8').decode(bytes);
	} catch {
		return new TextDecoder('utf-8').decode(bytes);
	}
}

/**
 * Download the recipe's photo and push it through the upload pipeline. Every
 * failure — blocked host, too large, not decodable, network — is swallowed to
 * null: a recipe without its picture is a fine import, a failed import over a
 * picture is not (→ SPEC §4.7).
 */
async function importPhoto(candidate: string, baseUrl: string): Promise<RecipePrefill['photo']> {
	try {
		// Resolve against the page it was found on: recipe sites give protocol-
		// relative and root-relative image URLs freely.
		const imageUrl = new URL(candidate, baseUrl).href;
		const { response } = await fetchGuarded(imageUrl, {
			accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
			timeoutMs: IMAGE_TIMEOUT_MS
		});

		const bytes = await readCapped(response, MAX_IMAGE_BYTES);
		const { imagePath, webp } = await storePhotoFromBytes(bytes);

		// The preview is inlined rather than served: the temp file isn't attached to
		// any recipe yet, and the scoped image endpoint (rightly) refuses a file no
		// row owns. The bytes are this user's own download, in this user's own page.
		return { path: imagePath, preview: `data:image/webp;base64,${webp.toString('base64')}` };
	} catch {
		return null;
	}
}

/* ── Guarded fetch ────────────────────────────────────────────────────────── */

type FetchOptions = { accept: string; timeoutMs: number };

/**
 * Fetch `rawUrl`, following redirects **by hand** so every hop's URL is vetted
 * and every hop's address checked as it is connected to — a 302 to
 * `http://169.254.169.254/` (the cloud metadata endpoint) is refused as firmly as
 * the original URL would be. Returns the final, non-redirect response plus the URL
 * it came from (for resolving relative image links).
 */
async function fetchGuarded(
	rawUrl: string,
	options: FetchOptions
): Promise<{ response: Response; finalUrl: string }> {
	let current: URL;
	try {
		current = new URL(rawUrl);
	} catch {
		throw new RecipeImportError('invalid-url');
	}

	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		assertHttp(current);

		let response: Response;
		try {
			response = await request(current, options);
		} catch (cause) {
			if (cause instanceof RecipeImportError) throw cause;
			// No such name, a refused connection, or the timeout firing.
			throw new RecipeImportError('unreachable');
		}

		if (REDIRECT_STATUSES.has(response.status)) {
			const location = response.headers.get('location');
			await discard(response);
			if (!location) throw new RecipeImportError('unreachable');
			try {
				current = new URL(location, current);
			} catch {
				throw new RecipeImportError('blocked');
			}
			continue;
		}

		if (!response.ok) {
			await discard(response);
			throw new RecipeImportError(failureCode(response));
		}

		return { response, finalUrl: current.href };
	}

	// Fell out of the loop still redirecting — a redirect chain or a loop.
	throw new RecipeImportError('unreachable');
}

/**
 * Why a page answered with an error. A site that turns bots away — a 403 from
 * Cloudflare, the 402 "pay per crawl" Dotdash sites (Allrecipes, Serious Eats)
 * answer, a 429, a challenge page — is `refused`: the link is fine and a browser
 * opens it, so "check your connection" would send the person the wrong way.
 * Exported for its tests.
 */
export function failureCode(response: Response): RecipeImportErrorCode {
	if (REFUSING_STATUSES.has(response.status)) return 'refused';
	if (response.headers.has('cf-mitigated')) return 'refused';
	return 'unreachable';
}

const REFUSING_STATUSES = new Set([401, 402, 403, 429]);

function assertHttp(url: URL): void {
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new RecipeImportError('blocked');
	}
}

/**
 * The name lookup of every connection made here: all the addresses a name has, or the
 * refusal if even one is an address the server shouldn't be pointed at. The connection
 * takes its address from this answer and asks nobody again.
 */
const publicLookup: LookupFunction = (hostname, options, done) => {
	dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
		if (error) return done(error, '');
		if (!addresses.length || addresses.some(({ address }) => isBlockedAddress(address))) {
			return done(new RecipeImportError('blocked'), '');
		}
		if (options.all) done(null, addresses);
		else done(null, addresses[0].address, addresses[0].family);
	});
};

/**
 * One GET, no redirect followed. Not `fetch`, which has no way to say how a name is looked
 * up without another dependency. A literal address is never looked up, so it is checked
 * here: that is what makes `http://127.0.0.1/` a refusal which never touches the target.
 */
function request(url: URL, { accept, timeoutMs }: FetchOptions): Promise<Response> {
	// URL keeps IPv6 literals in brackets; the classifier wants them bare.
	const host = url.hostname.replace(/^\[|\]$/g, '');
	if (isIP(host) && isBlockedAddress(host)) throw new RecipeImportError('blocked');

	return new Promise((resolve, reject) => {
		const { get } = url.protocol === 'https:' ? https : http;
		get(
			url,
			{
				lookup: publicLookup,
				// Its own connection: a kept one from elsewhere was opened without this lookup.
				agent: false,
				signal: AbortSignal.timeout(timeoutMs),
				headers: {
					'User-Agent': IMPORT_UA,
					Accept: accept,
					'Accept-Language': 'en,de;q=0.8',
					'Accept-Encoding': 'gzip, deflate, br'
				}
			},
			(message) => {
				try {
					resolve(asResponse(message));
				} catch (cause) {
					// A status no `Response` may have.
					message.destroy();
					reject(cause);
				}
			}
		).on('error', reject);
	});
}

const DECODERS = new Map<string, () => NodeJS.ReadWriteStream>([
	['gzip', createGunzip],
	['x-gzip', createGunzip],
	['deflate', createInflate],
	['br', createBrotliDecompress]
]);

/** The answer the way `fetch` hands it over: unpacked, and read as it arrives. */
function asResponse(message: IncomingMessage): Response {
	const headers = new Headers();
	for (const [name, value] of Object.entries(message.headers)) {
		for (const one of [value ?? []].flat()) headers.append(name, one);
	}

	const decoder = DECODERS.get(headers.get('content-encoding')?.trim().toLowerCase() ?? '');
	// `readCapped` counts what comes out, so a small download can't unpack into a huge one;
	// the size the site declared is the packed one.
	if (decoder) headers.delete('content-length');
	// An error on the way ends the stream it is read from, which is where it is noticed.
	const body = decoder ? pipeline(message, decoder(), () => {}) : message;
	const init = { status: message.statusCode, headers };
	if (message.statusCode === 204 || message.statusCode === 304) {
		message.resume();
		return new Response(null, init);
	}
	return new Response(Readable.toWeb(body as Readable) as ReadableStream, init);
}

/** Read a response body up to `maxBytes`, aborting the download the moment it's exceeded. */
async function readCapped(response: Response, maxBytes: number): Promise<Buffer> {
	const declared = Number(response.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > maxBytes) {
		await discard(response);
		throw new RecipeImportError('too-large');
	}

	if (!response.body) return Buffer.alloc(0);

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;

	for (;;) {
		const { done, value } = await reader.read().catch(() => {
			// The site hung up halfway, took too long, or packed it wrongly.
			throw new RecipeImportError('unreachable');
		});
		if (done) break;
		if (!value) continue;

		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel().catch(() => {});
			throw new RecipeImportError('too-large');
		}
		chunks.push(value);
	}

	return Buffer.concat(chunks);
}

/** Drain-cancel a body we're done with, so the socket isn't left hanging. */
async function discard(response: Response): Promise<void> {
	try {
		await response.body?.cancel();
	} catch {
		// Already consumed or errored — nothing to release.
	}
}
