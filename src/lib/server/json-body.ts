/**
 * The JSON body of the few endpoints a form can't be (→ DECISIONS #20). What it
 * holds is unchecked; a body that isn't JSON, or too much of it, is an error in
 * the caller's language.
 */
import { error } from '@sveltejs/kit';
import type { Messages } from '$lib/i18n';

export async function readJsonBody(
	request: Request,
	maxBytes: number,
	m: Messages
): Promise<unknown> {
	// Said up front, it isn't read at all. A chunked body names no length, so
	// what arrived is measured too; the adapter's `BODY_SIZE_LIMIT` caps that.
	if (Number(request.headers.get('content-length') ?? '0') > maxBytes) {
		error(413, m.errors.bodyTooLarge);
	}
	const text = await request.text();
	if (Buffer.byteLength(text) > maxBytes) error(413, m.errors.bodyTooLarge);

	try {
		return JSON.parse(text);
	} catch {
		error(400, m.errors.expectedJson);
	}
}
