/**
 * Saying what happened to somebody who can't see it: "Expense saved", "12 recipes",
 * "The timer is up" (→ DECISIONS #393). One place, because a region that arrives
 * together with its text is often read by nobody: it has to be there first.
 *
 * `ui/LiveRegion` is that region. The root layout has one, and every open sheet and
 * modal has its own, since a modal dialog silences the page behind it. The innermost
 * one speaks. Not for what is heard anyway: a new page, a field that takes the focus,
 * a switch saying "on", an error (→ `FormError`, which interrupts).
 */
import { onMount, untrack } from 'svelte';

/** A sheet that closes on success is gone by now, and the page behind it can speak. */
const WAIT_MS = 150;
/** Then it is emptied again: read later, line by line, it would be old news. */
const KEEP_MS = 10_000;

export class Region {
	/** After what is being read now. */
	polite = $state('');
	/** Over it: only for what can't wait, a timer that is up. */
	urgent = $state('');
}

/** Innermost last. Only ever filled in a browser (→ `region`). */
let regions: Region[] = [];
let waiting: { text: string; urgent: boolean; about?: unknown }[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** For `ui/LiveRegion`, while it is on the screen. */
export function region(): Region {
	const mine = new Region();
	onMount(() => open(mine));
	return mine;
}

export function open(mine: Region): () => void {
	regions.push(mine);
	return () => (regions = regions.filter((one) => one !== mine));
}

type Options = {
	urgent?: boolean;
	/** One thing that keeps changing: only its last line counts, not every one on the way. */
	about?: unknown;
};

export function announce(text: string, { urgent = false, about }: Options = {}): void {
	if (about) waiting = waiting.filter((one) => one.about !== about);
	waiting.push({ text, urgent, about });
	// Emptied first, so the same words twice in a row are said twice.
	for (const one of regions) one[urgent ? 'urgent' : 'polite'] = '';
	clearTimeout(timer);
	timer = setTimeout(speak, WAIT_MS);
}

function speak() {
	const mine = regions.at(-1);
	const said = (urgent: boolean) =>
		waiting
			.filter((one) => one.urgent === urgent)
			.map((one) => one.text)
			.join(' ');
	if (mine) {
		mine.polite = said(false) || mine.polite;
		mine.urgent = said(true) || mine.urgent;
	}
	waiting = [];
	timer = setTimeout(() => {
		for (const one of regions) one.polite = one.urgent = '';
	}, KEEP_MS);
}

/**
 * For a line that appears because something happened: says it as it appears, and
 * again when it changes. Call it while the component initialises.
 */
export function announceWhen(
	line: () => string | null | undefined,
	options?: { urgent?: boolean }
): void {
	$effect(() => {
		const text = line();
		if (text) announce(text, options);
	});
}

/** For what was there all along and is read with the page: only what it becomes. */
export function announceChange(line: () => string): void {
	let before = untrack(line);
	const about = {};
	$effect(() => {
		const text = line();
		if (text === before) return;
		before = text;
		if (text) announce(text, { about });
	});
}
