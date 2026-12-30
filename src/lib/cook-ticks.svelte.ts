/**
 * Get ready's ticks, kept on this device for this cook (→ plan 47): Prev, Next
 * and a reload keep them; Finish and the next day clear them (→ `readTicks`).
 * Create it while cook mode initialises. The recipe is a function, because one
 * cook screen serves every recipe.
 */
import { readTicks, ticksKey } from '$lib/utils/cook';
import { untrack } from 'svelte';

export function cookTicks(recipeId: () => string) {
	let ticks = $state<string[]>([]);
	const ticked = $derived(new Set(ticks));

	// Read after mount, because the server has no device.
	$effect(() => {
		const key = ticksKey(recipeId());
		untrack(() => {
			try {
				ticks = readTicks(localStorage.getItem(key), Date.now());
			} catch {
				ticks = [];
			}
		});
	});

	return {
		get ticked(): ReadonlySet<string> {
			return ticked;
		},
		toggle(id: string) {
			ticks = ticked.has(id) ? ticks.filter((one) => one !== id) : [...ticks, id];
			try {
				localStorage.setItem(ticksKey(recipeId()), JSON.stringify({ at: Date.now(), ids: ticks }));
			} catch {
				// A private window: the ticks last as long as the screen does.
			}
		},
		/** The cook is over: nothing is kept for the next one. */
		clear() {
			try {
				localStorage.removeItem(ticksKey(recipeId()));
			} catch {
				// Nothing was kept, then.
			}
		}
	};
}
