/**
 * Carrying a row by its grip (→ `ui/DragGrip`): press on one point, travel
 * slowly to another, lift. With a finger by default, as real touch input
 * through the DevTools protocol, because that is how the app is used.
 *
 * Slowly, because `svelte-dnd-action` looks where the row is every 100 ms, not
 * on every move.
 */
import type { CDPSession, Locator, Page } from '@playwright/test';

type Point = { x: number; y: number };

/** A point in a box: `at(grip, 0.1, 0.1)` is near its top left corner. */
export async function at(target: Locator, across = 0.5, down = 0.5): Promise<Point> {
	const box = (await target.boundingBox())!;
	return { x: box.x + box.width * across, y: box.y + box.height * down };
}

/** `carried` runs before the finger lifts: what the list shows mid-drag. */
export async function carry(
	page: Page,
	from: Point,
	to: Point,
	carried: () => Promise<void>
): Promise<void> {
	const cdp: CDPSession = await page.context().newCDPSession(page);
	const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: Point) =>
		cdp.send('Input.dispatchTouchEvent', {
			type,
			touchPoints: point ? [{ ...point, id: 1 }] : []
		});

	await touch('touchStart', from);
	for (let step = 1; step <= 12; step++) {
		await touch('touchMove', {
			x: from.x + ((to.x - from.x) * step) / 12,
			y: from.y + ((to.y - from.y) * step) / 12
		});
		await page.waitForTimeout(16);
	}
	try {
		await carried();
	} finally {
		await touch('touchEnd');
		await cdp.detach();
	}
}
