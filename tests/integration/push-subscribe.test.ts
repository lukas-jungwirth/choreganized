/**
 * Registering a device for notifications (→ `api/push/subscribe`): whose it is,
 * which addresses we agree to send to, and how many one person may have.
 */
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { afterEach, describe, it, vi } from 'vitest';
import { DEVICES_MAX } from '$lib/server/services/push-devices';
import { POST } from '../../src/routes/api/push/subscribe/+server';
import { db, insertUser, tables } from '../helpers/db';
import { outcomeOf, requestAs } from '../helpers/request';

const fcm = (token: string) => `https://fcm.googleapis.com/fcm/send/${token}`;

const subscribe = (userId: string, endpoint: string) =>
	outcomeOf(() =>
		POST(
			requestAs(
				{ userId },
				{ json: { endpoint, keys: { p256dh: 'key', auth: 'auth' } } }
			) as Parameters<typeof POST>[0]
		)
	);

const devicesOf = (userId: string) =>
	db
		.select({ endpoint: tables.pushSubscriptions.endpoint })
		.from(tables.pushSubscriptions)
		.where(eq(tables.pushSubscriptions.userId, userId))
		.all()
		.map((row) => row.endpoint);

describe('registering a device', () => {
	afterEach(() => void vi.restoreAllMocks());

	it('goes to whoever is signed in on it last', async () => {
		const [first, second] = [insertUser('First'), insertUser('Second')];
		const phone = fcm(crypto.randomUUID());
		await subscribe(first, phone);
		await subscribe(second, phone);

		assert.deepEqual(devicesOf(first), []);
		assert.deepEqual(devicesOf(second), [phone]);
	});

	it('refuses an address that is no push service, and notes only its host', async () => {
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const userId = insertUser();
		const answer = await subscribe(userId, 'https://push.example.com/secret-token');

		assert.deepEqual(answer, { kind: 'error', status: 400 });
		assert.deepEqual(devicesOf(userId), []);
		const said = warned.mock.calls.flat().join(' ');
		assert.match(said, /push\.example\.com/);
		assert.doesNotMatch(said, /secret-token/);
	});

	it(`keeps the newest ${DEVICES_MAX} of one person, and leaves everybody else's alone`, async () => {
		const [collector, other] = [insertUser(), insertUser()];
		await subscribe(other, fcm('other'));
		const all = Array.from({ length: DEVICES_MAX + 2 }, (_, index) => fcm(`device-${index}`));
		for (const endpoint of all) await subscribe(collector, endpoint);

		assert.deepEqual(devicesOf(collector).sort(), all.slice(2).sort());
		assert.deepEqual(devicesOf(other), [fcm('other')]);

		// The oldest, opened again: it is the one in somebody's hand, so it stays.
		await subscribe(collector, all[2]);
		assert.ok(devicesOf(collector).includes(all[2]));
		assert.equal(devicesOf(collector).length, DEVICES_MAX);
	});
});
