/**
 * Settings [6a] (→ SPEC §6) — the screen everything about *you* and about the
 * house hangs off: profile, notifications, the holiday pause, the household's
 * name, and the two ways out (sign out, leave).
 *
 * Plan 05 stood this route up with the Notifications section alone, because
 * enabling push is a per-device decision that needed a permanent home. Plan 10
 * fills in the rest. Every action is a form action calling one service function
 * — the role checks live in `services/household.ts`, so an action that forgot
 * to ask still can't rename someone else's house.
 */
import { error, fail, redirect } from '@sveltejs/kit';
import {
	catalog,
	DEFAULT_LOCALE,
	isLocale,
	LOCALE_COOKIE,
	LOCALE_COOKIE_MAX_AGE,
	negotiateLocale,
	type Messages
} from '$lib/i18n';
import { isMemberColor } from '$lib/member-colors';
import { adminMode, enterAdminMode, isAdmin, leaveAdminMode } from '$lib/server/admin';
import { requireMember, requireTestTools } from '$lib/server/guards';
import { legalLinks } from '$lib/server/legal';
import { pushConfigured, sendTestNotification, type NotificationPref } from '$lib/server/push';
import {
	aiErrorMessage,
	AiSettingsError,
	getAiStatus,
	listAiModels,
	removeAiConnection,
	saveAiConnection,
	setAiInstructions,
	testAiConnection
} from '$lib/server/services/ai';
import {
	addGuestAction,
	currencyAction,
	guestLinkAction,
	removeGuestAction,
	renewGuestLinkAction,
	splitDefaultAction,
	updateGuestAction
} from '$lib/server/expense-actions';
import { seriesByMember, seriesByPerson } from '$lib/server/services/expense-recurrences';
import {
	balancesByMember,
	balancesOf,
	getExpenseSettings,
	listLedger,
	listPeople
} from '$lib/server/services/expenses';
import { FeedbackError, submitFeedback, syncFeedback } from '$lib/server/services/feedback';
import {
	getHousehold,
	HouseholdError,
	leaveHousehold,
	renameHousehold,
	setLocale,
	setNotificationPref,
	updateProfile
} from '$lib/server/services/household';
import { listStaples, pinStaples, recipeNames, removeStaple } from '$lib/server/services/pantry';
import { countSightings } from '$lib/server/services/raccoons';
import {
	addUnit,
	existingUnit,
	listUnits,
	removeUnit,
	UnitError
} from '$lib/server/services/units';
import { UNIT_WORD_MAX } from '$lib/utils/amounts';
import { setAway } from '$lib/server/services/tasks';
import { appVersion } from '$lib/server/version';
import { setTab, setTabOrder, tabContents } from '$lib/server/services/tabs';
import { emptyTabs, fillTabs, startOver } from '$lib/server/services/test-tools';
import { hasTestTools } from '$lib/server/stage';
import { isTheme, THEME_COOKIE, THEME_COOKIE_MAX_AGE } from '$lib/theme';
import { birthdayFrom } from '$lib/utils/birthday';
import { isCalendarDate, todayIn } from '$lib/utils/dates';
import { ALBUM_SIZE } from '$lib/utils/raccoon-album';
import { FEEDBACK_BODY_MAX, isFeedbackKind } from '$lib/utils/feedback';
import { isAiProvider, isAiSlot, looksLikeApiKey, looksLikeModelId } from '$lib/ai';
import { DISPLAY_NAME_MAX, HOUSEHOLD_NAME_MAX } from '$lib/utils/household';
import { isTabKey, TAB_KEYS, type TabKey } from '$lib/utils/tabs';
import type { Actions, PageServerLoad } from './$types';

/** The switches [6a] draws, and the columns `push.ts` filters sends on. */
const PREFS: NotificationPref[] = [
	'notifyTaskReminders',
	'notifyOverdueNudges',
	'notifyShoppingUpdates',
	'notifyShopClosures',
	'notifyExpenses',
	'notifyBirthdays'
];

function isPref(value: unknown): value is NotificationPref {
	return typeof value === 'string' && PREFS.includes(value as NotificationPref);
}

/** The tabs a test-data button is about: one by name, or `all` of them. */
function testDataTabs(value: unknown): readonly TabKey[] | null {
	if (value === 'all') return TAB_KEYS;
	return isTabKey(value) ? [value] : null;
}

/**
 * The service's refusals, in this screen's words. Everything else is rethrown —
 * an unexpected failure is a 500, not a form error nobody can act on.
 *
 * The parameter is `cause`, not `error`: `error` is SvelteKit's own helper,
 * imported above, and a catch clause that shadows it is one edit away from
 * calling the caught value.
 */
function refuse(cause: unknown, m: Messages) {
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

export const load: PageServerLoad = (event) => {
	const { user, member, householdId } = requireMember(event);

	// The household, the roster and `today` come from the `(app)` layout — this
	// load only adds what is nobody else's business: the sign-in identity and
	// this member's own preferences.
	return {
		/** The raccoon album row under the profile card: "17 of 39" (→ plan 35). */
		album: { found: countSightings(householdId, member.id), total: ALBUM_SIZE },
		/** Settings → Units: the words the household added to the unit list (→ plan 46). */
		units: listUnits(householdId),
		/** Settings → Always at home, and the names its add field offers (→ SPEC §4.8). */
		staples: listStaples(householdId),
		stapleNames: recipeNames(householdId),
		email: user.email,
		/** About → Privacy and Imprint, each only if the deploy set its text (→ SPEC §13). */
		legal: legalLinks(),
		// Which provider and model each AI slot uses, and a masked hint — never the
		// key itself (→ SPEC §6, plan 20). Members see it read-only; only the owner
		// can change it.
		ai: getAiStatus(householdId),
		/**
		 * Settings → Expenses (→ SPEC §11.10), and the reader's own balance for the
		 * leave confirm, which says what leaving would leave behind (→ §11.13).
		 */
		expenses: (() => {
			const settings = getExpenseSettings(householdId);
			const people = listPeople(householdId);
			return {
				people,
				/** Where each guest stands [G4], and what removing them would stop [G5]. */
				balances: balancesOf(people, listLedger(householdId, people)).byPerson,
				series: seriesByPerson(householdId),
				currency: settings.currency,
				currencyLocked: settings.hasExpenses,
				splitDefault: settings.splitDefault,
				myBalance: balancesByMember(householdId)[member.id] ?? 0,
				/** The series leaving would stop (→ SPEC §11.13). */
				mySeries: seriesByMember(householdId)[member.id] ?? []
			};
		})(),
		/** How much sits behind each tab, for the confirm that turns one off (→ SPEC §14). */
		tabContents: tabContents(householdId),
		prefs: {
			notifyTaskReminders: member.notifyTaskReminders,
			notifyOverdueNudges: member.notifyOverdueNudges,
			notifyShoppingUpdates: member.notifyShoppingUpdates,
			notifyShopClosures: member.notifyShopClosures,
			notifyExpenses: member.notifyExpenses,
			notifyBirthdays: member.notifyBirthdays
		},
		/** The stored choice, not the resolved language: null is "System" [6a]. */
		chosenLocale: member.locale,
		/**
		 * Same shape for the theme, and here the stored choice is the *whole*
		 * story — null is "System", and what that resolves to is a question only
		 * the browser can answer (→ `components/settings/ThemeSheet.svelte`).
		 */
		chosenTheme: event.locals.theme,
		/**
		 * What "System" would actually resolve to — the header alone, *ignoring*
		 * the choice and the cookie. `event.locals.locale` is the wrong number to
		 * show there: with English chosen on a German phone it reads back
		 * "currently English", which is the one thing that row must not say.
		 */
		deviceLocale: negotiateLocale(event.request.headers.get('accept-language')) ?? DEFAULT_LOCALE,
		/**
		 * Which build a feedback report sent from this page will say it came from
		 * (→ `server/version.ts`). The sheet names it *before* sending, because
		 * saying what travels with a report is the honest way to collect it.
		 */
		appVersion: appVersion().label,
		/** The Test environment group (→ SPEC §12): admin mode, and never on the household's deploy. */
		testTools: adminMode(event) && hasTestTools() ? { householdId } : null
	};
};

export const actions: Actions = {
	/** Settings → Expenses: the currency (owner) and the default split (→ SPEC §11.10). */
	currency: currencyAction,
	splitDefault: splitDefaultAction,
	/** …and its Guests group [G4] [G5] (→ SPEC §11.15). */
	addGuest: addGuestAction,
	updateGuest: updateGuestAction,
	guestLink: guestLinkAction,
	renewGuestLink: renewGuestLinkAction,
	removeGuest: removeGuestAction,

	/** Name, colour and birthday [6a] — always your own membership (→ SPEC §6 "Account"). */
	profile: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const m = catalog(event.locals.locale);
		const displayName = String(form.get('displayName') ?? '').trim();
		const color = String(form.get('color') ?? '');

		if (!displayName) return fail(400, { error: m.errors.displayName });
		if (displayName.length > DISPLAY_NAME_MAX) {
			return fail(400, { error: m.errors.keepUnder(DISPLAY_NAME_MAX) });
		}
		if (!isMemberColor(color)) return fail(400, { error: m.errors.pickColour });

		const birthday = birthdayFrom(
			String(form.get('birthdayDay') ?? ''),
			String(form.get('birthdayMonth') ?? '')
		);
		// Named, so the sheet puts the reason under the birthday, not the name.
		if (birthday === undefined) return fail(400, { error: m.errors.birthday, field: 'birthday' });

		try {
			updateProfile(householdId, member.id, { displayName, color, birthday });
		} catch (cause) {
			return refuse(cause, m);
		}

		return { profileSaved: true };
	},

	/**
	 * One preference switch. An unchecked checkbox posts nothing at all, which
	 * is the "off" — the same reading `?/create` gives the rotate toggle.
	 */
	notify: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const pref = form.get('pref');
		if (!isPref(pref)) {
			return fail(400, { error: catalog(event.locals.locale).errors.tasks.notANotification });
		}

		setNotificationPref(householdId, member.id, pref, form.get('enabled') !== null);

		return { prefSaved: true };
	},

	/**
	 * The UI language (→ SPEC §6). An unrecognised value — including the empty
	 * string the "System" row posts — is the absence of a choice, which is a real
	 * setting: it leaves the column NULL so every device follows its own
	 * `Accept-Language` (→ hooks.server.ts).
	 *
	 * The cookie is written alongside so a *signed-out* screen speaks the same
	 * language (login, an invite link), and so the very first paint after a
	 * switch is already right — before any session lookup has happened. Choosing
	 * "System" clears it, or the phone's own language would stop mattering.
	 *
	 * The sheet reloads the document itself once this returns, rather than
	 * patching the page it is sitting on — `<html lang>` and every string already
	 * rendered have to change with it (→ `components/settings/LanguageSheet.svelte`).
	 */
	language: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const value = form.get('locale');
		const locale = isLocale(value) ? value : null;

		setLocale(householdId, member.id, locale);

		if (locale) {
			// Server-read only (→ hooks.server.ts), so it keeps SvelteKit's httpOnly
			// default rather than opting out of it for no reader.
			event.cookies.set(LOCALE_COOKIE, locale, {
				path: '/',
				maxAge: LOCALE_COOKIE_MAX_AGE,
				sameSite: 'lax'
			});
		} else {
			event.cookies.delete(LOCALE_COOKIE, { path: '/' });
		}

		return { languageSaved: true };
	},

	/**
	 * Light, dark, or follow the device (→ SPEC §6). The cookie *is* the setting
	 * here — there is no column behind it, because a theme is a property of the
	 * screen you are reading on and not of the person or the house
	 * (→ DECISIONS #119).
	 *
	 * An unrecognised value — including the empty string the "System" row posts —
	 * deletes it, which is how "follow the device" is stored: only the absence of
	 * the cookie leaves `color-scheme: light dark` in charge (→ app.css).
	 *
	 * Unlike `?/language` this needs no reload. Nothing rendered changes — the
	 * palette is entirely custom properties, so re-running the loads is enough to
	 * repaint (→ `components/settings/ThemeSheet.svelte`).
	 */
	theme: async (event) => {
		// Not household data, but the settings screen is behind the guard and a
		// signed-out POST here has no business being answered.
		requireMember(event);
		const form = await event.request.formData();

		const value = form.get('theme');

		if (isTheme(value)) {
			// Read on the server to stamp `<html data-theme>` (→ hooks.server.ts), so
			// it keeps SvelteKit's httpOnly default like the locale cookie.
			event.cookies.set(THEME_COOKIE, value, {
				path: '/',
				maxAge: THEME_COOKIE_MAX_AGE,
				sameSite: 'lax'
			});
		} else {
			event.cookies.delete(THEME_COOKIE, { path: '/' });
		}

		return { themeSaved: true };
	},

	/**
	 * The holiday pause — the same service call the snooze sheet's toggle makes
	 * (→ SPEC §5.5), so the two controls are one state.
	 */
	away: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		// Actions can't reach the layout's copy of the clock, so they ask again —
		// and "today" stays the household's business, not the phone's.
		const household = getHousehold(householdId);
		if (!household) error(500, catalog(event.locals.locale).errors.householdMissing);

		const until = form.get('until');
		setAway(
			householdId,
			member.id,
			isCalendarDate(until) ? until : null,
			todayIn(household.timezone)
		);

		return { awaySaved: true };
	},

	/** One tab on or off, for the whole household (→ SPEC §14). Owner-only, in the service. */
	feature: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const tab = form.get('tab');
		if (!isTabKey(tab)) return fail(400, {});

		try {
			setTab(householdId, member.id, tab, form.get('on') !== null);
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		return { featureSaved: true };
	},

	/** This member's own order of the tabs they see, first to last (→ SPEC §14). */
	tabOrder: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		setTabOrder(householdId, member.id, [...new Set(form.getAll('tab').filter(isTabKey))]);

		return { tabOrderSaved: true };
	},

	/** Owner-only; the service is what enforces that (→ DECISIONS #10). */
	renameHousehold: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const m = catalog(event.locals.locale);
		const name = String(form.get('name') ?? '').trim();
		if (!name) return fail(400, { error: m.errors.householdName });
		if (name.length > HOUSEHOLD_NAME_MAX) {
			return fail(400, { error: m.errors.keepUnder(HOUSEHOLD_NAME_MAX) });
		}

		try {
			renameHousehold(householdId, member.id, name);
		} catch (cause) {
			return refuse(cause, m);
		}

		return { renamed: true };
	},

	/**
	 * Save one AI connection [6a] (→ plan 20, SPEC §6): provider, model, and —
	 * unless the owner is only changing the model — a new key. Owner-only, which
	 * the service enforces (→ DECISIONS #10); the shape checks here are loose on
	 * purpose, because the model list the sheet loaded with this key was the real
	 * check.
	 */
	saveAiConnection: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);
		const t = m.settings.ai.connection;

		const slot = form.get('slot');
		const provider = form.get('provider');
		const key = String(form.get('key') ?? '').trim();
		const model = String(form.get('model') ?? '').trim();
		const vision = form.get('vision');

		if (!isAiSlot(slot) || !isAiProvider(provider)) return fail(400, { aiError: t.invalidKey });
		if (key && !looksLikeApiKey(key)) return fail(400, { aiError: t.invalidKey });
		if (!looksLikeModelId(model)) return fail(400, { aiError: t.invalidModel });

		try {
			saveAiConnection(householdId, member.id, slot, {
				provider,
				apiKey: key || null,
				model,
				vision: vision === '1' ? true : vision === '0' ? false : null
			});
		} catch (cause) {
			if (cause instanceof AiSettingsError) return fail(400, { aiError: t.invalidKey });
			return refuse(cause, m);
		}

		return { aiSaved: true };
	},

	/** Remove one connection; removing the main one promotes the backup. Owner-only. */
	removeAiConnection: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const slot = form.get('slot');
		if (!isAiSlot(slot)) return fail(400, {});

		try {
			removeAiConnection(householdId, member.id, slot);
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		return { aiRemoved: true };
	},

	/**
	 * The provider's live model list for the sheet's picker — and the key check
	 * before anything is saved: a refused key comes back as the provider's
	 * "refused the key" here. Owner-only, like the save it prepares. Returns ids
	 * and labels only; the key goes no further than the provider.
	 */
	aiModels: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);

		const slot = form.get('slot');
		const provider = form.get('provider');
		const key = String(form.get('key') ?? '').trim();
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
	},

	/**
	 * Test a saved connection against the live API [6a] — a green "connection
	 * works" or the reason it doesn't, changing nothing. Not owner-gated: the
	 * sheet is owner-only UI, but a test mutates no data (it spends one tiny call).
	 */
	testAiConnection: async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);
		const slot = form.get('slot');
		if (!isAiSlot(slot)) return fail(400, { aiTestError: m.ai.error.noKey });

		try {
			await testAiConnection(householdId, slot);
		} catch (cause) {
			return fail(422, { aiTestError: aiErrorMessage(cause, m), slot });
		}

		return { aiTestOk: true, slot };
	},

	/**
	 * A household's own unit word (→ plan 46, DECISIONS #321): "Add your own" in
	 * the recipe editor's unit panel posts here from the editor's page, so the
	 * word is the household's at once; the answer is the word as stored. A word
	 * already on the list (a counting word the panel doesn't show, "Tasse", or
	 * one another phone just added) is answered with that word, to be picked.
	 */
	addUnit: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);
		const word = String(form.get('word') ?? '');

		try {
			return { unit: { word: addUnit(householdId, member.id, word).word, own: true } };
		} catch (cause) {
			if (!(cause instanceof UnitError)) throw cause;
			const known = cause.code === 'known' ? existingUnit(householdId, word) : null;
			if (known) return { unit: known };
			return fail(400, { unitError: m.errors.units[cause.code](UNIT_WORD_MAX) });
		}
	},

	/** Settings → Units: one of the household's own words taken off the list. */
	removeUnit: async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		removeUnit(householdId, String(form.get('id') ?? ''));
		return { unitRemoved: true };
	},

	/** Settings → Always at home: one name or several, "Salz, Öl, Pfeffer" (→ SPEC §4.8). */
	addStaple: async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		if (!pinStaples(householdId, String(form.get('name') ?? ''))) {
			return fail(400, { stapleError: catalog(event.locals.locale).errors.shopping.itemName });
		}
		return { stapleAdded: true };
	},

	removeStaple: async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		removeStaple(householdId, String(form.get('id') ?? ''));
		return { stapleRemoved: true };
	},

	/**
	 * The household's standing instructions for every AI import (→ plan 22).
	 * Owner-only like the connections — they shape every member's imports — and
	 * cleaned in the service, whatever arrives here. Empty clears them.
	 */
	saveAiInstructions: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		try {
			setAiInstructions(householdId, member.id, form.get('instructions'));
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		return { aiInstructionsSaved: true };
	},

	/**
	 * A bug or an idea, from inside the app [6a] (→ SPEC §6, plan 16).
	 *
	 * The insert is what succeeds; the GitHub issue is a copy made afterwards
	 * (→ DECISIONS #136) — so this answers the same "thanks" whether GitHub
	 * replied, was down, or has no token configured yet. The mirror is `void`-ed
	 * rather than awaited for the reason a push send is: the row is already
	 * safe, and nobody should watch a spinner while we talk to a third party.
	 */
	sendFeedback: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const m = catalog(event.locals.locale);
		const kind = form.get('kind');
		if (!isFeedbackKind(kind)) return fail(400, { error: m.settings.feedback.pickKind });

		const body = String(form.get('body') ?? '').trim();
		if (!body) return fail(400, { error: m.settings.feedback.empty });
		if (body.length > FEEDBACK_BODY_MAX) {
			return fail(400, { error: m.errors.keepUnder(FEEDBACK_BODY_MAX) });
		}

		let entry;
		try {
			entry = submitFeedback(householdId, member.id, {
				kind,
				body,
				locale: event.locals.locale,
				theme: event.locals.theme,
				userAgent: event.request.headers.get('user-agent')
			});
		} catch (cause) {
			if (cause instanceof FeedbackError) {
				return fail(404, { error: m.errors.household['not-member'] });
			}
			throw cause;
		}

		// Fire-and-forget (→ ARCHITECTURE "Notifications"): the service never
		// throws, and the cron sweep catches whatever this misses.
		void syncFeedback(householdId, entry.id);

		return { feedbackSent: true };
	},

	/**
	 * Leaving [6d]. The redirect is deliberately outside the `try`: SvelteKit
	 * signals it by throwing, and catching it here would turn a successful
	 * departure into an error message.
	 */
	leave: async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		// Which of [6d]'s two sentences the confirm actually showed. The service
		// refuses to delete a household on the strength of a screen that promised
		// "your points stay with the household" (→ DECISIONS #79).
		const expectDelete = form.get('mode') === 'last';

		try {
			leaveHousehold(householdId, member.id, expectDelete);
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		// No membership any more, so `requireMember` would send them here anyway.
		redirect(303, '/onboarding');
	},

	/**
	 * The round trip that proves it: server → push service → this device
	 * (→ SPEC §6). The one send in the app that is awaited, because the whole
	 * point is telling you whether it worked.
	 */
	testNotification: async (event) => {
		const { user } = requireMember(event);

		return { sent: await sendTestNotification(user.id), configured: pushConfigured() };
	},

	/**
	 * Seven taps on the version (→ plan 34). For anyone the deploy doesn't list
	 * in `ADMIN_EMAILS` this is a 404, the same answer `/admin` gives them: the
	 * taps do nothing they could tell from a missing action.
	 */
	enterAdmin: async (event) => {
		const { user } = requireMember(event);
		if (!isAdmin(user)) error(404, catalog(event.locals.locale).errors.notFound);

		enterAdminMode(event);
		return { adminEntered: true };
	},

	/** "Leave admin mode" at the bottom of Settings. Harmless for anyone, so unguarded beyond membership. */
	leaveAdmin: async (event) => {
		requireMember(event);
		leaveAdminMode(event);
		return { adminLeft: true };
	},

	/** Test data [→ SPEC §12]: one tab, or all four, replaced with the demo data. */
	fillTestData: async (event) => {
		const { householdId, member } = requireTestTools(event);
		const tabs = testDataTabs((await event.request.formData()).get('tab'));
		if (!tabs) return fail(400, {});

		fillTabs(householdId, member.id, tabs);
		return { testData: 'filled' as const };
	},

	/** …or emptied, down to the three lists onboarding makes. */
	emptyTestData: async (event) => {
		const { householdId } = requireTestTools(event);
		const tabs = testDataTabs((await event.request.formData()).get('tab'));
		if (!tabs) return fail(400, {});

		const lists = catalog(event.locals.locale).shopping.stores.defaults;
		emptyTabs(householdId, tabs, [lists.grocery, lists.drugstore, lists.hardware]);
		return { testData: 'emptied' as const };
	},

	/** The household goes, for everyone in it; the accounts stay (→ SPEC §12). */
	startOver: async (event) => {
		const { householdId, user } = requireTestTools(event);

		// The confirm named one household. Another phone may have started over since,
		// and then this page would delete the new one unseen (cf. `expectDelete`).
		if ((await event.request.formData()).get('household') !== householdId) {
			const { startOver: t } = catalog(event.locals.locale).settings.testTools;
			return fail(409, { error: t.stale });
		}

		startOver(householdId, user.id);
		redirect(303, '/onboarding');
	}
};
