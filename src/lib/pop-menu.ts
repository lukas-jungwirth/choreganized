/**
 * A small menu under its ⋯ button (the Expenses menu, a step's): plain buttons
 * and links that Tab walks through, so the button says `aria-expanded` and
 * nothing claims to be a `menu` with arrow keys (→ DECISIONS #391). On the menu's
 * own element, which is only there while it is open:
 *
 * - Escape closes it and gives the focus back to the button;
 * - a tap outside, or tabbing on past its end, closes it.
 */
type Options = {
	/** What opened it: a press on it is its own affair, not a tap outside. */
	button: () => HTMLElement | null | undefined;
	close: () => void;
};

export function popMenu(menu: HTMLElement, options: Options) {
	const inside = (target: EventTarget | null) =>
		target instanceof Node && (menu.contains(target) || !!options.button()?.contains(target));

	function onclick(event: MouseEvent) {
		if (!inside(event.target)) options.close();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		options.close();
		options.button()?.focus();
	}

	function onfocusin(event: FocusEvent) {
		if (!inside(event.target)) options.close();
	}

	document.addEventListener('click', onclick, true);
	document.addEventListener('keydown', onkeydown);
	document.addEventListener('focusin', onfocusin);
	return {
		destroy() {
			document.removeEventListener('click', onclick, true);
			document.removeEventListener('keydown', onkeydown);
			document.removeEventListener('focusin', onfocusin);
		}
	};
}
