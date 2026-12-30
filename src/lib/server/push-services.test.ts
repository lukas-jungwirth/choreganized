/** Which addresses a device may hand us to send to (→ `push-services.ts`, DECISIONS #383). */
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { isPushEndpoint } from './push-services.ts';

describe('isPushEndpoint', () => {
	it('takes what the browsers hand out', () => {
		for (const endpoint of [
			'https://fcm.googleapis.com/fcm/send/dEf:APA91bE-x_y',
			'https://fcm.googleapis.com/wp/dEf:APA91bE-x_y',
			'https://jmt17.google.com/fcm/send/dEf:APA91bE-x_y',
			'https://updates.push.services.mozilla.com/wpush/v2/gAAAAABk',
			'https://web.push.apple.com/QHq-x_y',
			'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2fa%3d'
		]) {
			assert.equal(isPushEndpoint(endpoint), true, endpoint);
		}
	});

	it('takes nothing else, however it is dressed up', () => {
		for (const endpoint of [
			'https://10.0.0.1:8443/admin',
			'https://localhost/x',
			'https://example.com/fcm.googleapis.com',
			'https://fcm.googleapis.com.example.com/x',
			'https://evilpush.apple.com/x',
			'https://push.apple.com/x',
			'https://fcm.googleapis.com./x',
			'https://fcm.googleapis.com@example.com/x',
			'https://user:pw@fcm.googleapis.com/x',
			'https://fcm.googleapis.com:8443/x',
			'https://fcm.googleapis.com:443/x',
			'http://fcm.googleapis.com/x',
			// Two parsers can read these two ways, and web-push has its own.
			'https://fcm.googleapis.com\\@example.com/x',
			' https://fcm.googleapis.com/x',
			'https:/fcm.googleapis.com/x',
			'https://FCM.googleapis.com/x',
			'not a url'
		]) {
			assert.equal(isPushEndpoint(endpoint), false, endpoint);
		}
	});
});
