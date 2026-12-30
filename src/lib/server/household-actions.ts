/**
 * What the screens that write to the household itself share: Settings, its AI
 * connections (→ `ai-actions.ts`) and onboarding.
 */
import { fail } from '@sveltejs/kit';
import type { Messages } from '$lib/i18n';
import { isMemberColor } from '$lib/member-colors';
import { DISPLAY_NAME_MAX, HOUSEHOLD_NAME_MAX } from '$lib/utils/household';
import { BadField, readId, readText } from './form';
import { HouseholdError } from './services/household';

/**
 * The service's refusals, in Settings' words. Everything else is rethrown —
 * an unexpected failure is a 500, not a form error nobody can act on.
 * Members says some of them otherwise and keeps its own (→ `settings/members`).
 */
export function refuse(cause: unknown, m: Messages) {
	if (cause instanceof HouseholdError) {
		switch (cause.code) {
			case 'color-taken':
				return fail(409, { error: m.errors.household['color-taken'] });
			case 'not-owner':
				return fail(403, { error: m.errors.household['not-owner'] });
			case 'transfer-first':
				return fail(409, { error: m.errors.household['transfer-first'] });
			case 'stale-roster':
				return fail(409, { error: m.errors.household['stale-roster'] });
			case 'last-tab':
				return fail(409, { error: m.errors.household['last-tab'] });
			case 'not-member':
				// Removed from the household between loading this page and posting.
				return fail(404, { error: m.errors.household['not-member'] });
		}
	}
	throw cause;
}

/** The household's name, as onboarding and Settings ask for it. */
export function readHouseholdName(form: FormData, key: string): string {
	const name = readText(form, key, { max: HOUSEHOLD_NAME_MAX });
	if (!name) throw new BadField(key, (m) => m.errors.householdName);
	return name;
}

/**
 * A member's name and colour, as the profile sheet and both ways into a
 * household post them, with a sentence for each that is wrong.
 */
export function readProfile(form: FormData, m: Messages) {
	const name = orSentence(m, () => {
		const typed = readText(form, 'displayName', { max: DISPLAY_NAME_MAX });
		if (!typed) throw new BadField('displayName', () => m.errors.displayName);
		return typed;
	});
	const color = orSentence(m, () => {
		const picked = readId(form, 'color');
		if (!isMemberColor(picked)) throw new BadField('color', () => m.errors.pickColour);
		return picked;
	});
	return {
		displayName: name.value,
		color: color.value,
		errors: { displayName: name.error, color: color.error }
	};
}

/** For a form that says what is wrong beside each field: what was read, or the sentence. */
export function orSentence(m: Messages, read: () => string): { value: string; error?: string } {
	try {
		return { value: read() };
	} catch (cause) {
		if (!(cause instanceof BadField)) throw cause;
		return { value: '', error: cause.say(m) };
	}
}
