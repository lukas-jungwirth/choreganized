/**
 * Home dashboard queries (→ SPEC §2).
 *
 * Home is a read-only summary of four other domains, so it gets its own service
 * rather than reaching into theirs: everything the dashboard shows is composed
 * in `getHomeSummary` and every card degrades to `null`/`0` while the feature
 * that fills it is still unbuilt. Plans 04/07/09 light the cards up by making
 * data exist — **they should not need to touch this file**.
 *
 * What Home shares with the rest of the app lives in `tasks.ts`:
 * `listOverdueForMember` (the tab badge reads the same rows), `onTheHookFor`
 * (whose chore is whose — the next-chore card and the banner ask it the same
 * way), and `isAway` / `assigneeNotAway`, the two halves of the holiday pause.
 */
import { and, asc, count, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import type { MascotName } from '$lib/assets/mascot';
import { MEMBER_COLORS } from '$lib/member-colors';
import { DEFAULT_LOCALE } from '$lib/i18n';
import { addDays, formatTimeIn, hourIn, type CalendarDate } from '$lib/utils/dates';
import { homeRaccoon, homeSlot, WOKEN_RACCOON } from '$lib/utils/raccoon';
import { mealSlotOrder, type MealSlot } from '$lib/utils/meals';
import { scheduleOf, type RecurUnit, type TaskSchedule } from '$lib/utils/tasks';
import { db } from '../db';
import {
	meals,
	members,
	recipes,
	shoppingItems,
	taskCompletions,
	tasks,
	type Member
} from '../db/schema';
import { birthdaysFor, type BirthdayCard } from './birthdays';
import { completionRowColumns, groupCompletions, type FeedEntry } from './history';
import { isTabOff, type HouseholdMember } from './household';
import { isFirstVisit, metLegendaryToday, recordSighting } from './raccoons';
import { notOnChecklist } from './shopping';
import {
	assigneeNotAway,
	isAway,
	monthPointsByMember,
	onTheHookFor,
	type OverdueTask
} from './tasks';
import { greetingFor, type TimeOfDay } from '$lib/utils/greeting';

export type { TimeOfDay };

export type TonightsDinner = {
	name: string;
	/** Which meal of today the card is showing — it names itself (→ SPEC §2). */
	slot: MealSlot;
	/** Set when the meal came from the recipe library — plan 07 links to it. */
	recipeId: string | null;
	/** Path under UPLOADS_DIR; null renders the placeholder tile. */
	imagePath: string | null;
	cook: { displayName: string; color: string } | null;
	/** The other dishes of the same meal, in planned order — "+ Salad" (→ #358). */
	sides: string[];
	/** How many dishes of *other* meals today — the card's "+2 more today" (→ #126). */
	others: number;
};

/** The same line History shows, a task done together included (→ SPEC §5.8). */
export type ActivityEntry = FeedEntry;

export type Standings = {
	/** Competition rank of the current member (1-based, ties share a rank). */
	rank: number;
	/** Sharing the top score with at least one other member. */
	tiedForLead: boolean;
	points: number;
	/** Who the strip compares you against: the runner-up if you lead, else the leader. */
	rival: { displayName: string; gap: number } | null;
};

/**
 * The one chore the top card is about — everything it draws, and the id its two
 * buttons post.
 */
export type NextChore = {
	id: string;
	name: string;
	points: number;
	recurUnit: RecurUnit;
	recurInterval: number;
	/** Never null: an undated one-off is never "coming up" (→ `choresInWindow`). */
	dueDate: CalendarDate;
	/** Keeps to the schedule ("monthly, first Sunday"); null = counts from the last time. */
	schedule: TaskSchedule | null;
};

export type OverdueSummary = {
	count: number;
	/** The one that has been waiting longest — the banner names it. */
	oldestName: string;
	/** Assigned to this member rather than "Anyone" ("· your turn"). */
	mine: boolean;
};

export type HomeSummary = {
	greeting: TimeOfDay;
	/** The raccoon on the first card — the day, the chore, the hour (→ `utils/raccoon`). */
	raccoon: MascotName;
	/**
	 * The housemates' birthdays to show, nearest first; a day several share is
	 * one entry (→ SPEC §15). Empty on most days of the year: no card.
	 */
	birthdays: BirthdayCard[];
	/** The stretch of the day it holds still for — what the raccoon album counts by (→ plan 35). */
	slot: string;
	/**
	 * What's on this member in the window, soonest first, at most
	 * `NEXT_CHORE_CARDS` (→ SPEC §2.1). Empty when nothing is (or they're away):
	 * no card. Two or more: the card swipes.
	 */
	nextChores: NextChore[];
	/** How many more the window holds past the last card — the "+N more" link. */
	moreChores: number;
	dinner: TonightsDinner | null;
	shoppingCount: number;
	tasksDueCount: number;
	/** Newest first, max 2 (→ SPEC §2.6). Empty ⇒ the card is hidden. */
	activity: ActivityEntry[];
	/** Null until somebody has scored this month. */
	standings: Standings | null;
	/**
	 * Null when this member has nothing overdue (or is away) — and when every
	 * overdue chore is already one of the cards, which can do something about it
	 * where the banner can only point at the list.
	 */
	overdue: OverdueSummary | null;
};

/**
 * What the `(app)` layout has already loaded for this request. Passing it in
 * rather than re-querying keeps Home to the queries only Home needs — and, more
 * importantly, makes the badge and the banner share one `today`: computing it
 * twice from two `new Date()` calls lets a request that straddles household
 * midnight disagree with itself.
 */
export type HomeContext = {
	member: Member;
	timezone: string;
	today: CalendarDate;
	members: HouseholdMember[];
	overdue: OverdueTask[];
};

export function getHomeSummary(householdId: string, context: HomeContext): HomeSummary {
	const { member, timezone, today } = context;
	// One reading of the clock for the greeting and the raccoon, so "Good
	// evening" and the sleeping pose can't straddle 23:00 and disagree.
	const hour = hourIn(timezone);
	const inWindow = choresInWindow(householdId, member, today);
	const nextChores = inWindow.slice(0, NEXT_CHORE_CARDS);
	const lateOnCards = nextChores.filter((chore) => chore.dueDate < today).length;
	const slot = homeSlot(today, hour);

	return {
		greeting: greetingFor(hour),
		raccoon: raccoonOnHome(householdId, member, today, hour, nextChores[0]?.dueDate ?? null),
		slot,
		birthdays: birthdaysFor(householdId, member.id, timezone, today),
		nextChores,
		moreChores: inWindow.length - nextChores.length,
		dinner: tonightsDinner(householdId, today),
		shoppingCount: countUnchecked(householdId),
		tasksDueCount: countDueOrOverdue(householdId, today),
		activity: recentActivity(householdId, timezone),
		standings: monthStandings(householdId, member.id, today, timezone, context.members),
		overdue: context.overdue.length > lateOnCards ? overdueSummary(context.overdue, member) : null
	};
}

/** The raccoon on this member's Home at this hour (→ `utils/raccoon` `homeRaccoon`). */
function raccoonOnHome(
	householdId: string,
	member: Member,
	today: CalendarDate,
	hour: number,
	// The first card's: it holds still while you swipe through the rest.
	nextChoreDue: CalendarDate | null
): MascotName {
	const slot = homeSlot(today, hour);
	return homeRaccoon({
		today,
		hour,
		birthday: member.birthday,
		nextChoreDue,
		seed: member.id,
		firstVisit: isFirstVisit(householdId, member.id, slot),
		metLegendary: metLegendaryToday(householdId, member.id, today, slot)
	});
}

/**
 * Poking the sleeping raccoon awake (→ `RaccoonPoke`, DECISIONS #261) puts the
 * woken raccoon in the member's album. Only when Home's raccoon really is the
 * sleeping one right now, worked out here as Home's load does, so a stale tab
 * or a hand-made request in daylight records nothing. The night is one slot,
 * so however often it is woken, it counts once a night.
 */
export function wakeRaccoon(
	householdId: string,
	member: Member,
	timezone: string,
	today: CalendarDate
): boolean {
	const hour = hourIn(timezone);
	const nextChoreDue = choresInWindow(householdId, member, today)[0]?.dueDate ?? null;
	if (raccoonOnHome(householdId, member, today, hour, nextChoreDue) !== 'sleeping') return false;
	recordSighting(householdId, member.id, WOKEN_RACCOON, today, homeSlot(today, hour));
	return true;
}

/**
 * How far ahead the card looks. Three days is "soon enough to be your problem"
 * — far enough that a chore lands on the card before it's late, near enough
 * that Home never turns into a second to-do list.
 */
const NEXT_CHORE_DAYS = 3;

/**
 * How many cards the stack swipes through before "+N more" hands over to the
 * Tasks tab: enough for a busy week, few enough that the dots still read as a
 * count at a glance (→ DECISIONS #256).
 */
const NEXT_CHORE_CARDS = 5;

/**
 * The chores the top card is about (→ SPEC §2.1): what *this* member is on the
 * hook for — theirs or "Anyone", never a housemate's — that is already late or
 * due within the window, soonest first, so the oldest overdue one leads. Nothing
 * there ⇒ no card at all.
 *
 * Away means nothing is being asked of them, which is the whole promise of the
 * holiday pause: no banner, no badge, and no card either (→ SPEC §5.5). The same
 * goes for a household without Tasks (→ SPEC §14), raccoon's reminder included.
 */
function choresInWindow(householdId: string, member: Member, today: CalendarDate): NextChore[] {
	if (isAway(member, today) || isTabOff(householdId, 'tasks')) return [];

	return (
		db
			.select({
				id: tasks.id,
				name: tasks.name,
				points: tasks.points,
				recurUnit: tasks.recurUnit,
				recurInterval: tasks.recurInterval,
				// NULL is excluded by the `lte` below; the cast saves cloning the row.
				dueDate: sql<CalendarDate>`${tasks.dueDate}`,
				scheduleAnchor: tasks.scheduleAnchor,
				scheduleBy: tasks.scheduleBy
			})
			.from(tasks)
			.where(
				and(
					eq(tasks.householdId, householdId),
					// NULL never compares true, so undated one-offs stay out — they
					// aren't due in three days, they aren't due at all.
					lte(tasks.dueDate, addDays(today, NEXT_CHORE_DAYS)),
					onTheHookFor(member.id)
				)
			)
			// The same total order as `listOverdueForMember`, so the cards and the
			// banner agree on which overdue chores come first.
			.orderBy(asc(tasks.dueDate), asc(tasks.id))
			.all()
			.map(({ scheduleAnchor, scheduleBy, ...chore }) => ({
				...chore,
				schedule: scheduleOf({ recurUnit: chore.recurUnit, scheduleAnchor, scheduleBy })
			}))
	);
}

/**
 * Today's dinner, whether it came from the library or is a free-text meal.
 *
 * A day can hold four meals (→ DECISIONS #126), and Home still shows **one**:
 * the dinner — every dish of it, "Schnitzel + Salad" (#358) — because that
 * is the meal this card has always been about and the one still ahead of you when Home is read. With no dinner planned it shows the
 * latest meal the day does have — a card that went blank because lunch isn't
 * dinner would be a worse answer than "today's lunch" — and says how many
 * others are behind it rather than listing them; the Cooking tab is the list.
 */
function tonightsDinner(householdId: string, today: CalendarDate): TonightsDinner | null {
	const rows = db
		.select({
			slot: meals.slot,
			title: meals.title,
			recipeId: meals.recipeId,
			recipeName: recipes.name,
			imagePath: recipes.imagePath,
			cookName: members.displayName,
			cookColor: members.color
		})
		.from(meals)
		.leftJoin(recipes, eq(meals.recipeId, recipes.id))
		.leftJoin(members, eq(meals.cookMemberId, members.id))
		.where(and(eq(meals.householdId, householdId), eq(meals.date, today)))
		// Planned order inside a slot; the stable sort below keeps it.
		.orderBy(asc(meals.createdAt), asc(meals.id))
		.all()
		// `title` doubles as the name snapshot for a deleted recipe, so the recipe
		// name wins while it exists (→ docs/DATA-MODEL.md → meals). A row with
		// neither is one the app can't render and shouldn't pretend to — dropped
		// here so it can't be counted as one of the "others" either.
		.flatMap((row) => {
			const name = row.recipeName ?? row.title;
			return name ? [{ ...row, name }] : [];
		})
		.sort((a, b) => mealSlotOrder(a.slot) - mealSlotOrder(b.slot));

	if (rows.length === 0) return null;

	const meal = rows.find((row) => row.slot === 'dinner') ?? rows[rows.length - 1];
	// The first dish planned leads — its photo, its link, its cook.
	const sameMeal = rows.filter((row) => row.slot === meal.slot);

	return {
		name: meal.name,
		slot: meal.slot,
		recipeId: meal.recipeName ? meal.recipeId : null,
		imagePath: meal.imagePath,
		cook:
			meal.cookName && meal.cookColor
				? { displayName: meal.cookName, color: meal.cookColor }
				: null,
		sides: sameMeal.slice(1).map((row) => row.name),
		others: rows.length - sameMeal.length
	};
}

/** What is left to buy. A checklist's open rows are not shopping (plan 36 step 2). */
function countUnchecked(householdId: string): number {
	const row = db
		.select({ n: count() })
		.from(shoppingItems)
		.where(
			and(
				eq(shoppingItems.householdId, householdId),
				isNull(shoppingItems.checkedAt),
				notOnChecklist()
			)
		)
		.get();

	return row?.n ?? 0;
}

/**
 * "{n} tasks due today" counts today's *and* everything that already slipped
 * (→ SPEC §2.4) — household-wide, not just mine. Tasks belonging to a member on
 * holiday are paused and don't count, which is what the away banner promises.
 */
function countDueOrOverdue(householdId: string, today: CalendarDate): number {
	const row = db
		.select({ n: count() })
		.from(tasks)
		.leftJoin(members, eq(tasks.assigneeMemberId, members.id))
		.where(
			and(eq(tasks.householdId, householdId), lte(tasks.dueDate, today), assigneeNotAway(today))
		)
		.get();

	return row?.n ?? 0;
}

/** How many completions Home's activity card shows [8b]. */
const ACTIVITY_LINES = 2;

function recentActivity(householdId: string, timezone: string): ActivityEntry[] {
	const rows = db
		.select(completionRowColumns)
		.from(taskCompletions)
		.leftJoin(members, eq(taskCompletions.memberId, members.id))
		.where(and(eq(taskCompletions.householdId, householdId), eq(taskCompletions.action, 'done')))
		// `id` breaks ties for completions logged in the same millisecond.
		.orderBy(desc(taskCompletions.completedAt), desc(taskCompletions.id))
		// A task done together is one line of several rows, one per doer, and a
		// household has as many members as there are colours.
		.limit(ACTIVITY_LINES * MEMBER_COLORS.length)
		.all();

	return groupCompletions(rows)
		.slice(0, ACTIVITY_LINES)
		.map(({ completedAt, ...entry }) => ({
			...entry,
			time: formatTimeIn(completedAt, timezone)
		}));
}

/**
 * Points scored this household-local calendar month, ranked. No reset job: the
 * month is always derived from the completion timestamps (→ DECISIONS #9).
 */
function monthStandings(
	householdId: string,
	memberId: string,
	today: CalendarDate,
	timezone: string,
	roster: HouseholdMember[]
): Standings | null {
	// The Tasks tab's points tiles read the same helper, so the strip and the
	// tiles can never disagree about what somebody has scored this month.
	// `monthPointsByMember` only counts — the language in the context is for the
	// helpers that write dates out, which this one doesn't reach.
	const pointsByMember = monthPointsByMember(householdId, {
		today,
		timezone,
		locale: DEFAULT_LOCALE
	});
	// The roster comes from the layout, so the avatar stack and this ranking can
	// never be computed against two different reads of `members`.
	const ranked = roster
		.map((member) => ({
			id: member.id,
			displayName: member.displayName,
			points: pointsByMember.get(member.id) ?? 0
		}))
		.sort((a, b) => b.points - a.points);

	const mine = ranked.find((entry) => entry.id === memberId);

	// Sorted descending, so the leader having nothing means nobody has scored —
	// or the only scores belong to members who have left. Either way, no strip.
	if (!mine || ranked[0].points === 0) return null;

	// Competition ranking: equal scores share the better position.
	const rank = ranked.findIndex((entry) => entry.points === mine.points) + 1;
	const tiedForLead =
		rank === 1 && ranked.filter((entry) => entry.points === mine.points).length > 1;

	// Leading? Look down at the runner-up. Otherwise up at whoever tops the list.
	const rival = rank === 1 ? ranked.find((entry) => entry.points < mine.points) : ranked[0];

	return {
		rank,
		tiedForLead,
		points: mine.points,
		rival: rival
			? { displayName: rival.displayName, gap: Math.abs(mine.points - rival.points) }
			: null
	};
}

/** Built from the layout's overdue rows — the tab badge counts the same list. */
function overdueSummary(overdue: OverdueTask[], member: Member): OverdueSummary | null {
	const oldest = overdue[0];
	if (!oldest) return null;

	return {
		count: overdue.length,
		oldestName: oldest.name,
		mine: oldest.assigneeMemberId === member.id
	};
}
