/**
 * Recipe photos on disk (→ SPEC §4.4, docs/ARCHITECTURE.md "Deployment").
 *
 * Three rules hold this together:
 *
 * 1. **Nothing is stored as uploaded.** Every image goes through sharp and comes
 *    out a ≤1200px WebP — a 12 MP phone photo is ~4 MB of JPEG and ~90 KB of
 *    WebP at the size a 390px screen actually shows, and re-encoding also
 *    strips EXIF (including where the picture was taken) as a side effect.
 * 2. **The filename carries a random token**, so replacing a photo changes its
 *    URL. Same-path replacement would leave every phone that ever loaded the
 *    old one showing it, and would make caching a choice between stale images
 *    and no caching at all.
 * 3. **`imagePath` is the only key.** Files are never listed or globbed; the
 *    serving endpoint looks the path up in `recipes` scoped by household, so a
 *    path this app didn't write is a path nobody can read (→ SPEC §8).
 *
 * The database calls are synchronous (better-sqlite3), so the filesystem helpers
 * that services call are too — they move a handful of kilobytes on local disk.
 * Only the sharp pipeline, which is genuinely worth awaiting, is async.
 */
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { env } from '$env/dynamic/private';
import sharp from 'sharp';
import type { Messages } from '$lib/i18n';

/** The longest edge a stored photo keeps — the design's hero is 290px tall. */
const IMAGE_MAX_PX = 1200;

/**
 * Bigger than any phone photo; past this we don't even decode it. The server in
 * front has to allow at least this much too — adapter-node's `BODY_SIZE_LIMIT`
 * defaults to 512K and answers 413 long before this check
 * (→ docs/ARCHITECTURE.md "Deployment").
 */
const UPLOAD_MAX_BYTES = 15 * 1024 * 1024;

/** Past any photo a phone takes by itself (50 megapixels), short of a decompression bomb. */
const MAX_PIXELS = 70_000_000;
/** The slowest honest photo takes a second or two. */
const MAX_SECONDS = 10;

/**
 * Only formats that are pixels. An SVG is a program: 4 KB of filters took 12 seconds to
 * draw, on the threads every other request reads its files with (→ DECISIONS #397).
 */
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
	operation: [
		'VipsForeignLoadJpeg',
		'VipsForeignLoadPng',
		'VipsForeignLoadWebp',
		'VipsForeignLoadNsgif',
		'VipsForeignLoadHeif'
	]
});

/** Two at a time leaves half of Node's four worker threads to everybody else. */
const AT_ONCE = 2;
let working = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
	if (working >= AT_ONCE) await new Promise<void>((next) => waiting.push(next));
	else working++;
	try {
		return await work();
	} finally {
		// The place goes to the next in line, or is free.
		const next = waiting.shift();
		if (next) next();
		else working--;
	}
}

/** Everything under here is a recipe photo; the subfolder keeps room for more. */
const RECIPES_DIR = 'recipes';

/** Why an upload was refused. The words live in `$lib/i18n` (`errors.photo`). */
export type UploadErrorCode =
	'too-large' | 'not-an-image' | 'unreadable' | 'store-failed' | 'disk-failed';

/**
 * A rejected upload. It carries a *code*, not a sentence: the person who picked
 * the file reads it, and this module has no idea which language they read in.
 */
export class UploadError extends Error {
	constructor(readonly code: UploadErrorCode) {
		super(code);
		this.name = 'UploadError';
	}
}

/** What an action sends back with its 400 — ours by code, anything else generic. */
export function uploadErrorMessage(cause: unknown, m: Messages): string {
	if (!(cause instanceof UploadError)) return m.errors.photo.notSaved;

	switch (cause.code) {
		case 'too-large':
			return m.errors.photo.tooLarge(Math.round(UPLOAD_MAX_BYTES / 1024 / 1024));
		case 'not-an-image':
			return m.errors.photo.notAnImage;
		case 'unreadable':
			return m.errors.photo.unreadable;
		case 'store-failed':
			return m.errors.photo.storeFailed;
		case 'disk-failed':
			return m.errors.photo.diskFailed;
	}
}

/** Resolved per call: `$env/dynamic/private` is empty while the app is building. */
function uploadsRoot(): string {
	return resolve(env.UPLOADS_DIR ?? './data/uploads');
}

/**
 * The absolute path of a stored file, or `null` if the relative path tries to
 * leave the uploads directory or isn't in its one normal form. Who owns a photo
 * is an exact match on `imagePath`, so `recipes//x.webp` must not reach the file
 * that `recipes/x.webp` names (→ DECISIONS #110).
 */
function resolveUpload(relativePath: string): string | null {
	if (!relativePath || relativePath.includes('\0')) return null;

	const root = uploadsRoot();
	const target = resolve(root, relativePath);

	return target.startsWith(root + sep) && relative(root, target) === relativePath ? target : null;
}

/**
 * Validate and re-encode an uploaded photo, without touching the disk. Split
 * from storing it so an action can reject a bad file **before** it writes
 * anything else: everything that can go wrong with the picture goes wrong here,
 * where the answer is still "try another photo" rather than a half-saved recipe.
 * The AI photo import (→ SPEC §4.7) sends up to three to the model this way and
 * keeps at most one.
 */
export async function reencodeUpload(file: File): Promise<Buffer> {
	if (file.size > UPLOAD_MAX_BYTES) {
		throw new UploadError('too-large');
	}
	if (file.type && !file.type.startsWith('image/')) {
		throw new UploadError('not-an-image');
	}

	return reencode(Buffer.from(await file.arrayBuffer()));
}

/**
 * The sharp half of processing, on raw bytes — shared by a picked file and a
 * photo downloaded during recipe import (→ `server/recipe-import.ts`). sharp is
 * also the format check: bytes it can't decode throw `unreadable`, which is the
 * only image validation a downloaded file gets (a remote server's content-type
 * is not to be trusted).
 */
async function reencode(input: Buffer): Promise<Buffer> {
	try {
		return await inTurn(() => shrink(input));
	} catch {
		throw new UploadError('unreadable');
	}
}

function shrink(input: Buffer): Promise<Buffer> {
	return (
		sharp(input, { limitInputPixels: MAX_PIXELS })
			.timeout({ seconds: MAX_SECONDS })
			// Phone cameras store the orientation in EXIF rather than in the
			// pixels; without this a portrait photo arrives on its side.
			.rotate()
			.resize({
				width: IMAGE_MAX_PX,
				height: IMAGE_MAX_PX,
				fit: 'inside',
				withoutEnlargement: true
			})
			.webp({ quality: 80 })
			.toBuffer()
	);
}

/** Write processed WebP bytes and hand back the path to store in `imagePath`. */
export function storeRecipePhoto(data: Buffer): string {
	return writeUpload(newImagePath(), data);
}

/**
 * The whole photo half of a recipe form: the picked file, validated, re-encoded
 * and on disk — or `null` when no file was picked. Throws `UploadError` for
 * everything the person choosing the file can do something about.
 *
 * The order matters: nothing is written until the image has been read, so a
 * rejected photo leaves no litter.
 */
export async function storePhotoFromForm(form: FormData, field = 'photo'): Promise<string | null> {
	const photo = form.get(field);
	// An empty file input still posts a File — with no bytes in it.
	if (!(photo instanceof File) || photo.size === 0) return null;

	return storeRecipePhoto(await reencodeUpload(photo));
}

/**
 * A photo downloaded from a URL (recipe import, → `server/recipe-import.ts`),
 * validated and re-encoded exactly like a picked file and stored — handed back
 * with its processed bytes so the importer can *preview* the real photo without
 * serving a not-yet-attached file over HTTP (a data URL, → plan 12).
 *
 * Throws `UploadError` — `too-large` past the cap, `unreadable` if sharp can't
 * decode it — which the import flow catches and treats as "no photo", since a
 * missing picture is a non-fatal import (→ SPEC §4.7).
 */
export async function storePhotoFromBytes(
	input: Buffer
): Promise<{ imagePath: string; webp: Buffer }> {
	if (input.byteLength > UPLOAD_MAX_BYTES) throw new UploadError('too-large');

	const webp = await reencode(input);
	return { imagePath: storeRecipePhoto(webp), webp };
}

/**
 * Whether a stored path resolves under the uploads root and its file is present
 * — the disk half of vetting a photo path a form handed back before attaching it
 * (→ `services/recipes.ts` `claimImportedPhoto`, plan 12).
 */
export function uploadExists(relativePath: string): boolean {
	const absolute = resolveUpload(relativePath);
	return absolute ? existsSync(absolute) : false;
}

/**
 * A copy of an existing photo for a duplicated recipe — the two rows own
 * separate files from the start, so deleting either can't blank the other.
 * Returns `null` when the source has gone missing, which is a duplicate without
 * a photo rather than a failed duplicate.
 */
export function copyImage(sourcePath: string): string | null {
	const source = resolveUpload(sourcePath);
	if (!source) return null;

	const target = newImagePath();
	const absolute = resolveUpload(target);
	if (!absolute) return null;

	try {
		mkdirSync(dirname(absolute), { recursive: true });
		copyFileSync(source, absolute);
		return target;
	} catch {
		return null;
	}
}

/** Removes a stored file. A path that's already gone is a success, not an error. */
export function deleteUpload(relativePath: string | null): void {
	const absolute = relativePath && resolveUpload(relativePath);
	if (!absolute) return;
	rmSync(absolute, { force: true });
}

/** The bytes behind a stored path, or `null` if the file is gone. */
export async function readUpload(relativePath: string): Promise<Buffer | null> {
	const absolute = resolveUpload(relativePath);
	if (!absolute) return null;

	try {
		return await readFile(absolute);
	} catch {
		return null;
	}
}

/** `image/webp` for what we write; the extension for anything older. */
export function uploadContentType(relativePath: string): string {
	const types: Record<string, string> = {
		'.webp': 'image/webp',
		'.jpg': 'image/jpeg',
		'.jpeg': 'image/jpeg',
		'.png': 'image/png'
	};

	return types[extname(relativePath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * `recipes/{uuid}.webp` — see rule 2 at the top of this file. Nothing about the
 * recipe is encoded in it on purpose: a file that can be written *before* its
 * row exists is a file no failed insert can leave half-referenced.
 */
function newImagePath(): string {
	return join(RECIPES_DIR, `${crypto.randomUUID()}.webp`);
}

/**
 * Whether this is a name `newImagePath` could have written: what a path from a
 * form has to be before it is taken for a photo. Rows may hold older names.
 */
export function isStoredPhotoPath(path: string): boolean {
	return /^recipes\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$/.test(path);
}

function writeUpload(relativePath: string, data: Buffer): string {
	const absolute = resolveUpload(relativePath);
	if (!absolute) throw new UploadError('store-failed');

	try {
		mkdirSync(dirname(absolute), { recursive: true });
		writeFileSync(absolute, data);
	} catch {
		// A full or read-only volume, which the person picking a photo can do
		// nothing about — but silently saving a recipe without its photo would be
		// worse than saying so.
		throw new UploadError('disk-failed');
	}

	return relativePath;
}

/**
 * Delete recipe photos on disk that no recipe row points at and that are older
 * than `olderThanMs` — the abandoned temp files a recipe import leaves when the
 * editor it prefilled is cancelled or closed before Save (→ plan 12, run nightly
 * from `cron.ts`). `referenced` is every still-used `imagePath`
 * (→ `services/recipes.ts` `allReferencedImagePaths`).
 *
 * This is the one place the uploads directory is *listed*, and it is maintenance
 * only: serving still goes through the per-household database lookup (rule 3 at
 * the top of this file), so reading a photo still requires owning its row — the
 * filesystem layout is never part of that security argument. The age floor keeps
 * a photo a still-open import editor is about to attach from being swept out from
 * under it.
 */
export function sweepUnreferencedRecipePhotos(
	referenced: Set<string>,
	olderThanMs: number,
	now = Date.now()
): number {
	const dir = resolve(uploadsRoot(), RECIPES_DIR);

	let entries: string[];
	try {
		entries = readdirSync(dir);
	} catch {
		// No uploads yet, or the volume isn't mounted — nothing to sweep.
		return 0;
	}

	let removed = 0;
	for (const entry of entries) {
		const relativePath = join(RECIPES_DIR, entry);
		if (referenced.has(relativePath)) continue;

		const absolute = join(dir, entry);
		try {
			const stat = statSync(absolute);
			if (!stat.isFile()) continue;
			if (now - stat.mtimeMs < olderThanMs) continue;

			rmSync(absolute, { force: true });
			removed++;
		} catch {
			// Raced away between the listing and the stat/remove — already gone.
		}
	}

	return removed;
}
