/**
 * Which devices a notification really goes out to (→ `server/push.ts`), with
 * web-push itself replaced: nothing here leaves the machine.
 */
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { afterEach, describe, it, vi } from 'vitest';
import { hasDevice, sendToUser, type PayloadFor } from '$lib/server/push';
import { db, insertUser, tables } from '../helpers/db';

const { calls, list } = vi.hoisted(() => ({
	calls: [] as string[],
	list: { emails: undefined as string | undefined }
}));

vi.mock('$env/dynamic/public', () => ({ env: { PUBLIC_VAPID_PUBLIC_KEY: 'public' } }));
vi.mock('$env/dynamic/private', async (original) => {
	const { env } = await original<typeof import('$env/dynamic/private')>();
	return {
		env: {
			...env,
			VAPID_PRIVATE_KEY: 'private',
			get ALLOWED_EMAILS() {
				return list.emails;
			}
		}
	};
});
vi.mock('web-push', () => ({
	default: {
		setVapidDetails: () => {},
		sendNotification: async ({ endpoint }: { endpoint: string }) => void calls.push(endpoint)
	}
}));

const payload: PayloadFor = () => ({ title: 'Hello', tag: 'test', url: '/home' });

function deviceAt(userId: string, endpoint: string): string {
	db.insert(tables.pushSubscriptions).values({ userId, endpoint, p256dh: 'k', auth: 'a' }).run();
	return endpoint;
}

const devicesOf = (userId: string) =>
	db
		.select({ endpoint: tables.pushSubscriptions.endpoint })
		.from(tables.pushSubscriptions)
		.where(eq(tables.pushSubscriptions.userId, userId))
		.all()
		.map((row) => row.endpoint);

describe('sending', () => {
	afterEach(() => {
		calls.length = 0;
		list.emails = undefined;
		vi.restoreAllMocks();
	});

	it('drops a device from before the list of push services instead of calling it', async () => {
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const userId = insertUser();
		const phone = deviceAt(userId, 'https://fcm.googleapis.com/fcm/send/phone');
		deviceAt(userId, 'https://10.0.0.1:8443/secret-path');

		assert.equal(await sendToUser(userId, payload), 1);
		assert.deepEqual(calls, [phone]);
		assert.deepEqual(devicesOf(userId), [phone]);

		const said = warned.mock.calls.flat().join(' ');
		assert.match(said, /10\.0\.0\.1:8443/);
		assert.doesNotMatch(said, /secret-path/);
	});

	it('leaves out somebody taken off the sign-in list, and remembers their phone', async () => {
		const userId = insertUser();
		db.update(tables.user).set({ emailVerified: true }).where(eq(tables.user.id, userId)).run();
		const { email } = db.select().from(tables.user).where(eq(tables.user.id, userId)).get()!;
		const phone = deviceAt(userId, 'https://fcm.googleapis.com/fcm/send/former');

		list.emails = 'somebody-else@example.test';
		assert.equal(await sendToUser(userId, payload), 0);
		assert.equal(hasDevice(userId), false);
		assert.deepEqual(calls, []);

		list.emails = email;
		assert.equal(await sendToUser(userId, payload), 1);
		assert.equal(hasDevice(userId), true);
		assert.deepEqual(calls, [phone]);
	});
});
