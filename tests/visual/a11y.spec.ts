/**
 * Every screen against WCAG 2.2 A and AA, with axe-core (→ docs/TESTING.md
 * "Accessibility", DECISIONS #442). Walks the table of `screens.ts`, so a new
 * screen is covered the moment it has a row there. No pixels, so it runs on any OS:
 * `npx playwright test --project=visual visual/a11y`.
 *
 * Each row is opened once. In light every rule runs; then the theme is switched in
 * place and only the colours are measured again, because nothing else can differ. A
 * row that is only the dark or the language twin of another is the same screen twice.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import type { AxeResults, NodeResult, RunOptions } from 'axe-core';
import { storageStateFor } from '../e2e/accounts';
import { expect, test, type Page } from '../e2e/test';
import { KNOWN_CONTRAST } from './known-contrast';
import { SCREENS, settle, type Screen } from './screens';

/** Evaluated in the page: no <script> tag, so no content security policy to argue with. */
const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

const EVERY_RULE: RunOptions = {
	runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
	// The one WCAG 2.2 rule axe ships switched off.
	rules: { 'target-size': { enabled: true } },
	resultTypes: ['violations']
};
const COLOURS: RunOptions = {
	runOnly: { type: 'rule', values: ['color-contrast'] },
	resultTypes: ['violations']
};

/**
 * The open list menu floats over a card's "{n} bought", and axe counts the strip still
 * showing as a target too small. It is whole again when the menu closes.
 */
const HALF_COVERED = { screen: 'shopping-menu', rule: 'target-size', element: '.bought' };

type Theme = 'light' | 'dark';

/** A sheet on its way in is half see-through, and axe would measure that. */
async function stoodStill(page: Page): Promise<void> {
	await page.evaluate(() =>
		Promise.race([
			Promise.all(
				document
					.getAnimations()
					.filter((one) => one.effect?.getComputedTiming().iterations !== Infinity)
					.map((one) => one.finished.catch(() => undefined))
			),
			new Promise((done) => setTimeout(done, 3_000))
		])
	);
}

async function wear(page: Page, theme: Theme): Promise<void> {
	await page.evaluate((to) => (document.documentElement.dataset.theme = to), theme);
	await stoodStill(page);
}

/** The colours axe measured, as `known-contrast.ts` lists them. */
function pair(node: NodeResult): string {
	const { fgColor, bgColor } = node.any[0]?.data ?? {};
	return `${fgColor} on ${bgColor}`;
}

/** One line per element: the rule, where, and what axe says is wrong. */
async function failures(page: Page, theme: Theme, options: RunOptions): Promise<string[]> {
	const { violations } = await page.evaluate(
		(run) =>
			(window as unknown as { axe: { run(o: RunOptions): Promise<AxeResults> } }).axe.run(run),
		options
	);
	return violations.flatMap((rule) =>
		rule.nodes
			.filter((node) => rule.id !== 'color-contrast' || !KNOWN_CONTRAST[theme].has(pair(node)))
			.map((node) => {
				const said = [...node.any, ...node.all, ...node.none][0]?.message ?? rule.help;
				return `${theme}: ${rule.id}  ${node.target.join(' ')}  ${said}`;
			})
	);
}

function check(screen: Screen) {
	test(screen.name, async ({ page, context }) => {
		if (screen.signedOut) await context.clearCookies();
		if (screen.navigate) await screen.navigate(page);
		else await page.goto(screen.path);
		await settle(page);
		await page.evaluate(AXE);

		await wear(page, 'light');
		const found = await failures(page, 'light', EVERY_RULE);
		await wear(page, 'dark');
		found.push(...(await failures(page, 'dark', COLOURS)));
		const { screen: name, rule, element } = HALF_COVERED;
		const wrong = found.filter(
			(one) => !(screen.name === name && one.includes(`${rule}  `) && one.includes(element))
		);
		expect(wrong, `WCAG A/AA failures on ${screen.name}`).toEqual([]);
	});
}

const names = new Set(SCREENS.map((screen) => screen.name));
const once = SCREENS.filter(({ name }) => {
	const light = name.replace(/-dark$/, '');
	return light === name || !(names.has(light) || names.has(`${light}-light`));
});

for (const screen of once.filter((screen) => !screen.account)) check(screen);

// Each household's screens as its own account, read off the table (→ screens.spec.ts).
for (const account of new Set(once.flatMap((screen) => screen.account ?? []))) {
	test.describe(`as the ${account} household`, () => {
		test.use({ storageState: storageStateFor(account) });
		for (const screen of once.filter((screen) => screen.account === account)) check(screen);
	});
}
