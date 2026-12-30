/**
 * Settings [6a] (→ SPEC §6) — the screen everything about *you* and about the
 * house hangs off: profile, notifications, the holiday pause, the household's
 * name, and the two ways out (sign out, leave).
 *
 * Plan 05 stood this route up with the Notifications section alone, because
 * enabling push is a per-device decision that needed a permanent home. Plan 10
 * fills in the rest. Every action is a form action calling one service function
 * — the role checks live in `services/household.ts`, so an action that forgot
 * to ask still can't rename someone else's house. Expenses, AI and the test
 * tools are subjects of their own, in `lib/server/*-actions.ts`.
 */
import { error, fail, redirect } from '@sveltejs/kit';
import {
	catalog,
	DEFAULT_LOCALE,
	LOCALE_COOKIE,
	LOCALE_COOKIE_MAX_AGE,
	LOCALES,
	negotiateLocale
} from '$lib/i18n';
import { aiActions } from '$lib/server/ai-actions';
import { adminMode, enterAdminMode, isAdmin, leaveAdminMode } from '$lib/server/admin';
import { formAction, readId, readIds, readOneOf, readText } from '$lib/server/form';
import { requireMember } from '$lib/server/guards';
import { readHouseholdName, readProfile, refuse } from '$lib/server/household-actions';
import { legalLinks } from '$lib/server/legal';
import { pushConfigured, sendTestNotification } from '$lib/server/push';
import { getAiStatus } from '$lib/server/services/ai';
import {
	addGuestAction,
	currencyAction,
	guestLinkAction,
	removeGuestAction,
	renewGuestLinkAction,
	splitDefaultAction,
	updateGuestAction
} from '$lib/server/expense-actions';
import { seriesByPerson } from '$lib/server/services/expense-recurrences';
import {
	balancesOf,
	getExpenseSettings,
	listLedger,
	listPeople
} from '$lib/server/services/expenses';
import { FeedbackError, submitFeedback, syncFeedback } from '$lib/server/services/feedback';
import {
	leaveHousehold,
	renameHousehold,
	setLocale,
	setNotificationPrefs,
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
import { setTab, setTabOrder, tabContents } from '$lib/server/services/tabs';
import { hasTestTools } from '$lib/server/stage';
import { taskActions } from '$lib/server/task-actions';
import { testToolsActions } from '$lib/server/test-tools-actions';
import { appVersion } from '$lib/server/version';
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, THEMES } from '$lib/theme';
import { birthdayFrom } from '$lib/utils/birthday';
import { ALBUM_SIZE } from '$lib/utils/raccoon-album';
import { FEEDBACK_BODY_MAX, isFeedbackKind } from '$lib/utils/feedback';
import { isNotificationPref, notificationPrefs } from '$lib/utils/notifications';
import { STAPLES_TYPED_MAX } from '$lib/utils/shopping';
import { isTabKey, TAB_KEYS } from '$lib/utils/tabs';
import type { Actions, PageServerLoad } from './$types';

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
			// The ledger and the series are read whole, so once each (→ DECISIONS #172).
			const balances = balancesOf(people, listLedger(householdId, people)).byPerson;
			const series = seriesByPerson(householdId);
			const me = people.find((person) => person.memberId === member.id)?.id ?? '';
			return {
				people,
				/** Where each guest stands [G4], and what removing them would stop [G5]. */
				balances,
				series,
				currency: settings.currency,
				currencyLocked: settings.hasExpenses,
				splitDefault: settings.splitDefault,
				myBalance: balances[me] ?? 0,
				/** The series leaving would stop (→ SPEC §11.13). */
				mySeries: series[me] ?? []
			};
		})(),
		/** How much sits behind each tab, for the confirm that turns one off (→ SPEC §14). */
		tabContents: tabContents(householdId),
		prefs: notificationPrefs(member),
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

	/** The holiday pause, one state with the snooze sheet's switch (→ SPEC §5.5). */
	away: taskActions.away,

	...aiActions,
	...testToolsActions,

	/** Name, colour and birthday [6a] — always your own membership (→ SPEC §6 "Account"). */
	profile: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const m = catalog(event.locals.locale);
		const { displayName, color, errors } = readProfile(form, m);
		const wrong = errors.displayName ?? errors.color;
		if (wrong) return fail(400, { error: wrong });

		const birthday = birthdayFrom(readId(form, 'birthdayDay'), readId(form, 'birthdayMonth'));
		// Named, so the sheet puts the reason under the birthday, not the name.
		if (birthday === undefined) return fail(400, { error: m.errors.birthday, field: 'birthday' });

		try {
			updateProfile(householdId, member.id, { displayName, color, birthday });
		} catch (cause) {
			return refuse(cause, m);
		}

		return { profileSaved: true };
	}),

	/**
	 * One preference switch. An unchecked checkbox posts nothing at all, which
	 * is the "off" — the same reading `?/create` gives the rotate toggle.
	 */
	notify: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const pref = readId(form, 'pref');
		if (!isNotificationPref(pref)) {
			return fail(400, { error: catalog(event.locals.locale).errors.tasks.notANotification });
		}

		setNotificationPrefs(householdId, member.id, { [pref]: form.has('enabled') });

		return { prefSaved: true };
	}),

	/**
	 * The UI language (→ SPEC §6). The empty string the "System" row posts is the
	 * absence of a choice, which is a real setting: it leaves the column NULL so
	 * every device follows its own `Accept-Language` (→ hooks.server.ts).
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
	language: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const locale = readOneOf(form, 'locale', LOCALES);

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
	}),

	/**
	 * Light, dark, or follow the device (→ SPEC §6). The cookie *is* the setting
	 * here — there is no column behind it, because a theme is a property of the
	 * screen you are reading on and not of the person or the house
	 * (→ DECISIONS #119).
	 *
	 * The empty string the "System" row posts deletes it, which is how "follow the
	 * device" is stored: only the absence of the cookie leaves
	 * `color-scheme: light dark` in charge (→ app.css).
	 *
	 * Unlike `?/language` this needs no reload. Nothing rendered changes — the
	 * palette is entirely custom properties, so re-running the loads is enough to
	 * repaint (→ `components/settings/ThemeSheet.svelte`).
	 */
	theme: formAction(async (event) => {
		// Not household data, but the settings screen is behind the guard and a
		// signed-out POST here has no business being answered.
		requireMember(event);
		const form = await event.request.formData();

		const theme = readOneOf(form, 'theme', THEMES);

		if (theme) {
			// Read on the server to stamp `<html data-theme>` (→ hooks.server.ts), so
			// it keeps SvelteKit's httpOnly default like the locale cookie.
			event.cookies.set(THEME_COOKIE, theme, {
				path: '/',
				maxAge: THEME_COOKIE_MAX_AGE,
				sameSite: 'lax'
			});
		} else {
			event.cookies.delete(THEME_COOKIE, { path: '/' });
		}

		return { themeSaved: true };
	}),

	/** One tab on or off, for the whole household (→ SPEC §14). Owner-only, in the service. */
	feature: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const tab = readId(form, 'tab');
		if (!isTabKey(tab)) return fail(400, {});

		try {
			setTab(householdId, member.id, tab, form.has('on'));
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		return { featureSaved: true };
	}),

	/** This member's own order of the tabs they see, first to last (→ SPEC §14). */
	tabOrder: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		setTabOrder(
			householdId,
			member.id,
			readIds(form, 'tab', { max: TAB_KEYS.length }).filter(isTabKey)
		);

		return { tabOrderSaved: true };
	}),

	/** Owner-only; the service is what enforces that (→ DECISIONS #10). */
	renameHousehold: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const name = readHouseholdName(form, 'name');
		try {
			renameHousehold(householdId, member.id, name);
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		return { renamed: true };
	}),

	/**
	 * A household's own unit word (→ plan 46, DECISIONS #321): "Add your own" in
	 * the recipe editor's unit panel posts here from the editor's page, so the
	 * word is the household's at once; the answer is the word as stored. A word
	 * already on the list (a counting word the panel doesn't show, "Tasse", or
	 * one another phone just added) is answered with that word, to be picked.
	 */
	addUnit: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();
		const m = catalog(event.locals.locale);
		const word = readText(form, 'word', { max: UNIT_WORD_MAX }) ?? '';

		try {
			return { unit: { word: addUnit(householdId, member.id, word).word, own: true } };
		} catch (cause) {
			if (!(cause instanceof UnitError)) throw cause;
			const known = cause.code === 'known' ? existingUnit(householdId, word) : null;
			if (known) return { unit: known };
			return fail(400, { unitError: m.errors.units[cause.code](UNIT_WORD_MAX) });
		}
	}, 'unitError'),

	/** Settings → Units: one of the household's own words taken off the list. */
	removeUnit: formAction(async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		removeUnit(householdId, readId(form, 'id'));
		return { unitRemoved: true };
	}),

	/** Settings → Always at home: one name or several, "Salz, Öl, Pfeffer" (→ SPEC §4.8). */
	addStaple: formAction(async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		if (!pinStaples(householdId, readText(form, 'name', { max: STAPLES_TYPED_MAX }) ?? '')) {
			return fail(400, { stapleError: catalog(event.locals.locale).errors.shopping.itemName });
		}
		return { stapleAdded: true };
	}, 'stapleError'),

	removeStaple: formAction(async (event) => {
		const { householdId } = requireMember(event);
		const form = await event.request.formData();
		removeStaple(householdId, readId(form, 'id'));
		return { stapleRemoved: true };
	}),

	/**
	 * A bug or an idea, from inside the app [6a] (→ SPEC §6, plan 16).
	 *
	 * The insert is what succeeds; the GitHub issue is a copy made afterwards
	 * (→ DECISIONS #136) — so this answers the same "thanks" whether GitHub
	 * replied, was down, or has no token configured yet. The mirror is `void`-ed
	 * rather than awaited for the reason a push send is: the row is already
	 * safe, and nobody should watch a spinner while we talk to a third party.
	 */
	sendFeedback: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		const m = catalog(event.locals.locale);
		const kind = readId(form, 'kind');
		if (!isFeedbackKind(kind)) return fail(400, { error: m.settings.feedback.pickKind });

		const body = readText(form, 'body', { max: FEEDBACK_BODY_MAX, lines: true });
		if (!body) return fail(400, { error: m.settings.feedback.empty });

		let entry;
		try {
			entry = submitFeedback(householdId, member.id, {
				kind,
				body,
				locale: event.locals.locale,
				theme: event.locals.theme,
				// As much of it as a push subscription keeps; browsers send about 150.
				userAgent: event.request.headers.get('user-agent')?.slice(0, 512) ?? null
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
	}),

	/**
	 * Leaving [6d]. The redirect is deliberately outside the `try`: SvelteKit
	 * signals it by throwing, and catching it here would turn a successful
	 * departure into an error message.
	 */
	leave: formAction(async (event) => {
		const { householdId, member } = requireMember(event);
		const form = await event.request.formData();

		// Which of [6d]'s two sentences the confirm actually showed. The service
		// refuses to delete a household on the strength of a screen that promised
		// "your points stay with the household" (→ DECISIONS #79).
		const expectDelete = readId(form, 'mode') === 'last';

		try {
			leaveHousehold(householdId, member.id, expectDelete);
		} catch (cause) {
			return refuse(cause, catalog(event.locals.locale));
		}

		// No membership any more, so `requireMember` would send them here anyway.
		redirect(303, '/onboarding');
	}),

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
	}
};
