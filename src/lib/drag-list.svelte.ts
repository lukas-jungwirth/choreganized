/**
 * What every list sorted by its grips shares (→ `ui/DragGrip`, DECISIONS #392):
 * the options of its `dragHandleZone`, and what is said while a row is moved from
 * the keyboard. `svelte-dnd-action` has sentences of its own, but only in English,
 * and it made every list a stop of the Tab key with nothing to do there.
 */
import { tick } from 'svelte';
import { SOURCES, TRIGGERS, type DndEvent } from 'svelte-dnd-action';
import { announce } from './announce.svelte';

/** Spread into the zone's options, next to its `items` and `type`. */
export const DRAG_LIST = {
	flipDurationMs: 0,
	dropTargetStyle: {},
	zoneTabIndex: -1,
	zoneItemTabIndex: -1,
	autoAriaDisabled: true
} as const;

/** The catalog's `m.ui.sort`. */
type Words = {
	picked: (name: string) => string;
	moved: (name: string, place: number, count: number) => string;
	dropped: (name: string, place: number, count: number) => string;
};

export class DragVoice {
	#words: Words;

	constructor(words: Words) {
		this.#words = words;
	}

	/** Over whatever is being read: the next arrow key waits for it. */
	#say(text: string) {
		announce(text, { urgent: true, about: this });
	}

	moved(name: string, place: number, count: number) {
		this.#say(this.#words.moved(name, place, count));
	}

	/** Hand it every `consider` and `finalize`. A finger's drag needs no words. */
	heard<T extends { id: string }>(event: CustomEvent<DndEvent<T>>, nameOf: (row: T) => string) {
		const { items, info } = event.detail;
		if (info.source !== SOURCES.KEYBOARD) return;
		const at = items.findIndex((row) => row.id === info.id);
		if (at < 0) return;
		const name = nameOf(items[at]);
		if (info.trigger === TRIGGERS.DRAG_STARTED) this.#say(this.#words.picked(name));
		else if (info.trigger === TRIGGERS.DRAG_STOPPED) {
			this.#say(this.#words.dropped(name, at + 1, items.length));
			// The library lets go of the focus with the row: back to its grip.
			const row = (event.currentTarget as Element).children[at];
			void tick().then(() => row?.querySelector<HTMLElement>('[data-grip]')?.focus());
		} else this.moved(name, at + 1, items.length);
	}
}
