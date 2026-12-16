/**
 * Rows are dragged by `ui/DragGrip` and nothing else (→ DECISIONS #369).
 * `svelte-dnd-action` ignores a press on a form control, so a grip written as a
 * `<button>` only answered on the icon inside it. Three lists had that bug at
 * once, each with its own copy of the grip; one file can't drift.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { linesMatching, sourceFiles } from '../helpers/source';

const GRIP = 'src/lib/components/ui/DragGrip.svelte';

describe('drag grips', () => {
	it('`use:dragHandle` is only in ui/DragGrip', () => {
		const offenders = sourceFiles('src', ['.svelte'])
			.filter((file) => !file.path.endsWith('ui/DragGrip.svelte'))
			.flatMap((file) => linesMatching(file, /use:dragHandle\b(?!Zone)/));
		assert.deepEqual(offenders, [], 'put a <DragGrip> in the row instead');
	});

	it('the grip is not a form control', () => {
		const markup = readFileSync(GRIP, 'utf8').split('</script>')[1];
		assert.match(markup, /<span[^>]*use:dragHandle/s);
		assert.doesNotMatch(markup, /<(button|input|select|textarea)\b/);
	});
});
