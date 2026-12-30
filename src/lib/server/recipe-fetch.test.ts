/**
 * Fetching a page somebody typed the address of, over real connections (→ DECISIONS
 * #393). Names are answered here instead of by DNS, and the "public" sites are servers on
 * this machine, so nothing leaves it.
 */
import assert from 'node:assert/strict';
import dns from 'node:dns';
import { createServer, type RequestListener } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib';
import { afterEach, describe, it, vi } from 'vitest';
import { isBlockedAddress } from './public-address';
import { fetchRecipePage, RecipeImportError } from './recipe-import';

/** This machine plays the public site here. Every other address is judged as ever. */
const PUBLIC = '127.0.0.1';
const INSIDE = '10.0.0.7';
vi.mock('./public-address', async (original) => {
	const real = await original<typeof import('./public-address')>();
	return { isBlockedAddress: (ip: string) => ip !== '127.0.0.1' && real.isBlockedAddress(ip) };
});

const open: ReturnType<typeof createServer>[] = [];

/** A server on this machine, and its port. */
async function serve(answer: RequestListener): Promise<{ port: number; requests: string[] }> {
	const requests: string[] = [];
	const server = createServer((request, response) => {
		requests.push(`${request.headers.host}${request.url}`);
		answer(request, response);
	});
	open.push(server);
	await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
	return { port: (server.address() as { port: number }).port, requests };
}

/** What every name resolves to: the first answer the first time, and so on. */
function resolveTo(...answers: (string | string[])[]) {
	let asked = 0;
	const next = () =>
		[answers[Math.min(asked++, answers.length - 1)]]
			.flat()
			.map((address) => ({ address, family: 4 }));
	const lookup = vi.spyOn(dns, 'lookup').mockImplementation(((
		_name: string,
		options: { all?: boolean },
		done: (error: null, address: unknown, family?: number) => void
	) => {
		const found = next();
		if (options.all) done(null, found);
		else done(null, found[0].address, found[0].family);
	}) as unknown as typeof dns.lookup);
	vi.spyOn(dns.promises, 'lookup').mockImplementation((async () =>
		next()) as unknown as typeof dns.promises.lookup);
	syncBuiltinESMExports();
	return lookup;
}

const html: RequestListener = (_request, response) => {
	response.setHeader('content-type', 'text/html');
	response.end('<h1>Curry</h1>');
};

const failsWith = (code: string) => (error: unknown) =>
	error instanceof RecipeImportError && error.code === code;

afterEach(() => {
	vi.restoreAllMocks();
	syncBuiltinESMExports();
	for (const server of open.splice(0)) {
		server.closeAllConnections();
		server.close();
	}
});

describe('fetchRecipePage', () => {
	it('connects to the address it checked, whatever the name says a moment later', async () => {
		const site = await serve(html);
		const lookup = resolveTo(PUBLIC, INSIDE);
		const page = await fetchRecipePage(`http://recipes.test:${site.port}/curry`);
		assert.equal(page.html, '<h1>Curry</h1>');
		assert.deepEqual(site.requests, [`recipes.test:${site.port}/curry`]);
		assert.equal(lookup.mock.calls.length, 1, 'a second lookup is a second chance');
	});

	it('refuses a name that leads inside, also when only one of its addresses does', async () => {
		assert.ok(isBlockedAddress(INSIDE));
		resolveTo(INSIDE);
		await assert.rejects(fetchRecipePage('http://inside.test/'), failsWith('blocked'));
		resolveTo([PUBLIC, INSIDE]);
		await assert.rejects(fetchRecipePage('http://both.test/'), failsWith('blocked'));
	});

	it('checks every hop: a public page can’t send it inside', async () => {
		const targets = ['http://inside.test/', `http://${INSIDE}/`, 'http://[::1]/', 'file:///etc'];
		const site = await serve((request, response) => {
			response.writeHead(302, { location: targets[Number(request.url?.slice(1))] }).end();
		});
		for (const [at, target] of targets.entries()) {
			resolveTo(PUBLIC, INSIDE);
			await assert.rejects(
				fetchRecipePage(`http://recipes.test:${site.port}/${at}`),
				failsWith('blocked'),
				target
			);
		}
	});

	it('follows a redirect to where the page is', async () => {
		const site = await serve((request, response) => {
			if (request.url === '/old') response.writeHead(301, { location: '/new' }).end('moved');
			else html(request, response);
		});
		resolveTo(PUBLIC);
		const { finalUrl } = await fetchRecipePage(`http://recipes.test:${site.port}/old`);
		assert.equal(finalUrl, `http://recipes.test:${site.port}/new`);
	});

	it('unpacks a packed page, in the charset it says it is in', async () => {
		const pack = { gzip: gzipSync, br: brotliCompressSync, deflate: deflateSync };
		for (const [encoding, compress] of Object.entries(pack)) {
			const site = await serve((_request, response) => {
				response.writeHead(200, {
					'content-type': 'text/html; charset=iso-8859-1',
					'content-encoding': encoding
				});
				response.end(compress(Buffer.from('<h1>Knödel</h1>', 'latin1')));
			});
			resolveTo(PUBLIC);
			const { html } = await fetchRecipePage(`http://recipes.test:${site.port}/`);
			assert.equal(html, '<h1>Knödel</h1>', encoding);
		}
	});

	it('stops at the size cap, and counts what a small download unpacks into', async () => {
		const big = Buffer.alloc(8 * 1024 * 1024, 'x');
		const site = await serve((request, response) => {
			const packed = request.url === '/packed';
			response.writeHead(200, {
				'content-type': 'text/html',
				...(packed && { 'content-encoding': 'gzip' })
			});
			response.end(packed ? gzipSync(big) : big);
		});
		resolveTo(PUBLIC);
		for (const path of ['plain', 'packed']) {
			await assert.rejects(
				fetchRecipePage(`http://recipes.test:${site.port}/${path}`),
				failsWith('too-large'),
				path
			);
		}
	});

	it('reports a page that breaks off, or isn’t packed the way it says', async () => {
		const site = await serve((request, response) => {
			response.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
			if (request.url === '/broken') response.end('<h1>Curry</h1>');
			else response.write(gzipSync('<h1>Curry</h1>').subarray(0, 12), () => response.destroy());
		});
		resolveTo(PUBLIC);
		for (const path of ['broken', 'cut-off']) {
			await assert.rejects(
				fetchRecipePage(`http://recipes.test:${site.port}/${path}`),
				failsWith('unreachable'),
				path
			);
		}
	});

	it('gives up on a page that never finishes', async () => {
		const timeout = AbortSignal.timeout.bind(AbortSignal);
		vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(200));
		const site = await serve((_request, response) => {
			response.writeHead(200, { 'content-type': 'text/html' });
			response.write('<h1>Cur');
		});
		resolveTo(PUBLIC);
		await assert.rejects(
			fetchRecipePage(`http://recipes.test:${site.port}/`),
			failsWith('unreachable')
		);
	});

	it('reports a site that isn’t there, one that hangs up, and one that refuses', async () => {
		const site = await serve((request, response) => {
			if (request.url === '/refuses') response.writeHead(403).end();
			else if (request.url === '/odd') response.writeHead(999).end();
			else request.socket.destroy();
		});
		resolveTo(PUBLIC);
		const at = (path: string) => fetchRecipePage(`http://recipes.test:${site.port}/${path}`);
		await assert.rejects(at('hangs-up'), failsWith('unreachable'));
		await assert.rejects(at('odd'), failsWith('unreachable'));
		await assert.rejects(at('refuses'), failsWith('refused'));
		await assert.rejects(fetchRecipePage('http://recipes.test:1/'), failsWith('unreachable'));
	});
});
