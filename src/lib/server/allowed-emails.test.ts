/**
 * The deploy's sign-in list (→ allowed-emails.ts). No list is everybody, the
 * opposite of `ADMIN_EMAILS`; a broken one is nobody.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { isAllowedBy, isListed } from './allowed-emails';

describe('isListed', () => {
	it('lets everybody in while the list is unset or blank', () => {
		assert.equal(isListed('someone@example.test', undefined), true);
		assert.equal(isListed('someone@example.test', ''), true);
		assert.equal(isListed('someone@example.test', '  '), true);
	});

	it('lets in only who is on it, whatever the case and the spaces', () => {
		const list = ' Lukas@Example.test , second@example.test';
		assert.equal(isListed('lukas@example.test', list), true);
		assert.equal(isListed('SECOND@example.test ', list), true);
		assert.equal(isListed('third@example.test', list), false);
	});

	it('takes whole addresses, not parts of them', () => {
		assert.equal(isListed('kas@example.test', 'lukas@example.test'), false);
		assert.equal(isListed('lukas@example.test.evil.test', 'lukas@example.test'), false);
	});

	it('lets nobody in when what is set is no address', () => {
		assert.equal(isListed('someone@example.test', ' , '), false);
	});
});

describe('isAllowedBy', () => {
	const LIST = 'lukas@example.test';
	const lukas = { email: 'lukas@example.test', emailVerified: true };

	it('takes an address on the list only once it is verified', () => {
		assert.equal(isAllowedBy(lukas, LIST, false), true);
		assert.equal(isAllowedBy({ ...lukas, emailVerified: false }, LIST, false), false);
		assert.equal(isAllowedBy({ email: lukas.email }, LIST, false), false);
		assert.equal(isAllowedBy({ ...lukas, email: 'third@example.test' }, LIST, false), false);
	});

	it('trusts an unverified one in E2E mode, but still asks the list', () => {
		assert.equal(isAllowedBy({ ...lukas, emailVerified: false }, LIST, true), true);
		assert.equal(isAllowedBy({ email: 'third@example.test' }, LIST, true), false);
	});

	it('asks nothing while there is no list', () => {
		assert.equal(isAllowedBy({ ...lukas, emailVerified: false }, undefined, false), true);
	});
});
