/**
 * An action reads its form through `lib/server/form.ts` (→ ARCHITECTURE "Server
 * patterns", DECISIONS #386), which looks at a value's size and shape before
 * anything else does. A bare `form.get()` is how one field froze the server for
 * minutes, and how an impossible date ended somebody's holiday.
 */
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { linesMatching, sourceFiles } from '../helpers/source';

/** Files that read a form themselves. Every addition needs a reason. */
const READS_ITSELF: Record<string, string> = {
	'src/lib/server/form.ts': 'the readers',
	'src/lib/server/uploads.ts': 'a photo: a File, sized and re-encoded there',
	'src/routes/(app)/cooking/recipes/import/+page.server.ts': 'the photos to read, Files as well',
	'src/lib/server/services/holidays.ts': 'compares both fields with the few answers there are'
};

it('no action reads a form field by hand', () => {
	const files = sourceFiles('src', ['.ts']).filter(
		({ path }) => /\/server\/|\.server\.ts$|\+server\.ts$/.test(path) && !path.includes('.test.')
	);
	const byHand = files.flatMap((file) =>
		linesMatching(
			file,
			/\b(form|data|body)\.get\(|formData\(\)\)\.get\(|(?<!cookies|params|searchParams)\.getAll\(/
		)
	);
	const read = byHand.filter((line) => !(line.split(/:\d/)[0] in READS_ITSELF));
	assert.deepEqual(read, [], 'Read it with `readText`, `readId`, `readNumber`, … from form.ts.');

	// An entry nobody needs any more is a hole.
	const used = new Set(byHand.map((line) => line.split(/:\d/)[0]));
	assert.deepEqual(
		Object.keys(READS_ITSELF).filter((path) => !used.has(path)),
		[]
	);
});
