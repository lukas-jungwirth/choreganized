/**
 * The deploy's sign-in list (→ allowed-emails.ts). No list is everybody, the
 * opposite of `ADMIN_EMAILS`; a broken one is nobody.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { isAllowedBy } from './allowed-emails';

describe('isAllowedBy', () => {
	it('lets everybody in while the list is unset or blank', () => {
		assert.equal(isAllowedBy('someone@example.test', undefined), true);
		assert.equal(isAllowedBy('someone@example.test', ''), true);
		assert.equal(isAllowedBy('someone@example.test', '  '), true);
	});

	it('lets in only who is on it, whatever the case and the spaces', () => {
		const list = ' Lukas@Example.test , second@example.test';
		assert.equal(isAllowedBy('lukas@example.test', list), true);
		assert.equal(isAllowedBy('SECOND@example.test ', list), true);
		assert.equal(isAllowedBy('third@example.test', list), false);
	});

	it('takes whole addresses, not parts of them', () => {
		assert.equal(isAllowedBy('kas@example.test', 'lukas@example.test'), false);
		assert.equal(isAllowedBy('lukas@example.test.evil.test', 'lukas@example.test'), false);
	});

	it('lets nobody in when what is set is no address', () => {
		assert.equal(isAllowedBy('someone@example.test', ' , '), false);
	});
});
