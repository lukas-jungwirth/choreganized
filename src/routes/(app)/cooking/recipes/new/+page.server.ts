/**
 * New recipe [3c].
 *
 * The photo is validated, resized and written to disk **before** the row is
 * inserted (→ `server/recipe-actions.ts`), so the recipe is complete the first
 * time it exists.
 */
import { redirect } from '@sveltejs/kit';
import { formAction } from '$lib/server/form';
import { requireMember } from '$lib/server/guards';
import { readRecipeSave } from '$lib/server/recipe-actions';
import { createRecipe } from '$lib/server/services/recipes';
import { unitWords } from '$lib/server/services/units';
import type { Actions, PageServerLoad } from './$types';

/** The household's own unit words, for the unit panel (→ plan 46). */
export const load: PageServerLoad = (event) => {
	const { householdId } = requireMember(event);
	return { units: unitWords(householdId) };
};

export const actions: Actions = {
	save: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const save = await readRecipeSave(event);
		if (!('input' in save)) return save;

		const id = createRecipe(householdId, member.id, save.input, save.stored);

		redirect(303, `/cooking/recipes/${id}`);
	})
};
