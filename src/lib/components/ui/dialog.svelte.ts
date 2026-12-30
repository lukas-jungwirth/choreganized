/**
 * What BottomSheet and CenterModal share: opening and closing the native
 * <dialog>, the scroll lock behind it, Escape, a press on the scrim, and telling
 * the caller it closed. Anything about how a dialog behaves (focus, Escape, what
 * is announced) belongs here, once; the two components only draw.
 *
 * Create it while the component initialises: it registers its own effects.
 */
import { lockBodyScroll } from '$lib/scroll-lock';

type Options = {
	open: () => boolean;
	/** Flips the component's bindable `open`: the flag stays with the component. */
	close: () => void;
	/** Heard once it is closed, however that came about. */
	onclose: () => (() => void) | undefined;
	/** Off for a confirm: neither a stray tap on the scrim nor Escape answers it. */
	dismissible?: () => boolean;
};

export class ModalDialog {
	/** `bind:this` on the <dialog>. */
	element = $state<HTMLDialogElement>();

	#options: Options;

	constructor(options: Options) {
		this.#options = options;

		$effect(() => {
			const dialog = this.element;
			if (!dialog) return;
			if (options.open() && !dialog.open) dialog.showModal();
			else if (!options.open() && dialog.open) dialog.close();
		});

		// A modal <dialog> blocks scrolling behind it everywhere except iOS Safari.
		$effect(() => {
			if (!options.open()) return;
			return lockBodyScroll();
		});

		$effect(() => {
			if (!options.open()) options.onclose()?.();
		});
	}

	get #dismissible(): boolean {
		return this.#options.dismissible?.() ?? true;
	}

	/**
	 * Dismiss only when the press *started* on the scrim too. A plain
	 * `target === dialog` check on the click also fires when a drag begins inside
	 * the panel and ends outside it — selecting text in a field, or dragging the
	 * panel's scrollbar — which would throw away a half-filled form.
	 */
	#pressedScrim = false;

	onmousedown = (event: MouseEvent) => {
		this.#pressedScrim = event.target === this.element;
	};

	onclick = (event: MouseEvent) => {
		if (this.#dismissible && this.#pressedScrim && event.target === this.element) {
			this.#options.close();
		}
	};

	/** The browser's own way out (Escape, a back gesture): refused by a confirm. */
	oncancel = (event: Event) => {
		if (!this.#dismissible) event.preventDefault();
	};

	/** The <dialog> closed by itself: the flag follows. */
	onclose = () => this.#options.close();

	/**
	 * Escape belongs to the dialog, which closes itself and fires `close` — but
	 * a sheet that closed visually while `open` stayed true could never be
	 * reopened, and at least one Chromium embedder (the Electron shell this was
	 * built in) never delivers that event. Handling the keystroke as well costs
	 * nothing: both paths only set the same flag.
	 *
	 * On the window rather than on the dialog, because a form action that
	 * re-renders its own submit button drops focus back to `<body>` — the sheet
	 * is still up, but a keystroke aimed at the dialog never reaches it. Plan
	 * 04's holiday pause is exactly that shape: it posts and stays open.
	 */
	onkeydown = (event: KeyboardEvent) => {
		if (!this.#options.open() || event.key !== 'Escape') return;
		// Something inside has already answered this Escape — a suggestion list
		// closing itself, say. Dismissables nest; the innermost one wins, and
		// taking the whole half-filled form as well would be a second,
		// unasked-for dismissal.
		if (event.defaultPrevented) return;
		if (!this.#ownsEscape(event.target)) return;
		// Taken either way, dismissible or not: without this the browser's own
		// Escape handling runs after us and closes whichever modal is on top by
		// then, the sheet underneath, so one keystroke closed both (Split over Add
		// expense, the guest sheets over Expense settings).
		event.preventDefault();
		if (this.#dismissible) this.#options.close();
	};

	/**
	 * Only the *innermost* dialog answers. A confirm rendered inside a sheet
	 * is a DOM descendant, so without this check its Escape would close the
	 * sheet — and the half-filled form in it — along with the confirm. Asking
	 * where the keystroke came from is sturdier than `stopPropagation`, which
	 * Svelte's delegated keydown does not honour between two handlers.
	 *
	 * When it came from outside every dialog (focus on `<body>`), "innermost" is
	 * the last open dialog in document order — which is the same thing for the
	 * one nesting we build, since the inner one is rendered inside the outer.
	 */
	#ownsEscape(target: EventTarget | null): boolean {
		const from = (target as Element | null)?.closest?.('dialog') ?? null;
		if (from) return from === this.element;

		const stack = document.querySelectorAll('dialog[open]');
		return stack[stack.length - 1] === this.element;
	}
}
