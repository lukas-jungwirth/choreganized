/**
 * Settings → AI features [6a] (→ plan 20, SPEC §6): the connections and the
 * household's standing instructions. Mounted by the settings route.
 */
import { fail, type RequestEvent } from '@sveltejs/kit';
import {
	AI_INSTRUCTIONS_MAX,
	AI_KEY_MAX,
	AI_MODEL_MAX,
	isAiProvider,
	isAiSlot,
	looksLikeApiKey,
	looksLikeModelId
} from '$lib/ai';
import { catalog } from '$lib/i18n';
import { formAction, readId, readOneOf, readText } from './form';
import { requireMember } from './guards';
import { refuse } from './household-actions';
import {
	aiErrorMessage,
	AiSettingsError,
	listAiModels,
	removeAiConnection,
	saveAiConnection,
	setAiInstructions,
	testAiConnection
} from './services/ai';
import { HouseholdError } from './services/household';

export const aiActions = {
	/**
	 * Save one AI connection [6a] (→ plan 20, SPEC §6): provider, model, and —
	 * unless the owner is only changing the model — a new key. Owner-only, which
	 * the service enforces (→ DECISIONS #10); the shape checks here are loose on
	 * purpose, because the model list the sheet loaded with this key was the real
	 * check.
	 */
	saveAiConnection: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);
		const t = m.settings.ai.connection;

		const slot = readId(form, 'slot');
		const provider = readId(form, 'provider');
		const key = readText(form, 'key', { max: AI_KEY_MAX }) ?? '';
		const model = readText(form, 'model', { max: AI_MODEL_MAX }) ?? '';
		const vision = readOneOf(form, 'vision', ['1', '0']);

		if (!isAiSlot(slot) || !isAiProvider(provider)) return fail(400, { aiError: t.invalidKey });
		if (key && !looksLikeApiKey(key)) return fail(400, { aiError: t.invalidKey });
		if (!looksLikeModelId(model)) return fail(400, { aiError: t.invalidModel });

		try {
			saveAiConnection(householdId, member.id, slot, {
				provider,
				apiKey: key || null,
				model,
				vision: vision === null ? null : vision === '1'
			});
		} catch (cause) {
			if (cause instanceof AiSettingsError) return fail(400, { aiError: t.invalidKey });
			return refuse(cause, m);
		}

		return { aiSaved: true };
	}, 'aiError'),

	/** Remove one connection; removing the main one promotes the backup. Owner-only. */
	removeAiConnection: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const slot = readId(form, 'slot');
		if (!isAiSlot(slot)) return fail(400, {});

		try {
			removeAiConnection(householdId, member.id, slot);
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		return { aiRemoved: true };
	}),

	/**
	 * The provider's live model list for the sheet's picker — and the key check
	 * before anything is saved: a refused key comes back as the provider's
	 * "refused the key" here. Owner-only, like the save it prepares. Returns ids
	 * and labels only; the key goes no further than the provider.
	 */
	aiModels: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);

		const slot = readId(form, 'slot');
		const provider = readId(form, 'provider');
		const key = readText(form, 'key', { max: AI_KEY_MAX }) ?? '';
		if (!isAiSlot(slot) || !isAiProvider(provider))
			return fail(400, { aiModelsError: m.ai.error.failed('') });
		if (key && !looksLikeApiKey(key)) {
			return fail(400, { aiModelsError: m.settings.ai.connection.invalidKey });
		}

		try {
			const listing = await listAiModels(householdId, member.id, slot, provider, key || null);
			return { aiModels: { provider, ...listing } };
		} catch (cause) {
			if (cause instanceof AiSettingsError) {
				return fail(400, { aiModelsError: m.settings.ai.connection.needKey });
			}
			if (cause instanceof HouseholdError) return refuse(cause, m);
			return fail(422, { aiModelsError: aiErrorMessage(cause, m) });
		}
	}, 'aiModelsError'),

	/**
	 * Test a saved connection against the live API [6a] — a green "connection
	 * works" or the reason it doesn't, changing nothing. Not owner-gated: the
	 * sheet is owner-only UI, but a test mutates no data (it spends one tiny call).
	 */
	testAiConnection: formAction(async (event: RequestEvent) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);
		const slot = readId(form, 'slot');
		if (!isAiSlot(slot)) return fail(400, { aiTestError: m.ai.error.noKey });

		try {
			await testAiConnection(householdId, slot);
		} catch (cause) {
			return fail(422, { aiTestError: aiErrorMessage(cause, m), slot });
		}

		return { aiTestOk: true, slot };
	}, 'aiTestError'),

	/**
	 * The household's standing instructions for every AI import (→ plan 22).
	 * Owner-only like the connections — they shape every member's imports — and
	 * cleaned in the service, whatever arrives here. Empty clears them.
	 */
	saveAiInstructions: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		try {
			setAiInstructions(
				householdId,
				member.id,
				readText(form, 'instructions', { max: AI_INSTRUCTIONS_MAX })
			);
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		return { aiInstructionsSaved: true };
	})
};
