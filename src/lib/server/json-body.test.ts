import assert from 'node:assert/strict';
import { it } from 'vitest';
import { catalog } from '$lib/i18n';
import { readJsonBody } from './json-body';

const m = catalog('de');
const read = (body: BodyInit, headers = {}) =>
	readJsonBody(
		new Request('http://localhost/', { method: 'POST', body, headers, duplex: 'half' } as object),
		20,
		m
	);

it('reads JSON, and refuses in the reader’s language', async () => {
	assert.deepEqual(await read('{"a":1}'), { a: 1 });
	await assert.rejects(read('{"a"'), { status: 400, body: { message: m.errors.expectedJson } });
	await assert.rejects(read('"' + 'x'.repeat(30) + '"', { 'content-length': '32' }), {
		status: 413,
		body: { message: m.errors.bodyTooLarge }
	});
});

it('measures a body that names no length', async () => {
	const chunked = new Blob(['"' + 'ä'.repeat(15) + '"']).stream();
	await assert.rejects(read(chunked), { status: 413 });
});
