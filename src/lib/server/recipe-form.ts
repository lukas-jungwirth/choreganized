/**
 * The cooking tab's two forms as their actions read them: the recipe editor's
 * [3c] and the plan sheet's [3d]. One reader each, because the editor is posted
 * from four pages and a meal is planned from two (→ `recipe-actions.ts`,
 * `meal-actions.ts`). What they read into is declared in `$lib/utils/recipes`.
 */
import type { Messages } from '$lib/i18n';
import { clampAmount, parseQuantity, UNIT_WORD_MAX } from '$lib/utils/amounts';
import type { CalendarDate } from '$lib/utils/dates';
import { DEFAULT_MEAL_SLOT, MEAL_SLOTS } from '$lib/utils/meals';
import { readRecipeTags, RECIPE_DIETS } from '$lib/utils/recipe-tags';
import {
	cleanText,
	INGREDIENT_LINE_MAX,
	INGREDIENT_NOTE_MAX,
	MEAL_TITLE_MAX,
	readSourceUrl,
	readStepTimer,
	readStepUses,
	RECIPE_NAME_MAX,
	RECIPE_SECTION_MAX,
	RECIPE_SERVINGS_MAX,
	RECIPE_TIME_MAX,
	SOURCE_URL_MAX,
	type PlanMealInput,
	type RecipeFormError,
	type RecipeInput
} from '$lib/utils/recipes';
import { cleanLines } from '$lib/utils/text';
import {
	BadField,
	readDate,
	readId,
	readIds,
	readNumber,
	readOneOf,
	readRows,
	readText
} from './form';

/**
 * The recipe form's fields, or the refusal and the field it stands under. The
 * rows are cut to fit by the service: there are dozens, and no one place to say
 * which.
 *
 * Takes the catalog because a refusal is copy: the action passes
 * `catalog(event.locals.locale)` so the message comes back in the language the
 * form was filled in (→ `$lib/i18n`).
 */
export function readRecipeForm(
	form: FormData,
	m: Messages
): { input: RecipeInput } | RecipeFormError {
	try {
		return { input: readRecipe(form) };
	} catch (cause) {
		if (!(cause instanceof BadField)) throw cause;
		return { error: cause.say(m), field: cause.field === 'sourceUrl' ? 'sourceUrl' : 'name' };
	}
}

function readRecipe(form: FormData): RecipeInput {
	const name = readText(form, 'name', { max: RECIPE_NAME_MAX });
	if (!name) throw new BadField('name', (m) => m.errors.recipes.name);

	// The link: not posted (a page from before it) leaves it be; empty clears it.
	const link = readText(form, 'sourceUrl', { max: SOURCE_URL_MAX });
	const sourceUrl = readSourceUrl(link);
	if (link && !sourceUrl) throw new BadField('sourceUrl', (m) => m.errors.recipes.sourceUrl);

	// `getAll` preserves DOM order, which is the order the rows were dragged into
	// — so `sortOrder` is simply the index. Each step renders exactly one text
	// field, one `stepUses` and one `stepTimer`, so the lists line up position
	// for position.
	const uses = readRows(form, 'stepUses');
	const timers = readRows(form, 'stepTimer');
	const stepSections = readRows(form, 'stepSection');
	// Plan 43: one note and one part per ingredient row, one part per step, all
	// hidden and lined up by position like the pins. A form that posts none
	// (an older page still open) saves none.
	const notes = readRows(form, 'ingredientNote');
	const sections = readRows(form, 'ingredientSection');
	const detailsOf = (index: number) => ({
		note: cleanText(notes[index], INGREDIENT_NOTE_MAX),
		section: cleanText(sections[index], RECIPE_SECTION_MAX)
	});
	// Plan 46: each row as its fields, lined up by position. A page from before
	// it (still open on a phone) posts typed lines, read as they always were.
	const names = readRows(form, 'ingredientName');
	const quantities = readRows(form, 'ingredientQuantity');
	const units = readRows(form, 'ingredientUnit');
	const lines = readRows(form, 'ingredient');
	const structured = names.length > 0;

	return {
		name,
		timeMinutes: readNumber(form, 'timeMinutes', { min: 0, max: RECIPE_TIME_MAX }),
		servings: readNumber(form, 'servings', { min: 0, max: RECIPE_SERVINGS_MAX }),
		ingredientLines: structured ? [] : lines,
		ingredientDetails: structured ? undefined : lines.map((_, index) => detailsOf(index)),
		ingredients: structured
			? names.map((value, index) => ({
					name: cleanText(value, INGREDIENT_LINE_MAX) ?? '',
					quantity: readQuantity(quantities[index]),
					unit: cleanText(units[index], UNIT_WORD_MAX),
					...detailsOf(index)
				}))
			: undefined,
		steps: readRows(form, 'step').map((text, index) => ({
			text: cleanLines(text),
			uses: readStepUses(uses[index]),
			timer: readStepTimer(timers[index]),
			section: cleanText(stepSections[index], RECIPE_SECTION_MAX)
		})),
		tags: readRecipeTags(readIds(form, 'tag', { max: 50 })),
		diet: readOneOf(form, 'diet', RECIPE_DIETS),
		...(form.has('sourceUrl') ? { sourceUrl } : {})
	};
}

/**
 * An ingredient's amount field: a bare amount ("500", "1,5", "½", "1/2"),
 * anything else none. Clamped like every stored amount.
 */
function readQuantity(value: string | undefined): number | null {
	const read = value ? parseQuantity(value) : null;
	return read === null ? null : clampAmount(read);
}

/**
 * The plan sheet's fields, validated. Ownership of the recipe and the cook is
 * *not* checked here — that's the service's job, because it's the layer that
 * knows the household (→ `services/meals.ts`).
 *
 * The sheet posts the chosen recipe's name alongside its id, and this keeps
 * both. It's what makes "a recipe a housemate deleted while the sheet was open
 * becomes the free-text meal it was named after" true rather than aspirational:
 * throwing the title away whenever an id was present left `planMeal` with
 * nothing to write, and it wrote nothing — silently, reported as success.
 */
export function readPlanForm(form: FormData, today: CalendarDate): PlanMealInput {
	const date = readDate(form, 'date', { today, back: 366, ahead: 366 });
	if (!date) throw new BadField('date', (m) => m.errors.recipes.mealDay);

	const recipeId = readId(form, 'recipeId') || null;
	const title = readText(form, 'title', { max: MEAL_TITLE_MAX });

	// The sheet offers one or the other; posting neither means nothing was
	// chosen, which is a question rather than a meal.
	if (!recipeId && !title) throw new BadField('title', (m) => m.errors.recipes.mealChoice);

	return {
		date,
		slot: readOneOf(form, 'slot', MEAL_SLOTS) ?? DEFAULT_MEAL_SLOT,
		mealId: readId(form, 'mealId') || null,
		recipeId,
		title,
		cookMemberId: readId(form, 'cookMemberId') || null,
		addIngredients: form.has('addIngredients')
	};
}
