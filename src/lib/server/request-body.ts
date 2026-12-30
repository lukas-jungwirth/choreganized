/**
 * How much of a request's body the server takes in (→ DECISIONS #396). Read here once,
 * by `hooks.server.ts`, before anything parses it: a parser has the whole body in
 * memory, often several times over, before any check of ours sees a field.
 *
 * `BODY_SIZE_LIMIT` (20 MB) stays the adapter's ceiling for everything. Only a recipe's
 * photos come near it.
 */
import { building } from '$app/environment';

const KB = 1024;
const MB = 1024 * KB;

/** An address and a code. */
export const AUTH_BODY_MAX = 16 * KB;
/** Any form without photos; the largest, a shared list's ticks, is a fifth of it. */
const FORM_BODY_MAX = 1 * MB;
/** Three photos, or one at its limit (→ `uploads.ts`), under the adapter's ceiling. */
const PHOTO_BODY_MAX = 20 * MB;

/** Bodies being read or worked on, all people together: ten full photo forms. */
const IN_FLIGHT_MAX = 200 * MB;
let inFlight = 0;

export function bodyMax(pathname: string): number {
	return pathname.startsWith('/cooking/recipes/') ? PHOTO_BODY_MAX : FORM_BODY_MAX;
}

/** 413: more than this address takes. 503: too much from everybody together. */
export type RefusedBody = { status: 413 | 503 };

/** The same request with its body read, and `done` for when nobody needs it any more. */
export async function takeBody(
	request: Request,
	max: number
): Promise<{ request: Request; done: () => void } | RefusedBody> {
	if (!request.body || building) return { request, done: () => {} };
	// Said up front, it isn't read at all.
	if (Number(request.headers.get('content-length') ?? '0') > max) return { status: 413 };

	const chunks: Uint8Array[] = [];
	let size = 0;
	const done = () => {
		inFlight -= size;
		size = 0;
	};
	const reader = request.body.getReader();
	try {
		for (;;) {
			const { value, done: end } = await reader.read();
			if (end) break;
			chunks.push(value);
			size += value.byteLength;
			inFlight += value.byteLength;
			if (size <= max && inFlight <= IN_FLIGHT_MAX) continue;
			const status = size > max ? 413 : 503;
			done();
			void reader.cancel().catch(() => {});
			return { status };
		}
	} catch (cause) {
		// The phone went away in the middle of it.
		done();
		throw cause;
	}
	return { request: new Request(request, { body: Buffer.concat(chunks) }), done };
}
