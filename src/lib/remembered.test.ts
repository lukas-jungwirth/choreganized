import assert from 'node:assert/strict';
import { afterEach, describe, it, vi } from 'vitest';
import { dismiss, isDismissed, type Dismissible } from './remembered';

const ALL: Record<Dismissible, string> = {
	install: 'choreganized.install-prompt-dismissed',
	push: 'choreganized.push-prompt-dismissed',
	timerWarning: 'choreganized.timer-warning-dismissed',
	guestApp: 'choreganized.guest-app-card-dismissed'
};

describe('what was waved away for good', () => {
	afterEach(() => vi.unstubAllGlobals());

	/** Phones hold these strings already: a new name brings every dismissed card back. */
	it('is kept on the device, one by one, under the names phones already hold', () => {
		const kept = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => kept.set(key, value)
		});

		for (const [what, key] of Object.entries(ALL) as [Dismissible, string][]) {
			assert.equal(isDismissed(what), false);
			dismiss(what);
			assert.equal(isDismissed(what), true);
			assert.equal(kept.get(key), '1');
		}
		assert.equal(kept.size, 4);
	});

	it('is asked again rather than failing where storage is off', () => {
		const refuse = () => {
			throw new Error('denied');
		};
		vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });

		dismiss('timerWarning');
		assert.equal(isDismissed('timerWarning'), false);
	});
});
