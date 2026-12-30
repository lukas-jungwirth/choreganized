/**
 * Tab through a screen and look at every stop (→ SPEC §8 "Keyboard"): is the
 * focused element on screen at all, or is it under the tab bar; and can its
 * focus be seen, or did a card with cut-off corners cut the ring off too.
 */
import type { Page } from '@playwright/test';

export type Problem = { stop: string; problem: 'covered' | 'no ring' | 'ring cut off' };

/** In the page: what is wrong with the focused element. `null` once focus has left it. */
async function look(): Promise<{ id: number; found: Problem | null } | null> {
	const el = document.activeElement as HTMLElement | null;
	if (!el || el === document.body) return null;
	const seen = ((window as unknown as { stops?: WeakMap<Element, number> }).stops ??=
		new WeakMap());
	const known = seen.get(el);
	if (known !== undefined) return { id: known, found: null };
	const id = Math.random();
	seen.set(el, id);

	// An invisible input over something drawn (Toggle, the colour dots): the
	// drawing beside it is what is seen, and what wears the ring.
	const hidden = getComputedStyle(el).opacity === '0' || el.classList.contains('sr-only');
	const drawn = ((hidden && el.nextElementSibling) || el) as HTMLElement;
	const box = drawn.getBoundingClientRect();
	const label = el.getAttribute('aria-label') ?? el.innerText?.trim() ?? '';
	const stop = `${el.tagName.toLowerCase()}.${el.className} "${label.split('\n')[0].slice(0, 40)}"`;

	// Covered: not one of 15 points of it is on top where it is drawn.
	const spots: [number, number][] = [];
	for (const x of [0.06, 0.25, 0.5, 0.75, 0.94])
		for (const y of [0.1, 0.5, 0.9]) spots.push([x, y]);
	const onTop = spots.some(([x, y]) => {
		const hit = document.elementFromPoint(box.left + box.width * x, box.top + box.height * y);
		return (
			hit !== null &&
			(drawn.contains(hit) || el.contains(hit) || hit.closest('label')?.contains(el))
		);
	});
	if (!onTop) return { id, found: { stop, problem: 'covered' } };

	// It, or something right around it, has to look different without the focus.
	const parent = el.parentElement ?? el;
	const near = [
		parent,
		parent.parentElement ?? parent,
		...[...parent.querySelectorAll('*')].slice(0, 40)
	];
	const looks = () =>
		[drawn, el, ...near]
			.map((one) => {
				const s = getComputedStyle(one);
				return [s.outline, s.borderColor, s.boxShadow, s.backgroundColor, s.textDecoration].join();
			})
			.join('|');
	const focused = looks();
	// A blinking caret says it too; the code fields draw theirs themselves.
	const caret =
		el.matches('input, textarea') && getComputedStyle(el).caretColor !== 'rgba(0, 0, 0, 0)';
	const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(drawn);
	el.blur();
	// Some draw their focus from state, a moment later.
	if (looks() === focused) await new Promise(requestAnimationFrame);
	const blurred = looks();
	el.focus({ focusVisible: true } as FocusOptions);
	if (focused === blurred && !caret) return { id, found: { stop, problem: 'no ring' } };
	if (outlineStyle === 'none' || !parseFloat(outlineWidth)) return { id, found: null };

	// At least a pixel of the ring on all four sides of every box that clips it.
	const reach = parseFloat(outlineOffset) + 1;
	let node: HTMLElement | null = drawn;
	while (node && getComputedStyle(node).position !== 'fixed') {
		node = node.parentElement;
		if (!node || node === document.body) break;
		const style = getComputedStyle(node);
		if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
		const clip = node.getBoundingClientRect();
		const left = box.left - reach < clip.left - 0.5;
		const right = box.right + reach > clip.right + 0.5;
		const top = box.top - reach < clip.top - 0.5;
		const bottom = box.bottom + reach > clip.bottom + 0.5;
		// A chip half off the end of its rail still shows three sides.
		const rail = /auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth;
		// Taller than the box that scrolls it: only its sides can show.
		if ((rail ? left && right : left || right) || (box.height < clip.height && (top || bottom))) {
			return { id, found: { stop: `${stop} in .${node.className}`, problem: 'ring cut off' } };
		}
		if (rail) break;
	}
	return { id, found: null };
}

/** Every stop from the top of the page (or of the open sheet) until focus comes round. */
export async function tabThrough(page: Page): Promise<{ stops: number; problems: Problem[] }> {
	const visited = new Set<number>();
	const problems: Problem[] = [];
	for (let press = 0; press < 250; press += 1) {
		await page.keyboard.press('Tab');
		const at = await page.evaluate(look);
		// Off the end of the page it comes in again at the top.
		if (at === null) continue;
		if (visited.has(at.id)) break;
		visited.add(at.id);
		if (at.found) problems.push(at.found);
	}
	return { stops: visited.size, problems };
}
