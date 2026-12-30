/**
 * An import's draft, kept in this tab under its id until it is saved or
 * discarded (→ plan 45, `utils/recipe-review.ts` for what is in it). Storage can
 * be refused (a private window) or full: each caller says what that means there.
 */
import { draftKey, readStored, type StoredImport } from '$lib/utils/recipe-review';

/** False when there was nowhere to keep it. */
export function keepDraft(id: string, value: StoredImport): boolean {
	try {
		sessionStorage.setItem(draftKey(id), JSON.stringify(value));
		return true;
	} catch {
		return false;
	}
}

/** The draft of that id, or null: never kept here, dropped since, or unreadable. */
export function readDraft(id: string): StoredImport | null {
	try {
		return readStored(sessionStorage.getItem(draftKey(id)));
	} catch {
		return null;
	}
}

export function dropDraft(id: string): void {
	try {
		sessionStorage.removeItem(draftKey(id));
	} catch {
		// Nothing to drop.
	}
}
