/**
 * The recipe form's actions (→ `server/recipe-actions.ts`), called the way
 * SvelteKit calls them: the edit and the tidy review save through one handler,
 * so its guard, its 404 and its photo litter are held here once for both.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import sharp from 'sharp';
import { afterAll, describe, it } from 'vitest';
import { env } from '$env/dynamic/private';
import { LIMITS } from '$lib/server/limits';
import { createRecipe, getRecipe, listRecipes } from '$lib/server/services/recipes';
import { RECIPE_NAME_MAX, type RecipeInput } from '$lib/utils/recipes';
import { actions as imported } from '../../src/routes/(app)/cooking/recipes/import/+page.server';
import { actions as created } from '../../src/routes/(app)/cooking/recipes/new/+page.server';
import { actions as edit } from '../../src/routes/(app)/cooking/recipes/[id]/edit/+page.server';
import { actions as recipe } from '../../src/routes/(app)/cooking/recipes/[id]/+page.server';
import { actions as tidy } from '../../src/routes/(app)/cooking/recipes/[id]/tidy/+page.server';
import { db, makeHousehold, tables } from '../helpers/db';

// A folder of its own: the other files write photos to the shared one meanwhile.
const uploads = mkdtempSync(join(tmpdir(), 'recipe-actions-'));
env.UPLOADS_DIR = uploads;
afterAll(() => rmSync(uploads, { recursive: true, force: true }));

type House = ReturnType<typeof makeHousehold>;

const input = (name: string): RecipeInput => ({
	name,
	timeMinutes: null,
	servings: null,
	ingredientLines: [],
	steps: []
});

function form(fields: Record<string, string | File>): FormData {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	return body;
}

/** Post to an action; how it ended: a failure or an error by status, a redirect by address. */
async function post(
	action: unknown,
	house: House | null,
	id: string,
	body = new FormData(),
	locale = 'en'
): Promise<{ status?: number; data?: unknown; to?: string }> {
	const event = {
		request: new Request('http://localhost/', { method: 'POST', body }),
		params: { id },
		route: { id: '/(app)/cooking/recipes/[id]' },
		locals: {
			locale,
			user: house ? { id: house.owner.userId } : null,
			member: house?.owner ?? null
		}
	};
	try {
		const result = await (action as (event: unknown) => unknown)(event);
		return isActionFailure(result) ? { status: result.status, data: result.data } : {};
	} catch (cause) {
		if (isRedirect(cause)) return { to: cause.location };
		if (isHttpError(cause)) return { status: cause.status };
		throw cause;
	}
}

function photos(): string[] {
	try {
		return readdirSync(join(uploads, 'recipes')).sort();
	} catch {
		return [];
	}
}

const picture = async () =>
	new File(
		[
			new Uint8Array(
				await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
					.png()
					.toBuffer()
			)
		],
		'pick.png',
		{ type: 'image/png' }
	);

describe.each([
	['edit', edit.save],
	['tidy', tidy.save]
])('saving a recipe from its %s', (_, save) => {
	it('updates it in place and goes back to it', async () => {
		const house = makeHousehold();
		const id = createRecipe(house.householdId, house.owner.id, input('Suppe'));
		const done = await post(save, house, id, form({ name: 'Gulasch' }));
		assert.equal(done.to, `/cooking/recipes/${id}`);
		assert.equal(getRecipe(house.householdId, id)!.name, 'Gulasch');
	});

	it('is refused signed out, and is a 404 for another household, leaving no photo behind', async () => {
		const house = makeHousehold();
		const id = createRecipe(house.householdId, house.owner.id, input('Suppe'));
		const before = photos();
		const change = { name: 'Fremd', photo: await picture() };
		assert.equal((await post(save, null, id, form(change))).to, '/login');
		assert.equal((await post(save, makeHousehold(), id, form(change))).status, 404);
		assert.equal(getRecipe(house.householdId, id)!.name, 'Suppe');
		assert.deepEqual(photos(), before);
	});

	it('says which field was wrong', async () => {
		const house = makeHousehold();
		const id = createRecipe(house.householdId, house.owner.id, input('Suppe'));
		const text = new File(['no picture'], 'x.txt', { type: 'text/plain' });
		const photo = await post(save, house, id, form({ name: 'Gulasch', photo: text }));
		assert.equal(photo.status, 400);
		assert.equal((photo.data as { field: string }).field, 'photo');
		const name = await post(save, house, id, form({ name: '' }));
		assert.equal((name.data as { field: string }).field, 'name');
		assert.equal(getRecipe(house.householdId, id)!.name, 'Suppe');
	});
});

describe('a library that is full', () => {
	it('says so above the form, or on a page for a copy, and keeps no photo', async () => {
		const house = makeHousehold();
		const { householdId, owner } = house;
		const id = createRecipe(householdId, owner.id, input('Suppe'));
		const rows = Array.from({ length: LIMITS.recipes }, (_, n) => ({ householdId, name: `R${n}` }));
		db.insert(tables.recipes).values(rows).run();
		const before = photos();

		for (const save of [created.save, imported.save]) {
			const body = form({ name: 'Over', photo: await picture() });
			const refused = await post(save, house, id, body);
			assert.equal(refused.status, 409);
			assert.equal((refused.data as { field: string }).field, 'name');
		}
		assert.equal((await post(recipe.duplicate, house, id)).status, 409);
		assert.deepEqual(photos(), before);
	});
});

describe('duplicating a recipe', () => {
	it('names the copy in the reader’s language', async () => {
		const house = makeHousehold();
		const id = createRecipe(house.householdId, house.owner.id, input('Gulasch'));
		await post(recipe.duplicate, house, id, undefined, 'de');
		await post(recipe.duplicate, house, id, undefined, 'en');
		assert.deepEqual(
			listRecipes(house.householdId)
				.map((one) => one.name)
				.sort(),
			['Gulasch', 'Gulasch (Kopie)', 'Gulasch (copy)']
		);
	});

	it('trims a long name rather than the word', async () => {
		const house = makeHousehold();
		const id = createRecipe(house.householdId, house.owner.id, input('x'.repeat(RECIPE_NAME_MAX)));
		const { to } = await post(recipe.duplicate, house, id, undefined, 'de');
		const copy = getRecipe(house.householdId, to!.split('/').at(-1)!)!;
		assert.equal(copy.name.length, RECIPE_NAME_MAX);
		assert.ok(copy.name.endsWith('x (Kopie)'));
	});
});
