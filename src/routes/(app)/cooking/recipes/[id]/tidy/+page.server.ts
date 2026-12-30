/**
 * A saved recipe's tidy, under review (→ plan 48, SPEC §4.5): the import's
 * review screen (plan 45) on a draft the recipe screen's "Tidy with AI" made,
 * kept in this tab's `sessionStorage` under `?draft=<id>`.
 *
 * `save` updates the recipe **in place** (`updateRecipeAction`), so its id,
 * and with it its plan entries, its favourite and its timers' links, stay.
 * The recipe is the address's, checked against the household here, never the
 * id the draft in the browser names. The photo stays unless "Edit
 * everything" replaced or removed it; tags and diet are the ones the form
 * posts (the review posts the recipe's own).
 */
import { error, redirect } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { requireMember } from '$lib/server/guards';
import { updateRecipeAction } from '$lib/server/recipe-actions';
import { getRecipe } from '$lib/server/services/recipes';
import { unitWords } from '$lib/server/services/units';
import { readDraftId } from '$lib/utils/recipe-review';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	const { householdId } = requireMember(event);

	const recipe = getRecipe(householdId, event.params.id);
	if (!recipe) error(404, catalog(event.locals.locale).errors.recipes.gone);

	// No draft named: nothing to review here, the recipe is as it was.
	const draft = readDraftId(event.url.searchParams);
	if (!draft) redirect(303, `/cooking/recipes/${recipe.id}`);

	return {
		recipe,
		units: unitWords(householdId),
		draft,
		edit: event.url.searchParams.get('edit') === '1'
	};
};

export const actions: Actions = { save: updateRecipeAction };
