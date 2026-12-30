/**
 * What the app's forms do with an action's answer. A refusal comes back as
 * `fail(…, { error })`, a sentence already in the reader's language, and is
 * said beside the form that was refused, never read off `page.form`: that one
 * belongs to whichever form posted last, and would paint a stale complaint onto
 * a perfectly good sheet.
 */
import type { ActionResult, SubmitFunction } from '@sveltejs/kit';
import { announce } from './announce.svelte';

/** The sentence a refusal came with; `fallback` when it brought none. */
export function failureMessage(result: ActionResult, fallback: string): string;
export function failureMessage(result: ActionResult, fallback?: string): string | undefined;
export function failureMessage(result: ActionResult, fallback?: string): string | undefined {
	const error = result.type === 'failure' ? result.data?.error : undefined;
	return typeof error === 'string' ? error : fallback;
}

type Options = {
	/**
	 * What a screen reader hears once it worked: the sheet closes, and nothing
	 * else says so (→ `announce`). `null` where the answer is heard anyway, a new
	 * page or a line of its own. A function is asked as the form is sent, while
	 * the thing still has its name; `action` tells two buttons of one form apart.
	 */
	said: string | null | ((action: URL) => string | null);
	/** Said when the action refused without a sentence. */
	fallback?: string;
	/** What the action returned. The page is up to date by now. */
	onsuccess?: (data: Record<string, unknown>) => void;
};

/**
 * One submit at a time, for a form in a sheet: `use:enhance={form.enhance}`,
 * `disabled={form.busy}`, `<FormError message={form.error} />`. The fields
 * keep what was typed, so a refused name can be corrected rather than retyped.
 * A flow with an answer of its own takes `failureMessage` alone.
 */
export function sheetSubmit({ said, fallback, onsuccess }: Options) {
	let busy = $state(false);
	let error = $state<string | undefined>();
	let field = $state<string | undefined>();

	const enhance: SubmitFunction = ({ action }) => {
		busy = true;
		error = undefined;
		field = undefined;
		const words = typeof said === 'function' ? said(action) : said;
		return async ({ result, update }) => {
			await update({ reset: false });
			busy = false;
			if (result.type === 'failure') {
				error = failureMessage(result, fallback);
				field = typeof result.data?.field === 'string' ? result.data.field : undefined;
			} else if (result.type === 'success') {
				if (words) announce(words);
				onsuccess?.(result.data ?? {});
			}
		};
	};

	return {
		get busy() {
			return busy;
		},
		get error() {
			return error;
		},
		/** The field the refusal is about, where the action names one. */
		get field() {
			return field;
		},
		/** For a form that is put away and shown again: without its last refusal. */
		clear() {
			error = undefined;
			field = undefined;
		},
		enhance
	};
}
