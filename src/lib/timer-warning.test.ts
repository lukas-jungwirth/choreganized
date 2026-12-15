import assert from 'node:assert/strict';
import { afterEach, describe, it, vi } from 'vitest';
import { dismissTimerWarning, timerCases, timerWarningDismissed } from './timer-warning';

describe('timerCases', () => {
	it('counts a locked phone and another app as ringing only where a track plays', () => {
		assert.deepEqual(timerCases(true), {
			rings: ['open', 'locked', 'otherApp'],
			silent: ['video', 'swiped']
		});
		assert.deepEqual(timerCases(false), {
			rings: ['open'],
			silent: ['locked', 'otherApp', 'swiped']
		});
	});
});

describe('the "don’t show again" memory', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('is kept on the device', () => {
		const kept = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => kept.set(key, value)
		});

		assert.equal(timerWarningDismissed(), false);
		dismissTimerWarning();
		assert.equal(timerWarningDismissed(), true);
	});

	it('shows the warning again rather than failing where storage is off', () => {
		const refuse = () => {
			throw new Error('denied');
		};
		vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });

		dismissTimerWarning();
		assert.equal(timerWarningDismissed(), false);
	});
});
