/**
 * Which deploy this is: the household's (`live`) or the test environment
 * (`test`), from `APP_STAGE` (→ DECISIONS #236).
 *
 * Both can sit on one phone as installed apps, so the test one wears its own
 * name and a TEST-labelled icon set (`static/icons/test/`, built by
 * `npm run icons`). Anything but `test` is live: a typo or a missing variable
 * must leave the household's app looking like itself, never like the test one.
 *
 * The name is a brand, not copy, so it isn't in the message catalog (like the
 * manifest's `name` always was). The short name is what a home screen prints
 * under the icon: "Haushaltsheld Test" would be cut to "Haushaltsh…".
 */
import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import { e2eMode } from './e2e-mode';

export type Stage = 'live' | 'test';

export type Branding = {
	/** The installed app's full name: manifest `name`, `application-name`. */
	name: string;
	/** Under the icon on a home screen: manifest `short_name`, iOS's title. */
	shortName: string;
	/** Where its icons are, from the site root, no trailing slash. */
	icons: string;
};

export const BRANDING: Record<Stage, Branding> = {
	live: { name: 'Haushaltsheld', shortName: 'Haushaltsheld', icons: '/icons' },
	test: { name: 'Haushaltsheld Test', shortName: 'HH Test', icons: '/icons/test' }
};

/** `APP_STAGE` read leniently: `test` in any case or spacing, else live. */
export function stageFrom(value: string | undefined): Stage {
	return value?.trim().toLowerCase() === 'test' ? 'test' : 'live';
}

/** Resolved per call: `$env/dynamic/private` is empty while the app builds. */
export function branding(): Branding {
	return BRANDING[stageFrom(env.APP_STAGE)];
}

/**
 * Whether this server has the test tools (→ SPEC §12, DECISIONS #365): buttons
 * that delete a household or overwrite its contents. Only where the data is
 * there to be thrown away: the test environment, a dev server, and the browser
 * tests' localhost build. The household's own deploy is none of them, and a
 * typo in `APP_STAGE` reads as that one.
 */
export function testToolsAllowed(stage: Stage, devServer: boolean, e2e: boolean): boolean {
	return stage === 'test' || devServer || e2e;
}

export function hasTestTools(): boolean {
	return testToolsAllowed(stageFrom(env.APP_STAGE), dev, e2eMode());
}

/** The manifest's icons for one set: the store icon and the maskable one, 192 and 512. */
export function manifestIcons(icons: string) {
	return [192, 512].flatMap((size) => [
		{
			src: `${icons}/icon-${size}.png`,
			sizes: `${size}x${size}`,
			type: 'image/png',
			purpose: 'any'
		},
		{
			src: `${icons}/icon-${size}-maskable.png`,
			sizes: `${size}x${size}`,
			type: 'image/png',
			purpose: 'maskable'
		}
	]);
}
