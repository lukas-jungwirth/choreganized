/**
 * A block with `overflow: hidden` cuts the focus ring off whatever sits at its
 * edge, so it wears `clips` (`app.css`), which draws the rings inside (→
 * DECISIONS #431). A block with nothing to focus at its edges goes on the list,
 * with the reason.
 */
import { describe, expect, it } from 'vitest';
import { sourceFiles, styleOnly } from '../helpers/source';

const ALLOWED: Record<string, string> = {
	'album/AlbumTile.svelte .tile': 'is the button itself; its own ring is outside it',
	'album/RaccoonCard.svelte .inner': 'the flying card is a picture',
	'album/RaccoonCard.svelte .stage': 'a picture',
	'cooking/MealPlanSheet.svelte .thumb': 'a photo inside the row’s button',
	'cooking/MultiPhotoField.svelte .add': 'is the label around its own field',
	'cooking/RecipeBasics.svelte .photo': 'its buttons sit 10px in from the edges',
	'cooking/RecipeCard.svelte .inner': 'a photo and words inside the card’s link',
	'home/AlbumCard.svelte .back': 'a picture',
	'home/AlbumCard.svelte .frame': 'a picture',
	'home/BirthdayCard.svelte .birthday': 'its link sits well inside',
	'home/DinnerCard.svelte .photo': 'a photo',
	'home/RaccoonPicker.svelte .art': 'a picture inside the option',
	'shell/TabBar.svelte .label': 'a word inside the tab’s link',
	'shopping/SuggestionList.svelte .list': 'the field keeps the focus; options are never focused',
	'tasks/PointsBoard.svelte .track': 'a bar',
	'ui/BottomSheet.svelte .sheet': 'the whole screen; the panel inside scrolls',
	'ui/CenterModal.svelte .modal': 'the whole screen; the panel inside scrolls',
	'ui/ProgressBar.svelte .track': 'a bar',
	'cooking/recipes/[id]/+page.svelte .hero': 'its round buttons sit well inside'
};

/** "file .class" of every block that clips and doesn't wear `clips`. */
function clipping(): string[] {
	const found: string[] = [];
	for (const file of sourceFiles('src', ['.svelte'])) {
		for (const [, selector, body] of styleOnly(file.text).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
			if (!/overflow(-[xy])?:\s*(hidden|clip)/.test(body)) continue;
			// One line of text, cut with an ellipsis.
			if (/text-overflow|line-clamp/.test(body)) continue;
			const name = selector.match(/\.([\w-]+)(?=[^.]*$)/)?.[1] ?? selector.trim();
			if (new RegExp(`class="clips [^"]*\\b${name}\\b`).test(file.text)) continue;
			const path = file.path.replace(/^src\/(lib\/components|routes\/\(app\)|routes)\//, '');
			found.push(`${path} .${name}`);
		}
	}
	return found;
}

describe('the focus ring is never cut off', () => {
	it('every block that clips draws the rings inside, or has a reason', () => {
		expect(clipping().filter((block) => !(block in ALLOWED))).toEqual([]);
	});

	it('the list has no entry nobody needs any more', () => {
		const now = clipping();
		expect(Object.keys(ALLOWED).filter((block) => !now.includes(block))).toEqual([]);
	});
});
