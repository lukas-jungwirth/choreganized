/**
 * The actions a list's rows, its add field and its sheets post to, shared by
 * the two screens that show them: the overview `/shopping` and an opened list
 * `/shopping/[listId]` (plan 36). Spread into each route's `actions`, like
 * `meal-actions.ts`: one sheet, one answer, wherever it was opened from. Each
 * is still one service call (→ docs/ARCHITECTURE.md "Server patterns").
 */
import { fail, type RequestEvent } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { UNIT_WORD_MAX } from '$lib/utils/amounts';
import { LIST_KINDS, parseQuickAdd } from '$lib/utils/lists';
import {
	ITEM_NAME_MAX,
	STORE_NAME_MAX,
	suggestionKey,
	TOTAL_QUANTITY_MAX
} from '$lib/utils/shopping';
import {
	BadField,
	formAction,
	readId,
	readIds,
	readJson,
	readNumber,
	readOneOf,
	readText
} from './form';
import { requireMember } from './guards';
import {
	addItem,
	createStore,
	deleteItem,
	deleteStore,
	listItemNames,
	listStores,
	quickAddItem,
	renameStore,
	reorderItems,
	resetList,
	setChecked,
	setStoreKind,
	undoReset,
	updateItem,
	type ResetTick
} from './services/shopping';

function readName(form: FormData): string {
	const name = readText(form, 'name', { max: ITEM_NAME_MAX });
	if (!name) throw new BadField('name', (m) => m.errors.shopping.itemName);
	return name;
}

/** "" means no quantity. A row may hold more than its field would take (→ `TOTAL_QUANTITY_MAX`). */
function readAmount(form: FormData) {
	return {
		quantity: readNumber(form, 'quantity', { min: 0, max: TOTAL_QUANTITY_MAX }),
		unit: readText(form, 'unit', { max: UNIT_WORD_MAX })
	};
}

function readListName(form: FormData): string {
	const name = readText(form, 'name', { max: STORE_NAME_MAX });
	if (!name) throw new BadField('name', (m) => m.errors.shopping.storeName);
	return name;
}

/**
 * "" is "Other", a real target; a missing field is "wherever quick-add goes"
 * (the first list → services/shopping.ts).
 */
function readStoreId(form: FormData): string | null | undefined {
	return form.has('storeId') ? readId(form, 'storeId') || null : undefined;
}

/**
 * What Start over took away, as the undo bar hands it back: a JSON array of
 * `{ id, checkedAt, by }`. Shape only; the service decides what may be restored.
 */
function readTicks(form: FormData): ResetTick[] {
	const raw = readJson(form, 'ticks', { maxChars: 200_000 });
	if (!Array.isArray(raw)) return [];
	return raw
		.slice(0, 500)
		.flatMap((tick) =>
			tick &&
			typeof tick.id === 'string' &&
			typeof tick.checkedAt === 'number' &&
			(tick.by === null || typeof tick.by === 'string')
				? [{ id: tick.id, checkedAt: tick.checkedAt, by: tick.by }]
				: []
		);
}

export const shoppingActions = {
	/**
	 * The add field and the sheet [3a] both post here. The field says so
	 * (`quick`): its line may carry an amount at either end ("Gurken x3", plan
	 * 37) unless it says `literal`, a known name keeps the
	 * household's spelling ("milk" → "Milk"), and a name under "{n} bought" on
	 * the target list is put back rather than added twice (plan 36).
	 */
	add: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);

		const name = readName(form);
		const storeId = readStoreId(form);

		if (!form.has('quick')) {
			addItem(householdId, member.id, { name, ...readAmount(form), storeId });
			return { added: true };
		}

		// The amount is read here again, never taken from the browser (plan 37):
		// the same rules the field's chip showed, and the same known names, so a
		// line the household uses as a name is never split. The chip switched
		// off (`literal`) means the line is the name, exactly as typed.
		const names = listItemNames(householdId);
		const parsed = form.has('literal')
			? { name, quantity: null, unit: null }
			: parseQuickAdd(name, new Set(names.map((row) => suggestionKey(row.name))));
		const key = suggestionKey(parsed.name);
		const known = names.find((row) => suggestionKey(row.name) === key);
		const lists = listStores(householdId);
		const kindOf = (id: string | null | undefined) =>
			lists.find((list) => list.id === id)?.kind ?? 'buy';

		// The field posts the list its icon shows. Without JavaScript it posts
		// none, and a known name goes where it went last, unless that list is a
		// checklist now: the rule the icon follows (→ `utils/lists` `listTarget`).
		// Only a shopping list that still exists; a deleted one is no memory at all.
		const remembered = lists.find((list) => list.id === known?.storeId && list.kind === 'buy')?.id;
		const target = storeId !== undefined ? storeId : remembered;

		// A checklist's rows are not the household's shopping words (plan 36
		// step 2), so they are not respelled after them either.
		const respell = kindOf(target) === 'buy' ? known?.name : undefined;

		const result = quickAddItem(householdId, member.id, {
			name: respell ?? parsed.name,
			quantity: parsed.quantity,
			unit: parsed.unit,
			storeId: target
		});

		// What happened, so the field can say it when nothing new appeared: a row
		// already there grew, or was there with nothing to change.
		return {
			added: true,
			effect: result.effect,
			name: result.name,
			quantity: result.quantity,
			unit: result.unit
		};
	}),

	update: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		updateItem(householdId, readId(form, 'id'), {
			name: readName(form),
			...readAmount(form),
			storeId: readStoreId(form) ?? null
		});

		return { updated: true };
	}),

	/**
	 * `checked` is the state the row wants to be in, not a flip: two taps racing
	 * each other then settle on an answer instead of undoing one another.
	 */
	toggle: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const checked = readOneOf(form, 'checked', ['true', 'false']) === 'true';
		setChecked(householdId, readId(form, 'id'), member.id, checked);

		return { toggled: true };
	}),

	delete: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		deleteItem(householdId, readId(form, 'id'));

		return { deleted: true };
	}),

	/**
	 * A list's new walking order after a drag: its storeId ("" for "Other") and
	 * its item ids, in order, as one comma-separated field. The service is what
	 * guards which of those ids may actually move.
	 */
	reorder: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		reorderItems(householdId, readStoreId(form) ?? null, readIds(form, 'ids', { max: 2_000 }));

		return { reordered: true };
	}),

	/** New list [L6]: answers with its id, and the sheet opens it. */
	createList: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		const list = createStore(
			householdId,
			readListName(form),
			readId(form, 'icon') || null,
			readOneOf(form, 'kind', LIST_KINDS) ?? 'buy'
		);

		return { listId: list.id };
	}),

	/**
	 * Rename a list, change its icon and its kind (the ⋯ on an opened list). The
	 * sheet has already asked, if changing the kind moves ticked rows.
	 */
	editList: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		const id = readId(form, 'id');
		const kind = readOneOf(form, 'kind', LIST_KINDS);
		renameStore(householdId, id, readListName(form), readId(form, 'icon') || null);
		if (kind) setStoreKind(householdId, id, kind);

		return { listId: id };
	}),

	/**
	 * Delete a list, from its edit sheet (Manage lists or an opened list's ⋯).
	 * A shopping list's items move to "Other"; a checklist's rows go with it
	 * (→ `deleteStore`). The sheet has asked first.
	 */
	deleteList: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		return { deleted: deleteStore(householdId, readId(form, 'id')) };
	}),

	/**
	 * Start over (plan 36 [L4]): every tick on a checklist, gone in one go.
	 * Answers with what it took away, for the undo bar.
	 */
	resetList: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const result = resetList(householdId, member.id, readId(form, 'id'));
		if (!result) return fail(404, { error: catalog(event.locals.locale).shopping.lists.notFound });

		return { reset: result };
	}),

	/** The undo bar's way back from Start over. */
	undoReset: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();

		const restored = undoReset(householdId, readId(form, 'id'), readTicks(form));

		return { restored };
	})
};
