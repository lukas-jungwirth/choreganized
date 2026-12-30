/**
 * Adding a unit word of the household's own from the recipe editor's unit panel
 * or from the import's review. Both post to Settings, where the words are kept
 * and listed; the answer is the word as stored, and the row takes it at once.
 */
import { applyAction } from '$app/forms';
import type { SubmitFunction } from '@sveltejs/kit';

export const ADD_UNIT_ACTION = '/settings?/addUnit';

/** `own` is false for a word the app knows anyway ("kg", "Dose"). */
export type StoredUnit = { word: string; own: boolean };

export function unitSubmit(onstored: (unit: StoredUnit) => void) {
	let busy = $state(false);
	/** Settings refused the word: its reason ("too long"). */
	let error = $state<string | null>(null);

	const enhance: SubmitFunction = () => {
		busy = true;
		error = null;
		return async ({ result }) => {
			busy = false;
			if (result.type === 'success' && result.data?.unit) {
				onstored(result.data.unit as StoredUnit);
			} else if (result.type === 'failure') {
				error = String(result.data?.unitError ?? '') || null;
			} else {
				// Signed out meanwhile, or the server failed: the page says so.
				await applyAction(result);
			}
		};
	};

	return {
		get busy() {
			return busy;
		},
		get error() {
			return error;
		},
		reset: () => (error = null),
		enhance
	};
}
