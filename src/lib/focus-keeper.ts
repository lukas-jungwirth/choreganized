/**
 * Keyboard focus is never lost (→ SPEC §8, DECISIONS #388). A control that goes
 * away while it is focused (a ticked row, the Next that turns into Finish, a
 * button switched off while its save is running) leaves the browser's focus on
 * the page itself, so the next Tab starts again from the top. This watches for
 * that everywhere, once, from the root layout, and puts focus on:
 *
 * 1. the control itself, when it is still there (moved, or usable again);
 * 2. else the same control of what took its place: the next row, or the last
 *    one, or the button that replaced it;
 * 3. else the nearest control still standing around it, and at the very end the
 *    screen's heading.
 *
 * Only for somebody who is using the keyboard (or a screen reader, whose presses
 * arrive as clicks without a pointer). After a finger or a mouse it does nothing:
 * no ring appears, nothing scrolls, no phone keyboard opens.
 *
 * Where a screen knows better (the code field once a code is sent), it focuses
 * that itself, and there is nothing left to do here.
 */

/** Where the focus was: the element, then each ancestor with its place among its siblings. */
type Place = { layer: Element | null; trail: { parent: Element; child: Element; at: number }[] };

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

function shown(el: Element): boolean {
	if (el.closest('[inert]')) return false;
	return el.checkVisibility?.({ visibilityProperty: true }) ?? el.getClientRects().length > 0;
}

/** In a field one writes in, where keys are text. */
const typing = () =>
	!!document.activeElement?.matches(
		'textarea, [contenteditable], input:not([type="checkbox"], [type="radio"], [type="submit"], [type="button"])'
	);

const isOff = (el: Element) => el.matches(':disabled');
const usable = (el: Element) => el.matches(FOCUSABLE) && !isOff(el) && shown(el);
const controlsIn = (root: Element) =>
	[root, ...root.querySelectorAll(FOCUSABLE)].filter(
		(el) => usable(el) && !(el instanceof HTMLInputElement && el.type === 'hidden')
	);

/** What comes and goes over the page. Gone, the focus belongs where it was before. */
const LAYER = 'dialog, [data-toast]';

/** How long a switched-off control is waited for: a save that takes longer has lost it. */
const PATIENCE = 1500;

/** The open dialog on top, or null for the page. */
function topDialog(): Element | null {
	return [...document.querySelectorAll('dialog[open]')].at(-1) ?? null;
}

function placeOf(el: Element): Place {
	const layer = el.closest(LAYER);
	const trail: Place['trail'] = [];
	for (let child = el; child.parentElement && child !== layer; child = child.parentElement) {
		const parent = child.parentElement;
		trail.push({ parent, child, at: [...parent.children].indexOf(child) });
	}
	return { layer, trail };
}

/** In `root`, what stands where `from` stood in the block that is gone. */
function sameControl(root: Element, from: Place['trail'], lost: Element): Element | null {
	let el: Element | undefined = root;
	for (const { at } of [...from].reverse()) el = el?.children[at];
	const controls = controlsIn(root);
	if (el && el.tagName === lost.tagName && controls.includes(el)) return el;
	return (
		controls.find((one) => one.tagName === lost.tagName && one.className === lost.className) ??
		controls[0] ??
		null
	);
}

/** Where the focus belongs now. */
function resolve(place: Place): Element | null {
	const lost = place.trail[0].child;
	if (lost.isConnected && shown(lost) && !isOff(lost)) return lost;
	for (const [level, { parent, child, at }] of place.trail.entries()) {
		if (!parent.isConnected || !shown(parent)) continue;
		// The one that looks the same, if there is exactly one: "Start cooking" is
		// Next from now on, though Back stands where it stood.
		const twins = controlsIn(parent).filter(
			(el) => el !== parent && el.tagName === lost.tagName && el.className === lost.className
		);
		if (level === 0 && twins.length === 1) return twins[0];
		const from = place.trail.slice(0, level);
		// Still there but empty of it, else what has taken its place, else the one before.
		const near = child.isConnected ? [child] : [];
		near.push(...[parent.children[at], parent.children[at - 1]].filter((el) => el && el !== child));
		for (const root of near) {
			const found = sameControl(root, from, lost);
			if (found) return found;
		}
		if (parent === place.layer || parent.matches('main, body')) break;
		const around = controlsIn(parent).filter((el) => el !== parent);
		if (around.length) return around[0];
	}
	return null;
}

/** Starts watching. `forget` is for a new screen, which starts at its own top. */
export function keepFocus(): { stop: () => void; forget: () => void } {
	/** The last place in each layer: the page, and every dialog over it. */
	const places = new Map<Element | null, Place>();
	let keyboard = false;
	let tabbed = false;
	let moved = false;
	let queued = false;
	/** Since when the focused control has been switched off. */
	let offSince: number | null = null;

	const onfocusin = (event: FocusEvent) => {
		const el = event.target;
		if (!(el instanceof Element) || el === document.body) return;
		const place = placeOf(el);
		places.set(place.layer, place);
		offSince = null;
	};

	// SvelteKit puts the focus on the page itself after a form action, and nothing
	// else changes then. After Tab it is somebody leaving for the browser's own bars.
	const onfocusout = (event: FocusEvent) => {
		if (!event.relatedTarget && !tabbed) look();
	};

	const onkeydown = (event: KeyboardEvent) => {
		tabbed = event.key === 'Tab';
		// Typing is no sign: a phone's own keyboard does that too, and once it is put
		// away, giving the field its focus back would bring it up again.
		if (tabbed || !typing()) keyboard = true;
		if (!event.repeat) moved = false;
		// Enter still held on a button that is gone must not press the next one.
		else if (moved && event.key === 'Enter') event.preventDefault();
	};

	const onpointerdown = () => {
		keyboard = false;
		// A press on nothing is a way to put the focus down; a press on something sets it.
		places.delete(topDialog());
	};

	// A screen reader's press: a click no pointer made. (So is the one Enter makes
	// on the form's button from inside a field.)
	const onclick = (event: MouseEvent) => {
		if (event.detail === 0 && !typing()) keyboard = true;
	};

	function check() {
		queued = false;
		if (!keyboard || !document.hasFocus()) return;
		const active = document.activeElement;
		if (active && active !== document.body && !isOff(active) && shown(active)) return;
		const layer = topDialog();
		const place = places.get(layer);
		if (!place) return;
		const lost = place.trail[0].child;
		if (lost.isConnected && isOff(lost)) {
			offSince ??= performance.now();
			if (performance.now() - offSince < PATIENCE) {
				setTimeout(look, PATIENCE);
				return;
			}
		}
		const to = resolve(place) ?? (layer ?? document).querySelector('h1, h2');
		if (!(to instanceof HTMLElement)) return;
		if (!to.matches(FOCUSABLE)) to.tabIndex = -1;
		moved = true;
		to.focus({ focusVisible: true } as FocusOptions);
	}

	// Looked at a frame later: the browser itself lets go of a switched-off or
	// hidden control only once it has drawn the page again.
	function look() {
		if (queued || !keyboard) return;
		queued = true;
		requestAnimationFrame(() => setTimeout(check));
	}

	const watch = new MutationObserver(look);
	watch.observe(document.body, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: ['disabled', 'hidden', 'open', 'class', 'style']
	});

	document.addEventListener('focusin', onfocusin);
	document.addEventListener('focusout', onfocusout);
	window.addEventListener('keydown', onkeydown, true);
	window.addEventListener('pointerdown', onpointerdown, true);
	window.addEventListener('click', onclick, true);
	return {
		forget: () => places.clear(),
		stop: () => {
			watch.disconnect();
			document.removeEventListener('focusin', onfocusin);
			document.removeEventListener('focusout', onfocusout);
			window.removeEventListener('keydown', onkeydown, true);
			window.removeEventListener('pointerdown', onpointerdown, true);
			window.removeEventListener('click', onclick, true);
		}
	};
}
