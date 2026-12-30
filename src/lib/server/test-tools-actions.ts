/**
 * Settings → Test environment (→ SPEC §12): fill and empty a tab, start over.
 * `requireTestTools` keeps all three off the household's deploy.
 */
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { catalog } from '$lib/i18n';
import { isTabKey, TAB_KEYS, type TabKey } from '$lib/utils/tabs';
import { formAction, readId } from './form';
import { requireTestTools } from './guards';
import { emptyTabs, fillTabs, startOver } from './services/test-tools';

/** The tabs a test-data button is about: one by name, or `all` of them. */
function testDataTabs(value: string): readonly TabKey[] | null {
	if (value === 'all') return TAB_KEYS;
	return isTabKey(value) ? [value] : null;
}

export const testToolsActions = {
	/** Test data [→ SPEC §12]: one tab, or all four, replaced with the demo data. */
	fillTestData: formAction(async (event: RequestEvent) => {
		const { householdId, member } = requireTestTools(event);
		const tabs = testDataTabs(readId(await event.request.formData(), 'tab'));
		if (!tabs) return fail(400, {});

		fillTabs(householdId, member.id, tabs);
		return { testData: 'filled' as const };
	}),

	/** …or emptied, down to the three lists onboarding makes. */
	emptyTestData: formAction(async (event: RequestEvent) => {
		const { householdId } = requireTestTools(event);
		const tabs = testDataTabs(readId(await event.request.formData(), 'tab'));
		if (!tabs) return fail(400, {});

		const lists = catalog(event.locals.locale).shopping.stores.defaults;
		emptyTabs(householdId, tabs, [lists.grocery, lists.drugstore, lists.hardware]);
		return { testData: 'emptied' as const };
	}),

	/** The household goes, for everyone in it; the accounts stay (→ SPEC §12). */
	startOver: formAction(async (event: RequestEvent) => {
		const { householdId, user } = requireTestTools(event);

		// The confirm named one household. Another phone may have started over since,
		// and then this page would delete the new one unseen (cf. `expectDelete`).
		if (readId(await event.request.formData(), 'household') !== householdId) {
			const { startOver: t } = catalog(event.locals.locale).settings.testTools;
			return fail(409, { error: t.stale });
		}

		startOver(householdId, user.id);
		redirect(303, '/onboarding');
	})
};
