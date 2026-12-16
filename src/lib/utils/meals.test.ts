import { describe, expect, it } from 'vitest';
import { slotForRecipe } from './meals';

describe('slotForRecipe', () => {
	it('opens on the meal the recipe is tagged for, dinner first when it fits several', () => {
		expect(slotForRecipe(['meal:lunch', 'kind:salad'])).toBe('lunch');
		expect(slotForRecipe(['meal:lunch', 'meal:dinner'])).toBe('dinner');
	});

	it('opens on dinner when the recipe names no meal', () => {
		expect(slotForRecipe([])).toBe('dinner');
	});
});
