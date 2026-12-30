/**
 * Edit recipe [3c] — the same form and the same photo rules as `new`, plus the
 * two things only an edit can do: replace the photo, and take it away.
 */
import { error } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { requireMember } from '$lib/server/guards';
import { updateRecipeAction } from '$lib/server/recipe-actions';
import { getRecipe } from '$lib/server/services/recipes';
import { unitWords } from '$lib/server/services/units';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	const { householdId } = requireMember(event);

	const recipe = getRecipe(householdId, event.params.id);
	if (!recipe) error(404, catalog(event.locals.locale).errors.recipes.gone);

	// The household's own unit words, for the unit panel (→ plan 46).
	return { recipe, units: unitWords(householdId) };
};

export const actions: Actions = { save: updateRecipeAction };
