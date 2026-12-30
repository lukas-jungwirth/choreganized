import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import {
	addressGroups,
	CLIENT_ADDRESS_HEADER,
	clientAddress,
	stampClientAddress
} from './client-address';

const missing = () => {
	throw new Error('Address header was specified but is absent from request');
};
const event = (getClientAddress: () => string, socket?: string) =>
	({
		getClientAddress,
		platform: socket && { req: { socket: { remoteAddress: socket } } }
	}) as Pick<RequestEvent, 'getClientAddress' | 'platform'>;

describe('clientAddress', () => {
	it('is what the proxy says, a v4 address in its short form', () => {
		assert.equal(clientAddress(event(() => '203.0.113.7')), '203.0.113.7');
		assert.equal(clientAddress(event(() => '::ffff:203.0.113.7')), '203.0.113.7');
		assert.equal(clientAddress(event(() => '2001:db8::1')), '2001:db8::1');
	});

	it('is the connection’s when the header is missing or nonsense, else nobody’s', () => {
		assert.equal(clientAddress(event(missing, '::ffff:172.18.0.2')), '172.18.0.2');
		assert.equal(clientAddress(event(() => 'unknown', '172.18.0.2')), '172.18.0.2');
		assert.equal(clientAddress(event(missing)), null);
	});
});

describe('stampClientAddress', () => {
	it('replaces what the client wrote itself, also when nothing is known', () => {
		const stamped = (getClientAddress: () => string) => {
			const request = new Request('http://localhost/', {
				headers: { [CLIENT_ADDRESS_HEADER]: '1.2.3.4' }
			});
			stampClientAddress({ ...event(getClientAddress), request } as RequestEvent);
			return request.headers.get(CLIENT_ADDRESS_HEADER);
		};
		assert.equal(
			stamped(() => '203.0.113.7'),
			'203.0.113.7'
		);
		assert.equal(stamped(missing), null);
	});
});

describe('addressGroups', () => {
	it('takes an IPv6 /64 for one home, however its addresses are written', () => {
		const one = addressGroups('2001:db8:1:2::1');
		assert.deepEqual(addressGroups('2001:0DB8:0001:0002:ffff:ffff:ffff:ffff'), one);
		const next = addressGroups('2001:db8:1:3::1');
		assert.notEqual(next.home, one.home);
		assert.equal(next.site, one.site);
		assert.notEqual(addressGroups('2001:db8:2:2::1').site, one.site);
	});

	it('leaves an IPv4 address alone', () => {
		assert.deepEqual(addressGroups('203.0.113.7'), { home: '203.0.113.7', site: null });
	});
});
