/**
 * How this browser can install the app (→ SPEC §1.5a, DECISIONS #365). Pure, so
 * the rules can be tested; the browser's side is `$lib/install.svelte.ts`.
 */

/**
 * - `installed`: this *is* the installed app, or it was installed a moment ago.
 * - `offer`: the browser handed us its install dialog to open (Chromium only).
 * - `ios`: no dialog exists; Share → Add to Home Screen is the only way.
 * - `menu`: no offer (Firefox, Safari on a Mac, or Chrome before it made up its
 *   mind), so the browser's own menu is the place to look.
 */
export type InstallWay = 'installed' | 'offer' | 'ios' | 'menu';

export function installWay(facts: {
	installed: boolean;
	offered: boolean;
	ios: boolean;
}): InstallWay {
	if (facts.installed) return 'installed';
	if (facts.offered) return 'offer';
	return facts.ios ? 'ios' : 'menu';
}

/**
 * iPhone and iPad, whatever the browser is called: they all install through the
 * Share sheet. An iPad says it is a Mac, and no Mac has a touch screen.
 */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
	return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}
