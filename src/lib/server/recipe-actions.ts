/**
 * Saving the recipe form, for the four pages that post it: new, import, edit
 * and a tidy's review (→ SPEC §4.4, §4.5, §4.7).
 *
 * Every handler here calls `requireMember` itself: the convention test reads
 * route files only (→ `tests/conventions/guards.test.ts`).
 */
import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { formAction, readId, readText } from './form';
import { requireMember } from './guards';
import { readRecipeForm } from './recipe-form';
import { updateRecipe, type ImageChange } from './services/recipes';
import { deleteUpload, storePhotoFromForm, uploadErrorMessage } from './uploads';

/**
 * The posted form read, and its picked photo on disk (`stored`, null without
 * one), or the `fail` that says which field was wrong. The photo comes after
 * every field, so a refused form leaves no file, and before any row: everything
 * that can go wrong with a picture goes wrong while the answer is still "pick
 * another one".
 */
export async function readRecipeSave(event: RequestEvent) {
	requireMember(event);
	const form = await event.request.formData();
	const m = catalog(event.locals.locale);

	const parsed = readRecipeForm(form, m);
	if ('error' in parsed) return fail(400, parsed);

	const photo = {
		removed: readId(form, 'removePhoto') === '1',
		/** The import's photo, still a temp file. */
		imported: readText(form, 'importedPhoto', { max: 200 })
	};

	try {
		return { input: parsed.input, stored: await storePhotoFromForm(form), photo };
	} catch (cause) {
		return fail(400, { error: uploadErrorMessage(cause, m), field: 'photo' as const });
	}
}

/** Save over the recipe the address names: the editor's Save, and a tidy's. */
export const updateRecipeAction = formAction(async (event: RequestEvent<{ id: string }>) => {
	const { householdId } = requireMember(event);
	const { id } = event.params;

	const save = await readRecipeSave(event);
	if (!('input' in save)) return save;
	const { input, stored, photo } = save;

	// One service call, one transaction: the text, the ingredients, the steps
	// and the photo column move together or not at all.
	const image: ImageChange = stored ? { set: stored } : photo.removed ? { clear: true } : undefined;

	if (!updateRecipe(householdId, id, input, image)) {
		// Deleted from another phone while this form was open: the file that
		// was just written now belongs to nothing.
		if (stored) deleteUpload(stored);
		error(404, catalog(event.locals.locale).errors.recipes.gone);
	}

	redirect(303, `/cooking/recipes/${id}`);
});
