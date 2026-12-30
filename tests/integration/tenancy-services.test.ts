/**
 * No household reaches another through a service (CLAUDE.md "Household scoping",
 * DECISIONS #381). Two full households; every service function that takes a
 * household id is called as one of them with the other's ids. Nothing the other
 * has may change, and nothing of it may turn up in the answer or in the caller's
 * own rows (→ tests/helpers/crossing.ts).
 *
 * **Added a service function and landed here?** Add a line to PROBES: the call
 * as `me`, with `them.ids.…` wherever it takes an id. One line per id, so that
 * a refusal of the first can't hide the second.
 */
import assert from 'node:assert/strict';
import { beforeAll, describe, it } from 'vitest';
import { MEMBER_COLORS } from '$lib/member-colors';
import * as ai from '$lib/server/services/ai';
import * as birthdays from '$lib/server/services/birthdays';
import * as timers from '$lib/server/services/cook-timers';
import * as notify from '$lib/server/services/expense-notify';
import * as series from '$lib/server/services/expense-recurrences';
import * as expenses from '$lib/server/services/expenses';
import * as guests from '$lib/server/services/expense-guests';
import * as feedback from '$lib/server/services/feedback';
import * as history from '$lib/server/services/history';
import * as holidays from '$lib/server/services/holidays';
import * as home from '$lib/server/services/home';
import * as household from '$lib/server/services/household';
import * as meals from '$lib/server/services/meals';
import * as pantry from '$lib/server/services/pantry';
import * as raccoons from '$lib/server/services/raccoons';
import * as recipeShopping from '$lib/server/services/recipe-shopping';
import * as recipes from '$lib/server/services/recipes';
import * as reminders from '$lib/server/services/reminders';
import * as shopping from '$lib/server/services/shopping';
import * as tabs from '$lib/server/services/tabs';
import * as tasks from '$lib/server/services/tasks';
import * as away from '$lib/server/services/away';
import * as testTools from '$lib/server/services/test-tools';
import * as units from '$lib/server/services/units';
import { addDays, todayIn } from '$lib/utils/dates';
import { TAB_KEYS } from '$lib/utils/tabs';
import { crossings, onlyTheirs, pointless, unseen, type Probe } from '../helpers/crossing';
import { db } from '../helpers/db';
import { emptyHousehold, fullHousehold, type Tenant } from '../helpers/tenants';

const TODAY = todayIn('Europe/Vienna');
/** What `them`'s mate wears, and nobody in `me`. */
const MATE_COLOR = MEMBER_COLORS[2].value;
const TOMORROW = addDays(TODAY, 1);
const LATER = new Date(Date.now() + 86_400_000);

/** The database where a function wants its caller's transaction. */
const tx = db as unknown as household.Transaction;

/** A name of theirs, typed by somebody who can't know it: found again, it isn't this spelling. */
const typed = ({ mark }: Tenant, name: string) => `${name} ${mark}`.toLowerCase();

const task = (assigneeMemberId: string | null): tasks.TaskInput => ({
	name: 'Dishes',
	points: 5,
	recurUnit: 'week',
	recurInterval: 1,
	dueDate: TODAY,
	assigneeMemberId,
	rotate: false
});

const recipe = {
	name: 'Soup',
	timeMinutes: 20,
	servings: 2,
	ingredientLines: ['1 onion'],
	steps: []
};

const expense = (paidById: string, inSplit: string): expenses.ExpenseInput => ({
	description: 'Bread',
	category: 'groceries',
	amountMinor: 1000,
	date: TODAY,
	paidById,
	splitMode: 'equal',
	rows: [{ id: inSplit, input: null }]
});

const payment = (fromId: string, toId: string) => ({ fromId, toId, amountMinor: 500, date: TODAY });

const everySeries = (paidById: string, inSplit: string): series.SeriesInput => ({
	...expense(paidById, inSplit),
	unit: 'month',
	interval: 1,
	nextDate: TOMORROW
});

const meal = (mealId: string | null, recipeId: string | null, cookMemberId: string | null) => ({
	date: TOMORROW,
	slot: 'dinner' as const,
	mealId,
	recipeId,
	title: 'Soup',
	cookMemberId,
	addIngredients: true
});

const timer = (recipeId: string | null, replaces: string | null) => ({
	label: 'Pasta',
	seconds: 600,
	recipeId,
	stepIndex: 0,
	replaces
});

const context = { today: TODAY, timezone: 'Europe/Vienna', locale: 'en' as const };

const noNetwork: typeof fetch = async () => Response.json({ data: [] });

const PROBES: Record<string, Record<string, Probe | Probe[]>> = {
	ai: {
		getAiStatus: (me) => ai.getAiStatus(me.householdId),
		getAiInstructions: (me) => ai.getAiInstructions(me.householdId),
		setAiInstructions: (me) => ai.setAiInstructions(me.householdId, me.owner.id, 'Less salt'),
		isAiEnabled: (me) => ai.isAiEnabled(me.householdId),
		getAiConnections: (me) => ai.getAiConnections(me.householdId),
		saveAiConnection: (me) =>
			ai.saveAiConnection(me.householdId, me.owner.id, 'primary', {
				provider: 'anthropic',
				apiKey: null,
				model: 'other',
				vision: null
			}),
		removeAiConnection: (me) => ai.removeAiConnection(me.householdId, me.owner.id, 'primary'),
		listAiModels: (me) =>
			ai.listAiModels(me.householdId, me.owner.id, 'primary', 'anthropic', 'sk-test', noNetwork)
	},
	birthdays: {
		birthdaysFor: (me) => birthdays.birthdaysFor(me.householdId, me.owner.id, me.timezone, TODAY),
		sendBirthdayReminders: (me) =>
			birthdays.sendBirthdayReminders(me.householdId, me.timezone, TODAY)
	},
	'cook-timers': {
		listActiveTimers: (me, them) => timers.listActiveTimers(me.householdId, them.owner.userId),
		startTimer: [
			(me, them) =>
				timers.startTimer(me.householdId, me.owner.userId, timer(them.ids.recipe, null)),
			(me, them) => timers.startTimer(me.householdId, me.owner.userId, timer(null, them.ids.timer))
		],
		cancelTimer: [
			(me, them) => timers.cancelTimer(me.householdId, me.owner.userId, them.ids.timer),
			(me, them) => timers.cancelTimer(me.householdId, them.owner.userId, them.ids.timer)
		],
		markTimerRung: (me, them) =>
			timers.markTimerRung(me.householdId, them.owner.userId, them.ids.timer, LATER)
	},
	'expense-notify': {
		expenseNotices: (me, them) =>
			notify.expenseNotices(me.householdId, {
				kind: 'added',
				expenseId: them.ids.expense,
				actorMemberId: ''
			}),
		notifyExpense: unseen('it only sends', (me, them) =>
			notify.notifyExpense(me.householdId, {
				kind: 'added',
				expenseId: them.ids.expense,
				actorMemberId: ''
			})
		),
		reminderNotices: (me, them) => {
			const to = expenses.personIdFor(me.householdId, me.owner.id)!;
			const owed = [{ from: them.ids.person, to, amountMinor: 500 }];
			return notify.reminderNotices(me.householdId, me.owner.id, owed, null).notices;
		}
	},
	'expense-recurrences': {
		listSeries: (me) => series.listSeries(me.householdId),
		getSeries: (me, them) => series.getSeries(me.householdId, them.ids.series),
		seriesByMember: (me) => series.seriesByMember(me.householdId),
		seriesByPerson: (me) => series.seriesByPerson(me.householdId),
		countSeries: (me) => series.countSeries(me.householdId),
		updateSeries: [
			(me, them) =>
				series.updateSeries(
					me.householdId,
					them.ids.series,
					everySeries(me.ids.person, me.ids.person),
					TODAY
				),
			(me, them) =>
				series.updateSeries(
					me.householdId,
					me.ids.series,
					everySeries(them.ids.person, me.ids.person),
					TODAY
				),
			(me, them) =>
				series.updateSeries(
					me.householdId,
					me.ids.series,
					everySeries(me.ids.person, them.ids.person),
					TODAY
				)
		],
		stopSeries: (me, them) => series.stopSeries(me.householdId, them.ids.series),
		materializeDue: (me) => series.materializeDue(me.householdId, addDays(TODAY, 60)),
		skipMissedOccurrences: (me) => series.skipMissedOccurrences(tx, me.householdId, TODAY)
	},
	expenses: {
		listPeople: (me) => expenses.listPeople(me.householdId),
		personIdFor: (me, them) => expenses.personIdFor(me.householdId, them.ids.member),
		listLedger: (me) => expenses.listLedger(me.householdId),
		balanceOf: (me, them) => expenses.balanceOf(tx, me.householdId, them.ids.person),
		balancesByMember: (me) => expenses.balancesByMember(me.householdId),
		reminders: (me, them) => expenses.reminders(me.householdId, me.owner.id, them.ids.person),
		homeBalance: (me, them) => expenses.homeBalance(me.householdId, them.ids.member),
		checkSeriesPeople: unseen('it only refuses people who left', (me, them) =>
			expenses.checkSeriesPeople(tx, me.householdId, [them.ids.person])
		),
		validTemplate: [
			(me, them) =>
				expenses.validTemplate(tx, me.householdId, expense(them.ids.person, me.ids.person)),
			(me, them) =>
				expenses.validTemplate(tx, me.householdId, expense(me.ids.person, them.ids.person))
		],
		createExpense: [
			(me, them) =>
				expenses.createExpense(
					me.householdId,
					me.owner.id,
					expense(them.ids.person, me.ids.person),
					TODAY
				),
			(me, them) =>
				expenses.createExpense(
					me.householdId,
					me.owner.id,
					expense(me.ids.person, them.ids.guest),
					TODAY
				)
		],
		updateExpense: [
			(me, them) =>
				expenses.updateExpense(
					me.householdId,
					me.owner.id,
					them.ids.expense,
					expense(me.ids.person, me.ids.person),
					TODAY
				),
			(me, them) =>
				expenses.updateExpense(
					me.householdId,
					me.owner.id,
					me.ids.expense,
					expense(them.ids.person, me.ids.person),
					TODAY
				),
			(me, them) =>
				expenses.updateExpense(
					me.householdId,
					me.owner.id,
					me.ids.expense,
					expense(me.ids.person, them.ids.person),
					TODAY
				)
		],
		createPayment: [
			(me, them) =>
				expenses.createPayment(
					me.householdId,
					me.owner.id,
					payment(them.ids.person, me.ids.guest),
					TODAY
				),
			(me, them) =>
				expenses.createPayment(
					me.householdId,
					me.owner.id,
					payment(me.ids.person, them.ids.guest),
					TODAY
				)
		],
		updatePayment: [
			(me, them) =>
				expenses.updatePayment(
					me.householdId,
					me.owner.id,
					them.ids.payment,
					payment(me.ids.person, me.ids.guest),
					TODAY
				),
			(me, them) =>
				expenses.updatePayment(
					me.householdId,
					me.owner.id,
					me.ids.payment,
					payment(me.ids.person, them.ids.guest),
					TODAY
				)
		],
		deleteExpense: (me, them) => expenses.deleteExpense(me.householdId, them.ids.expense),
		restoreExpense: (me, them) => expenses.restoreExpense(me.householdId, them.ids.deleted),
		deletedExpense: (me, them) => expenses.deletedExpense(me.householdId, them.ids.deleted),
		purgeDeletedExpenses: (me) => expenses.purgeDeletedExpenses(me.householdId, LATER),
		getExpenseSettings: (me) => expenses.getExpenseSettings(me.householdId),
		setSplitDefault: (me, them) =>
			expenses.setSplitDefault(me.householdId, 'shares', [
				{ personId: them.ids.person, weight: 3 }
			]),
		setCurrency: (me) => {
			testTools.emptyTabs(me.householdId, ['expenses'], []);
			expenses.setCurrency(me.householdId, me.owner.id, 'CHF');
		}
	},
	'expense-guests': {
		addGuest: [
			(me) => guests.addGuest(me.householdId, 'Another'),
			unseen('taken at home', (me, them) => guests.addGuest(me.householdId, typed(them, 'Mate'))),
			unseen('taken at home', (me, them) => guests.addGuest(me.householdId, typed(them, 'Guest')))
		],
		renameGuest: (me, them) => guests.renameGuest(me.householdId, them.ids.guest, 'Renamed'),
		setGuestIncludeInNew: (me, them) => {
			guests.setGuestIncludeInNew(me.householdId, them.ids.guest, true);
			guests.setGuestIncludeInNew(me.householdId, them.ids.guest, false);
			return guests.setGuestIncludeInNew(me.householdId, them.ids.guest, true);
		},
		removeGuest: (me, them) => guests.removeGuest(me.householdId, them.ids.guest),
		guestShareToken: (me, them) => guests.guestShareToken(me.householdId, them.ids.guest),
		guestsWithLink: (me) => guests.guestsWithLink(me.householdId),
		renewGuestShareToken: (me, them) => guests.renewGuestShareToken(me.householdId, them.ids.guest)
	},
	feedback: {
		submitFeedback: (me, them) =>
			feedback.submitFeedback(me.householdId, them.ids.member, {
				kind: 'idea',
				body: 'More raccoons',
				locale: 'en',
				theme: null,
				userAgent: null
			}),
		syncFeedback: unseen('no GitHub token in a test', (me, them) =>
			feedback.syncFeedback(me.householdId, them.ids.feedback)
		)
	},
	history: {
		getCompletedFeed: (me) => history.getCompletedFeed(me.householdId, context, null),
		pointsByMemberSince: (me) => history.pointsByMemberSince(me.householdId, null),
		monthPointsByMember: (me) => history.monthPointsByMember(me.householdId, context),
		countDoneSince: (me) => history.countDoneSince(me.householdId, new Date(0)),
		hasCompletions: (me) => history.hasCompletions(me.householdId),
		choreSplit: (me) => history.choreSplit(me.householdId, household.listMembers(me.householdId))
	},
	holidays: {
		holidayNoticeFor: (me) =>
			holidays.holidayNoticeFor(me.householdId, me.owner.id, me.timezone, TODAY),
		answerHolidayNotice: unseen('only while a banner is up', (me, them) =>
			holidays.answerHolidayNotice(me.householdId, them.ids.member, '2030-12-25', 'dismiss')
		),
		sendClosureReminders: (me) => holidays.sendClosureReminders(me.householdId, me.timezone, TODAY),
		purgePastNotices: (me) => holidays.purgePastNotices(me.householdId, '2031-01-01')
	},
	home: {
		getHomeSummary: (me) =>
			home.getHomeSummary(me.householdId, {
				member: me.owner,
				timezone: me.timezone,
				today: TODAY,
				members: household.listMembers(me.householdId),
				overdue: []
			}),
		wakeRaccoon: (me) => home.wakeRaccoon(me.householdId, me.owner, me.timezone, TODAY)
	},
	household: {
		requireOwner: unseen('it only refuses', (me, them) =>
			household.requireOwner(tx, me.householdId, them.owner.id)
		),
		insertFirstLists: (me) => household.insertFirstLists(tx, me.householdId, ['Market']),
		getHousehold: (me) => household.getHousehold(me.householdId),
		isTabOff: (me) => household.isTabOff(me.householdId, 'tasks'),
		listMembers: (me) => household.listMembers(me.householdId),
		resolveMemberId: (me, them) => household.resolveMemberId(me.householdId, them.ids.member),
		isStillSignedIn: (me, them) =>
			household.isStillSignedIn(me.householdId, them.owner.id, them.ids.session),
		regenerateInviteCode: (me) => household.regenerateInviteCode(me.householdId, me.owner.id),
		revokeInviteCode: (me) => household.revokeInviteCode(me.householdId, me.owner.id),
		listMemberProfiles: (me) => household.listMemberProfiles(me.householdId, me.timezone),
		updateProfile: [
			(me, them) =>
				household.updateProfile(me.householdId, them.ids.member, {
					displayName: 'Renamed',
					color: MEMBER_COLORS[5].value
				}),
			unseen('taken at home', (me, them) =>
				household.updateProfile(me.householdId, me.owner.id, {
					displayName: 'Renamed',
					color: MATE_COLOR
				})
			)
		],
		setNotificationPrefs: (me, them) =>
			household.setNotificationPrefs(me.householdId, them.ids.member, {
				notifyShoppingUpdates: true
			}),
		setLocale: (me, them) => household.setLocale(me.householdId, them.ids.member, 'de'),
		renameHousehold: (me, them) =>
			household.renameHousehold(me.householdId, them.owner.id, 'Renamed'),
		transferOwnership: (me, them) =>
			household.transferOwnership(me.householdId, me.owner.id, them.ids.member),
		stopSeriesOf: (me, them) => household.stopSeriesOf(tx, me.householdId, them.ids.person),
		removeMember: (me, them) =>
			household.removeMember(me.householdId, me.owner.id, them.ids.member),
		leaveHousehold: (me, them) => household.leaveHousehold(me.householdId, them.ids.member)
	},
	meals: {
		getPlan: (me) => meals.getPlan(me.householdId, TODAY, 'en'),
		planMeal: [
			(me, them) => meals.planMeal(me.householdId, me.owner.id, meal(them.ids.meal, null, null)),
			(me, them) => meals.planMeal(me.householdId, me.owner.id, meal(null, them.ids.recipe, null)),
			(me, them) => meals.planMeal(me.householdId, me.owner.id, meal(null, null, them.ids.member))
		],
		removeMeal: (me, them) => meals.removeMeal(me.householdId, them.ids.meal)
	},
	pantry: {
		listStaples: (me) => pantry.listStaples(me.householdId),
		recipeNames: (me) => pantry.recipeNames(me.householdId),
		pinStaples: (me) => pantry.pinStaples(me.householdId, 'Vinegar'),
		removeStaple: (me, them) => pantry.removeStaple(me.householdId, them.ids.staple),
		listStapleKeys: (me) => pantry.listStapleKeys(me.householdId),
		rememberStaples: (me) =>
			pantry.rememberStaples(me.householdId, { bought: ['Flour'], left: ['Pepper'] })
	},
	raccoons: {
		recordSighting: (me) =>
			raccoons.recordSighting(me.householdId, me.owner.id, 'sleeping', TODAY, `${TODAY}#1`),
		listSightings: (me, them) => raccoons.listSightings(me.householdId, them.owner.id),
		isFirstVisit: (me) => raccoons.isFirstVisit(me.householdId, me.owner.id, `${TODAY}#1`),
		metLegendaryToday: (me) =>
			raccoons.metLegendaryToday(me.householdId, me.owner.id, TODAY, `${TODAY}#1`),
		albumSummary: (me, them) => raccoons.albumSummary(me.householdId, them.owner.id),
		countSightings: (me, them) => raccoons.countSightings(me.householdId, them.owner.id),
		markSightingsNoticed: (me, them) => raccoons.markSightingsNoticed(me.householdId, them.owner.id)
	},
	'recipe-shopping': {
		buildIngredientPick: (me, them) =>
			recipeShopping.buildIngredientPick(me.householdId, them.ids.recipe),
		pickFor: (me) =>
			recipeShopping.pickFor(me.householdId, recipes.getRecipe(me.householdId, me.ids.recipe)!),
		addRecipeIngredients: [
			(me, them) =>
				recipeShopping.addRecipeIngredients(me.householdId, me.owner.id, {
					recipeId: them.ids.recipe,
					chosen: [them.ids.ingredient],
					offered: [them.ids.ingredient],
					cookingFor: null
				}),
			(me, them) =>
				recipeShopping.addRecipeIngredients(me.householdId, me.owner.id, {
					recipeId: me.ids.recipe,
					chosen: [them.ids.ingredient],
					offered: [them.ids.ingredient],
					cookingFor: null
				})
		]
	},
	recipes: {
		listRecipes: (me) => recipes.listRecipes(me.householdId, { search: 'a', today: TODAY }),
		readRecipeImage: (me, them) => recipes.readRecipeImage(me.householdId, them.imagePath),
		getRecipe: (me, them) => recipes.getRecipe(me.householdId, them.ids.recipe),
		createRecipe: (me) => recipes.createRecipe(me.householdId, me.owner.id, recipe),
		updateRecipe: (me, them) => recipes.updateRecipe(me.householdId, them.ids.recipe, recipe),
		duplicateRecipe: (me, them) =>
			recipes.duplicateRecipe(me.householdId, me.owner.id, them.ids.recipe, '(copy)'),
		deleteRecipe: (me, them) => recipes.deleteRecipe(me.householdId, them.ids.recipe),
		listUntaggedRecipes: (me) => recipes.listUntaggedRecipes(me.householdId),
		setRecipeTags: (me, them) =>
			recipes.setRecipeTags(me.householdId, them.ids.recipe, ['kind:soup'], 'vegan'),
		setFavourite: (me, them) => recipes.setFavourite(me.householdId, them.ids.recipe, true)
	},
	reminders: {
		sendTaskReminders: (me) => reminders.sendTaskReminders(me.householdId, TODAY),
		claimMissedNudges: (me) =>
			reminders.claimMissedNudges(tx, me.householdId, addDays(TODAY, 30), new Date())
	},
	shopping: {
		getShoppingList: (me) => shopping.getShoppingList(me.householdId),
		listItemNames: (me) => shopping.listItemNames(me.householdId),
		listStores: (me) => shopping.listStores(me.householdId),
		getStore: (me, them) => shopping.getStore(me.householdId, them.ids.store),
		listOpenItems: (me) => shopping.listOpenItems(me.householdId),
		listStoresWithCounts: (me) => shopping.listStoresWithCounts(me.householdId),
		defaultStoreId: (me) => shopping.defaultStoreId(me.householdId),
		addItem: (me, them) =>
			shopping.addItem(me.householdId, me.owner.id, { name: 'Nails', storeId: them.ids.store }),
		quickAddItem: [
			(me, them) =>
				shopping.quickAddItem(me.householdId, me.owner.id, {
					name: 'Nails',
					storeId: them.ids.store
				}),
			(me, them) =>
				shopping.quickAddItem(me.householdId, me.owner.id, {
					name: typed(them, 'Glue'),
					quantity: 2,
					storeId: null
				})
		],
		updateItem: [
			(me, them) =>
				shopping.updateItem(me.householdId, them.ids.item, {
					name: 'Nails',
					quantity: 1,
					unit: null,
					storeId: null
				}),
			(me, them) =>
				shopping.updateItem(me.householdId, me.ids.item, {
					name: 'Nails',
					quantity: 1,
					unit: null,
					storeId: them.ids.store
				})
		],
		setChecked: (me, them) => shopping.setChecked(me.householdId, them.ids.item, me.owner.id, true),
		deleteItem: (me, them) => shopping.deleteItem(me.householdId, them.ids.item),
		addIngredients: [
			(me, them) =>
				shopping.addIngredients(me.householdId, me.owner.id, [{ name: 'Nails' }], them.ids.store),
			(me, them) =>
				shopping.addIngredients(
					me.householdId,
					me.owner.id,
					[{ name: typed(them, 'Glue'), quantity: 2 }],
					null
				)
		],
		purgeCheckedItems: (me) => shopping.purgeCheckedItems(me.householdId, LATER),
		reorderItems: [
			(me, them) => shopping.reorderItems(me.householdId, them.ids.store, [them.ids.item]),
			(me, them) => shopping.reorderItems(me.householdId, null, [them.ids.item]),
			(me, them) => shopping.reorderItems(me.householdId, them.ids.store, [me.ids.item])
		],
		createStore: (me) => shopping.createStore(me.householdId, 'Market'),
		renameStore: (me, them) => shopping.renameStore(me.householdId, them.ids.store, 'Renamed'),
		deleteStore: (me, them) => shopping.deleteStore(me.householdId, them.ids.store),
		setStoreKind: (me, them) => shopping.setStoreKind(me.householdId, them.ids.store, 'checklist'),
		resetList: (me, them) => shopping.resetList(me.householdId, me.owner.id, them.ids.checklist),
		undoReset: (me, them) => {
			const reset = shopping.resetList(me.householdId, me.owner.id, me.ids.checklist);
			return shopping.undoReset(me.householdId, them.ids.checklist, reset!.ticks);
		},
		moveStore: (me, them) => shopping.moveStore(me.householdId, them.ids.store, 'up')
	},
	tabs: {
		setTab: (me) => tabs.setTab(me.householdId, me.owner.id, 'tasks', false),
		setTabs: (me) => tabs.setTabs(me.householdId, me.owner.id, ['tasks']),
		setTabOrder: (me, them) =>
			tabs.setTabOrder(me.householdId, them.ids.member, [...TAB_KEYS].reverse()),
		tabContents: (me) => tabs.tabContents(me.householdId)
	},
	tasks: {
		listOverdueForMember: (me) =>
			tasks.listOverdueForMember(me.householdId, me.owner, addDays(TODAY, 30)),
		countDue: (me) => tasks.countDue(me.householdId, context),
		getTaskList: (me) => tasks.getTaskList(me.householdId, context),
		createTask: (me, them) =>
			tasks.createTask(me.householdId, me.owner.id, task(them.ids.member), TODAY),
		updateTask: [
			(me, them) => tasks.updateTask(me.householdId, them.ids.task, task(null), TODAY),
			(me, them) => tasks.updateTask(me.householdId, me.ids.task, task(them.ids.member), TODAY)
		],
		dueDateOf: (me, them) => tasks.dueDateOf(me.householdId, them.ids.task),
		deleteTask: (me, them) => tasks.deleteTask(me.householdId, them.ids.task),
		completeTask: [
			(me, them) => tasks.completeTask(me.householdId, them.ids.task, me.owner.id, TODAY),
			(me, them) => tasks.completeTask(me.householdId, me.ids.task, them.ids.member, TODAY)
		],
		skipTask: (me, them) => tasks.skipTask(me.householdId, them.ids.task, me.owner.id, TODAY),
		setCompletionDoers: [
			(me, them) =>
				tasks.setCompletionDoers(me.householdId, them.ids.completion, [me.ids.member], me.snapshot),
			(me, them) =>
				tasks.setCompletionDoers(
					me.householdId,
					me.ids.completion,
					[me.owner.id, them.ids.member],
					me.snapshot
				),
			(me, them) =>
				tasks.setCompletionDoers(me.householdId, me.ids.completion, [me.ids.member], them.snapshot)
		],
		undoCompletion: [
			(me, them) => tasks.undoCompletion(me.householdId, them.ids.completion, me.snapshot),
			(me, them) => tasks.undoCompletion(me.householdId, me.ids.completion, them.snapshot),
			(me, them) => {
				tasks.deleteTask(me.householdId, me.ids.task);
				return tasks.undoCompletion(me.householdId, me.ids.completion, them.snapshot);
			}
		],
		snoozeTask: (me, them) => tasks.snoozeTask(me.householdId, them.ids.task, addDays(TODAY, 9)),
		reassignTask: [
			(me, them) => tasks.reassignTask(me.householdId, them.ids.task, me.owner.id),
			(me, them) => tasks.reassignTask(me.householdId, me.ids.task, them.owner.id)
		]
	},
	away: {
		setAway: (me, them) => away.setAway(me.householdId, them.ids.member, TOMORROW, TODAY),
		settleReturns: (me) => away.settleReturns(me.householdId, addDays(TODAY, 30))
	},
	'test-tools': {
		fillTabs: (me) => testTools.fillTabs(me.householdId, me.owner.id, TAB_KEYS),
		emptyTabs: (me) => testTools.emptyTabs(me.householdId, TAB_KEYS, ['Market']),
		startOver: (me) => testTools.startOver(me.householdId, me.owner.userId),
		bringBackAiKeys: (me) => testTools.bringBackAiKeys(me.householdId, me.owner.userId)
	},
	units: {
		listUnits: (me) => units.listUnits(me.householdId),
		unitWords: (me) => units.unitWords(me.householdId),
		knownUnitWords: (me) => units.knownUnitWords(me.householdId),
		unitSpellings: (me) => units.unitSpellings(me.householdId),
		existingUnit: (me) => units.existingUnit(me.householdId, 'Kübel'),
		addUnit: (me) => units.addUnit(me.householdId, me.owner.id, 'Schwupps'),
		removeUnit: (me, them) => units.removeUnit(me.householdId, them.ids.unit)
	}
};

/** Functions that take a household id and aren't called here, and why. */
const EXCUSED: Record<string, string> = {
	'ai.testAiConnection': 'talks to the provider; reads one row through getAiConnections'
};

/** Functions that take somebody's or something's id with no household beside it. */
const WITHOUT_HOUSEHOLD: Record<string, string> = {
	'expenses.writeShares': 'inside the transaction that has just checked or made the expense',
	'expense-notify.sharesOf': 'called by actions right after they saved that expense',
	'household.createHousehold': 'the signed-in user, who has no household yet',
	'household.joinHousehold': 'the signed-in user; the invite code names the household',
	'push-devices.saveDevice': 'a device belongs to the signed-in user, whatever household',
	'push-devices.removeDevice': 'a device belongs to the signed-in user, whatever household',
	'tasks.onTheHookFor': 'a condition, always used beside the household’s'
};

/** Every exported service function, as `file.name`, with its parameter list. */
const SERVICES = Object.entries(
	import.meta.glob<Record<string, unknown>>(
		['/src/lib/server/services/*.ts', '!/src/lib/server/services/*.test.ts'],
		{ eager: true }
	)
).flatMap(([path, module]) => {
	const file = path.split('/').at(-1)!.replace('.ts', '');
	return Object.entries(module)
		.filter(([, value]) => typeof value === 'function' && !/^class\b/.test(String(value)))
		.map(([name, value]) => ({
			name: `${file}.${name}`,
			// Up to the body, or to a destructured parameter: the ids come first.
			parameters: String(value).split(/\{|=>/)[0]
		}));
});

const probed = Object.entries(PROBES).flatMap(([file, functions]) =>
	Object.entries(functions).map(([name, probes]) => ({
		name: `${file}.${name}`,
		probes: [probes].flat()
	}))
);

describe('two households, one database', () => {
	let me: Tenant;
	let them: Tenant;
	let nobody: Tenant;
	let secrets: string[];
	beforeAll(() => {
		me = fullHousehold('Aaaa');
		them = fullHousehold('Bbbb', MATE_COLOR);
		nobody = emptyHousehold();
		secrets = onlyTheirs(me, them);
	});

	it('every service function that takes a household is tried', () => {
		const known = new Set([...probed.map(({ name }) => name), ...Object.keys(EXCUSED)]);
		const scoped = SERVICES.filter(({ parameters }) => /\bhouseholdId\b/.test(parameters));

		assert.deepEqual(
			scoped.map(({ name }) => name).filter((name) => !known.has(name)),
			[],
			'Add it to PROBES in tests/integration/tenancy-services.test.ts, or to EXCUSED with the reason.'
		);
		const exported = new Set(scoped.map(({ name }) => name));
		assert.deepEqual(
			[...known].filter((name) => !exported.has(name)),
			[],
			'These are gone.'
		);
	});

	it('a service function that takes an id takes the household too', () => {
		const loose = SERVICES.filter(
			({ parameters }) => /\b(id|\w+Ids?)\b/.test(parameters) && !/\bhouseholdId\b/.test(parameters)
		).map(({ name }) => name);

		assert.deepEqual(
			loose.sort(),
			Object.keys(WITHOUT_HOUSEHOLD).sort(),
			'Take `householdId` first and filter by it, or list it in WITHOUT_HOUSEHOLD with the reason.'
		);
	});

	it.each(probed)('$name stays in its own household', async ({ probes }) => {
		for (const probe of probes) {
			assert.equal(await pointless(probe, them), null, `this probe proves nothing: ${probe}`);
			assert.deepEqual(await crossings(probe, me, them, secrets), [], String(probe));
			// Asked by a household with nothing, where a count or a "yes" stands out.
			assert.deepEqual(await crossings(probe, nobody, them, secrets), [], String(probe));
		}
	});
});
