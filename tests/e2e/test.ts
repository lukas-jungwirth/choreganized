/**
 * What every browser spec imports instead of `@playwright/test`: the same `test`, which
 * also fails when a page did something its content security policy refuses (→ `csp` in
 * vite.config.ts, docs/TESTING.md "End-to-end"). A refusal is silent in the app (a
 * script that didn't run, a picture that stayed empty), so it is watched for everywhere,
 * in every context a test opens.
 */
import { expect, test as base, type BrowserContext } from '@playwright/test';

export * from '@playwright/test';

export const test = base.extend<{ policy: void }>({
	policy: [
		async ({ browser }, use) => {
			const refused: string[] = [];
			const watch = (context: BrowserContext) => {
				context.on('console', (message) => {
					if (/content security policy/i.test(message.text())) {
						refused.push(`${message.page()?.url()}: ${message.text()}`);
					}
				});
			};
			browser.on('context', watch);
			await use();
			browser.off('context', watch);
			expect(refused, 'refused by the content security policy').toEqual([]);
		},
		{ auto: true }
	]
});
