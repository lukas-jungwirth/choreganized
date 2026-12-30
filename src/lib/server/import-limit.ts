/**
 * How many links a household may have fetched in an hour (→ DECISIONS #397). Each one is
 * a request to somebody else's server in our name, and leaves a photo that waits for the
 * nightly sweep if the recipe is never saved. In memory, like the other limits: one
 * process, and a restart forgets an hour at most.
 */
const HOUR = 60 * 60 * 1000;

/** A cookbook's worth, faster than anybody can read what came of it. */
export const IMPORTS_PER_HOUR = 60;

// One window for everybody, thrown away whole: nothing to sweep.
let counts = new Map<string, number>();
let ends = 0;

/** Counts one more, and says whether it may go ahead. */
export function mayImport(householdId: string, now = Date.now()): boolean {
	if (now >= ends) {
		counts = new Map();
		ends = now + HOUR;
	}
	const count = (counts.get(householdId) ?? 0) + 1;
	counts.set(householdId, count);
	return count <= IMPORTS_PER_HOUR;
}
