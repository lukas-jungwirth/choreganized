/**
 * Every word the app says, in English — the language the design is drawn in and
 * the one the copy is authored against (`design/Hearth.dc.html`, docs/SPEC.md).
 *
 * **This file is the schema.** `Messages` is `typeof en`, and `de.ts` is typed
 * as `Messages`, so a key added here without a German twin fails `npm run
 * check` rather than falling back to English at runtime. There is no lookup by
 * string and no missing-key path: `m.tasks.title` either compiles or it doesn't.
 *
 * Conventions:
 *
 * - Sections mirror the app's screens, plus `common` for words that genuinely
 *   repeat and `date` / `units` / `task` for the shared vocabulary.
 * - Anything with a number, a name or a plural in it is a **function**, so each
 *   language writes its own agreement rules instead of interpolating into a
 *   sentence shape English happened to have.
 * - Strings stay verbatim from SPEC/design, curly apostrophes and all.
 * - Screen anchors ([4a], [7c]) point at `design/Hearth.dc.html`.
 */
import {
	dayOfMonth,
	daysBetween,
	formatDayRange,
	formatDayStamp,
	formatBirthday,
	formatMonthName,
	formatMonthOfYear,
	formatMonthRange,
	formatMonthSpan,
	formatShortDate,
	formatWeekday,
	formatWeekdayLong,
	formatWeekdayShort,
	formatWeekdays,
	needsYear,
	weekOfMonth,
	type CalendarDate
} from '$lib/utils/dates';
import type { AlbumName } from '$lib/assets/mascot/album';
import type { DaySlot, Weekday } from '$lib/assets/mascot/everyday';
import { INTL_LOCALE } from '$lib/i18n/locale';
import type { RepeatUnit } from '$lib/utils/expenses';
import type { HolidayKey } from '$lib/utils/holidays';
import { formatAmount, formatIngredient } from '$lib/utils/ingredients';
import { currencyAfter, currencySymbol, formatMoney } from '$lib/utils/money';
import type { MealSlot } from '$lib/utils/meals';
import type { ImportSource } from '$lib/utils/recipes';
import { formatQuantity, type UnitLabels } from '$lib/utils/shopping';
import type { RecurUnit, TaskSchedule } from '$lib/utils/tasks';

/**
 * A sentence with an emphasised run inside it. Expressed as parts rather than
 * as markup in a string, because `{@html}` on translated copy is a standing
 * invitation to inject something, and because where the emphasis falls is a
 * translator's decision — German puts it in a different place than English as
 * often as not.
 */
export type RichText = readonly { text: string; strong?: boolean }[];

/**
 * A sentence with form fields inside it [10b]: the words, in the language's
 * order, and where each field sits between them.
 */
export type SentencePart = string | { field: 'payer' | 'amount' | 'what' };

/** Bound into every date wrapper below, so a screen never passes a language. */
const L = 'en';

/** What a draft was read from, as the review's sentences name it (→ `ImportSource`). */
const SAYS: Record<ImportSource, string> = {
	page: 'The page says',
	text: 'Your text says',
	photo: 'The photos say',
	recipe: 'The saved recipe says'
};
const OFFERS: Record<ImportSource, string> = {
	page: 'The page offers',
	text: 'Your text offers',
	photo: 'The photos offer',
	recipe: 'The saved recipe offers'
};
const IN: Record<ImportSource, string> = {
	page: 'on the page',
	text: 'in your text',
	photo: 'in the photos',
	recipe: 'in the saved recipe'
};

const COUNTS = [
	'zero',
	'one',
	'two',
	'three',
	'four',
	'five',
	'six',
	'seven',
	'eight',
	'nine',
	'ten'
];

/**
 * Who a balance sentence is about [10a]: named up to three ("Elisabeth and
 * Marco"), counted from four ("Four people"), capitalised when it opens one.
 */
function people(names: string[], start: boolean): string {
	if (names.length < 4) return list(names);
	const count = COUNTS[names.length] ?? String(names.length);
	return `${start ? count[0].toUpperCase() + count.slice(1) : count} people`;
}

/**
 * Units are stored canonically ('pcs', 'tbsp') and shown per language, so
 * switching language re-labels the list rather than rewriting it. Anything a
 * member typed that isn't in the table shows exactly as typed.
 */
const UNITS: UnitLabels = {
	pcs: 'pcs',
	g: 'g',
	kg: 'kg',
	ml: 'ml',
	L: 'L',
	pack: 'pack',
	tbsp: 'tbsp',
	tsp: 'tsp'
};

/**
 * The holidays Austrian shops close for (→ `utils/holidays.ts`, SPEC §3.6).
 * The module keeps the dates and the keys; a name is copy, and copy lives here
 * — so English reads "Corpus Christi" where German reads "Fronleichnam".
 */
const HOLIDAYS: Record<HolidayKey, string> = {
	newYear: 'New Year’s Day',
	epiphany: 'Epiphany',
	easterMonday: 'Easter Monday',
	labourDay: 'Labour Day',
	ascension: 'Ascension Day',
	whitMonday: 'Whit Monday',
	corpusChristi: 'Corpus Christi',
	assumption: 'Assumption Day',
	nationalDay: 'National Day',
	allSaints: 'All Saints’ Day',
	christmas: 'Christmas Day',
	stStephen: 'St Stephen’s Day'
};

/**
 * "Christmas Day and St Stephen's Day" — a run of shut days can hold two
 * holidays. `Intl` knows each language's joiner, which is the whole reason not
 * to write `.join(' & ')` here and again in German.
 */
function list(items: string[]): string {
	return new Intl.ListFormat(INTL_LOCALE[L], { style: 'long', type: 'conjunction' }).format(items);
}

/** "Rent, Netflix and 4 more": a sentence that names things stays one line or two. */
function few(names: string[]): string {
	return list(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names);
}

/**
 * The last day to shop, named the way you'd say it out loud: "today" while
 * there is still time today, "tomorrow", else the weekday. Never a bare date —
 * the notice never runs more than three days, so a weekday can't be ambiguous.
 */
/** "1st", "2nd", "3rd", "11th", "22nd" — a day of the month said the English way. */
function ordinal(day: number): string {
	const teen = day % 100 >= 11 && day % 100 <= 13;
	const suffix = teen ? 'th' : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');
	return `${day}${suffix}`;
}

/** "first" … "fourth", or "last": which week of its month a date is in. */
function weekName(date: CalendarDate): string {
	const week = weekOfMonth(date);
	return week === 'last' ? 'last' : ['first', 'second', 'third', 'fourth'][week];
}

/** The day a task keeps to (→ SPEC §5.2): "Sundays", "first Sunday", "on the 6th". */
function scheduleDay(unit: RecurUnit, schedule: TaskSchedule): string {
	const weekday = formatWeekdayLong(schedule.anchor, L);
	if (unit === 'week') return `${weekday}s`;
	if (schedule.by === 'day') return `on the ${ordinal(Number(schedule.anchor.slice(8, 10)))}`;
	return `${weekName(schedule.anchor)} ${weekday}`;
}

function shoppingDay(lastOpenDay: CalendarDate, today: CalendarDate): string {
	const days = daysBetween(today, lastOpenDay);
	if (days <= 0) return 'today';
	if (days === 1) return 'tomorrow';
	return formatWeekdayLong(lastOpenDay, L);
}

/** "Saturday, December 19": a birthday by its weekday and day. */
function birthdayDate(date: CalendarDate): string {
	return `${formatWeekdayLong(date, L)}, ${formatBirthday(date.slice(5), L)}`;
}

export const en = {
	/* ── The document itself ───────────────────────────────────────────────── */
	meta: {
		/** `<meta name="description">`, set in the root layout (→ app.html). */
		description:
			'Little helpers for every day. A shared household app for shopping, meal planning and chores.'
	},

	/* ── Words that repeat everywhere ──────────────────────────────────────── */
	common: {
		saveChanges: 'Save changes',
		cancel: 'Cancel',
		edit: 'Edit',
		backToHome: 'Back to home',
		anyone: 'Anyone',
		name: 'Name',
		appName: 'Haushaltsheld',
		/** Browser tab: "Tasks · Haushaltsheld". */
		pageTitle: (screen: string) => `${screen} · Haushaltsheld`
	},

	/* ── The kit's own words ───────────────────────────────────────────────── */
	/*
	 * `lib/components/ui` takes its copy from props, so this is only the handful
	 * of labels a component supplies itself — mostly the ones nobody sees until
	 * they're read out.
	 */
	ui: {
		/** BottomSheet's × [3a], and CenterModal's. */
		close: 'Close',
		/** Banner's optional dismiss × [4a]. */
		dismiss: 'Dismiss',
		search: 'Search',
		clearSearch: 'Clear search',
		/** Stepper's − and + [3a] — the label reads "Decrease quantity". */
		decrease: (label: string) => `Decrease ${label.toLowerCase()}`,
		increase: (label: string) => `Increase ${label.toLowerCase()}`,
		/** ColorPicker [5c]: the palette, and why a swatch is greyed out. */
		yourColour: 'Your colour',
		colours: {
			sage: 'Sage',
			terracotta: 'Terracotta',
			blue: 'Blue',
			amber: 'Amber',
			plum: 'Plum',
			teal: 'Teal',
			indigo: 'Indigo',
			rose: 'Rose'
		},
		colourTaken: (colour: string) => `${colour}, already taken`,
		/** Sorting a list: the arrows in a row's sheet, and what a keyboard drag says. */
		sort: {
			place: 'Place in the list',
			of: (place: number, count: number) => `${place} of ${count}`,
			up: (name: string) => `Move ${name} up`,
			down: (name: string) => `Move ${name} down`,
			picked: (name: string) => `Moving ${name}. The arrow keys move it, Enter puts it down.`,
			moved: (name: string, place: number, count: number) => `${name}: ${place} of ${count}`,
			dropped: (name: string, place: number, count: number) =>
				`${name} put down: ${place} of ${count}`
		}
	},

	/* ── The tab bar [02] ──────────────────────────────────────────────────── */
	/**
	 * What `announce()` says to a screen reader once something is done and the
	 * screen only shows it (→ DECISIONS #393). Whole sentences: two can follow.
	 */
	said: {
		saved: 'Saved.',
		added: (name: string) => `${name} added.`,
		removed: (name: string) => `${name} removed.`,
		deleted: (name: string) => `${name} deleted.`,
		planned: (meal: string) => `${meal} planned.`,
		movedTo: (task: string, day: string) => `${task} moved to ${day}.`,
		/** A recurring expense was stopped. */
		stopped: (expense: string) => `${expense} no longer repeats.`
	},
	nav: {
		home: 'Home',
		/** The tab is "Lists" since plan 36; the key keeps its old name. */
		shopping: 'Lists',
		tasks: 'Tasks',
		cooking: 'Cooking',
		expenses: 'Expenses',
		/** The tab bar itself, for a screen reader's landmark list. */
		sections: 'Sections',
		/** The Tasks tab's overdue badge, read out rather than seen. */
		overdueBadge: (count: number) => `${count} overdue`,
		/** SubHeader's chevron, when a screen doesn't name where it goes back to. */
		back: 'Back'
	},

	/* ── Dates ─────────────────────────────────────────────────────────────── */
	/*
	 * The formatters, bound to this language. `$lib/utils/dates` owns the
	 * calendar arithmetic and asks `Intl` for month and weekday names; what lives
	 * here is the handful of formats that mix a date with words of our own — and
	 * those differ far enough between languages ("in 2 days" vs "in 2 Tagen",
	 * "3 days overdue" vs "seit 3 Tagen überfällig") that each writes its own
	 * rather than filling in a shape English chose.
	 */
	date: {
		/** "Jul 14" — the design's date shorthand [3b] [4b] [4d]. */
		short: (date: CalendarDate, withYear = false) => formatShortDate(date, L, withYear),
		/** The same, carrying its year only once it isn't this one. */
		shortAuto: (date: CalendarDate, today: CalendarDate) =>
			formatShortDate(date, L, needsYear(date, today)),
		/** "Sat" [4a]. */
		weekday: (date: CalendarDate) => formatWeekday(date, L),
		/** "MON" — the Cooking tab's day strip [04]. */
		weekdayShort: (date: CalendarDate) => formatWeekdayShort(date, L),
		/** "Thursday" — the plan-a-meal sheet's title [3d]. */
		weekdayLong: (date: CalendarDate) => formatWeekdayLong(date, L),
		/** "14" — the strip's number [04]. */
		dayOfMonth: (date: CalendarDate) => dayOfMonth(date),
		/** "July", or "Jun – Jul" across the turn of a month [04]. */
		monthRange: (from: CalendarDate, to: CalendarDate) => formatMonthRange(from, to, L),
		/** "June" / "June 2025" — what "load more" would reveal [8a]. */
		monthName: (date: CalendarDate, today: CalendarDate) => formatMonthName(date, today, L),
		/** "March 14" — a birthday, which has no year (→ `utils/birthday`). */
		birthday: (birthday: string) => formatBirthday(birthday, L),
		/** "March" — a month on its own, for the birthday picker. */
		monthOfYear: (month: number) => formatMonthOfYear(month, L),
		/** "Dec 24 – 25" — days of any year, `MM-DD` (the raccoon album). */
		dayRange: (from: string, to: string) => formatDayRange(from, to, L),
		/** "Dec – Feb" — months of any year, 1–12, going round it (the raccoon album). */
		monthSpan: (from: number, to: number) => formatMonthSpan(from, to, L),

		/** How the history feed heads a day: "Today", "Yesterday", "Mon 14 Jul" [8a]. */
		dayLabel: (date: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, date);
			if (days === 0) return 'Today';
			if (days === -1) return 'Yesterday';
			return formatDayStamp(date, L, needsYear(date, today));
		},

		/**
		 * The due half of a task's meta line (→ SPEC §5.1): "due today", "due
		 * tomorrow", "in 2 days", "3 days overdue", "Sat", "Jul 14".
		 *
		 * [4a] draws both "in 2 days" (due in two) and "Sat" (due in four), so the
		 * switch from counting days to naming the day sits between them; past a
		 * week a weekday name stops being unambiguous and the date takes over.
		 */
		dueMeta: (dueDate: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, dueDate);
			if (days < 0) return days === -1 ? '1 day overdue' : `${-days} days overdue`;
			if (days === 0) return 'due today';
			if (days === 1) return 'due tomorrow';
			if (days <= 3) return `in ${days} days`;
			if (days <= 6) return formatWeekday(dueDate, L);
			return formatShortDate(dueDate, L, needsYear(dueDate, today));
		},

		/**
		 * A date the way a picker labels it — "Today · Jul 17", "Sat · Jul 19",
		 * "Jul 24" [3b] [4c]. Same near/far split as `dueMeta`, but always
		 * carrying the date itself: this labels a value you are choosing, where
		 * "in 2 days" alone would leave you counting.
		 */
		dateLabel: (date: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, date);
			const short = formatShortDate(date, L, needsYear(date, today));
			if (days === 0) return `Today · ${short}`;
			if (days === 1) return `Tomorrow · ${short}`;
			if (days === -1) return `Yesterday · ${short}`;
			if (days > 1 && days <= 6) return `${formatWeekday(date, L)} · ${short}`;
			return short;
		}
	},

	/* ── Units and amounts ─────────────────────────────────────────────────── */
	units: {
		/** The dropdown in [3a], in the order it offers them. */
		labels: UNITS,
		/** "×6", "2 L" — the shopping row's badge [3a]. */
		quantity: (quantity: number | null, unit: string | null) =>
			formatQuantity(quantity, unit, UNITS),
		/** "250 g" — the recipe's right-hand column [7a]. */
		amount: (quantity: number | null, unit: string | null) => formatAmount(quantity, unit, UNITS),
		/** "250 g mushrooms" — one stored ingredient as an editable line [3c]. */
		ingredient: (row: { quantity: number | null; unit: string | null; name: string }) =>
			formatIngredient(row, UNITS)
	},

	/* ── Task vocabulary ───────────────────────────────────────────────────── */
	/*
	 * The words for the values in `$lib/utils/tasks` — that module keeps the
	 * numbers (5/10/20/40 points, every-2-weeks), this keeps their names.
	 */
	task: {
		/** Effort → points [3b], the canonical four plus None · 0 (→ DECISIONS #2, #115). */
		efforts: {
			none: 'None',
			small: 'Small',
			medium: 'Medium',
			large: 'Large',
			huge: 'Very large'
		},
		/** The Repeat dropdown's fixed choices (→ SPEC §5.2). */
		repeats: {
			none: 'One-off',
			'day-1': 'Every day',
			'week-1': 'Every week',
			'week-2': 'Every 2 weeks',
			'month-1': 'Every month'
		},
		/** The row that reveals the count + unit pair. */
		repeatCustom: 'Custom…',
		/** The custom row's unit dropdown — plural, because a count reads before it. */
		customUnits: {
			day: 'days',
			week: 'weeks',
			month: 'months'
		},
		/** Snooze presets [4c], counted from today (→ SPEC §5.5). */
		snoozes: {
			tomorrow: 'Tomorrow',
			days3: 'In 3 days',
			week1: 'In 1 week',
			weeks2: 'In 2 weeks'
		},
		/**
		 * The same four offsets counted from a *future* due date instead [4c] —
		 * a task that isn't asking anything of you yet is rescheduled, not
		 * snoozed, so the presets name the shift rather than the day
		 * (→ SPEC §5.5, DECISIONS #128).
		 */
		postpones: {
			tomorrow: 'A day later',
			days3: '3 days later',
			week1: 'A week later',
			weeks2: '2 weeks later'
		},
		/** Popular starters [7f] — the name a tap writes into the database. */
		starters: {
			bins: 'Take out the bins',
			bedsheets: 'Change the bedsheets',
			bathroom: 'Clean the bathroom'
		},

		/**
		 * The repeat half of a task's meta line: "One-off", "Weekly", "Every 2
		 * weeks", "Monthly" [05] [4a]. The three every-one cadences get their own
		 * word because that's what the design writes; everything else counts.
		 */
		repeat: (unit: RecurUnit, interval: number, schedule: TaskSchedule | null = null) => {
			if (unit === 'none') return 'One-off';
			const cadence =
				interval === 1
					? unit === 'day'
						? 'Daily'
						: unit === 'week'
							? 'Weekly'
							: 'Monthly'
					: `Every ${interval} ${unit}s`;
			// A task that keeps to the schedule names its day: "Monthly, first Sunday".
			return schedule && unit !== 'day' ? `${cadence}, ${scheduleDay(unit, schedule)}` : cadence;
		},

		/** "+10" — a task's worth, wherever points are a badge. */
		points: (points: number) => `+${points}`,
		/** A task done together, in the feeds: what each doer got (→ SPEC §5.8). */
		pointsEach: (points: number) => `+${points} each`,
		/** Who did it, in the feeds: "Lukas", "Lukas and Elisabeth". */
		doers: (names: string[]) => list(names),

		/**
		 * The overdue card's footer, left half: "It's Elisabeth's turn" [4a]. An
		 * unassigned task belongs to whoever gets there first, which is worth
		 * saying out loud on the one card that's shouting.
		 */
		turn: (assigneeName: string | null, isMine: boolean) => {
			if (!assigneeName) return 'Anyone can pick this up';
			return isMine ? "It's your turn" : `It's ${assigneeName}'s turn`;
		},

		/** The same as a label rather than a sentence: "Lukas's turn" [4b] [4d]. */
		turnLabel: (assigneeName: string | null, isMine: boolean) => {
			if (!assigneeName) return 'Anyone';
			return isMine ? 'Your turn' : `${assigneeName}'s turn`;
		},

		/**
		 * "reminded yesterday & this morning" [4a], built from the two flag
		 * columns — whatever is set, in the order the nudges go out, and nothing
		 * at all when neither has fired (→ SPEC §5.6).
		 */
		reminderNote: (sentOn: (CalendarDate | null)[], today: CalendarDate) => {
			const phrases: string[] = [];

			for (const date of sentOn) {
				if (!date) continue;
				// The nudges go out at 08:00 household-local, so today's is this
				// morning's.
				const days = daysBetween(today, date);
				const phrase =
					days === 0 ? 'this morning' : days === -1 ? 'yesterday' : formatShortDate(date, L);
				// Both nudges can land on the same morning after downtime; say it once.
				if (!phrases.includes(phrase)) phrases.push(phrase);
			}

			return phrases.length ? `reminded ${phrases.join(' & ')}` : null;
		}
	},

	/* ── Shopping [03] [3a] [7d] [7g] ──────────────────────────────────────── */
	shopping: {
		title: 'Lists',
		manageStores: 'Manage lists',
		/** The group items with no store fall into — also the fallback in copy. */
		other: 'Other',

		empty: {
			title: 'Nothing on any list yet',
			copy: 'Add things as you run out. Every shop gets a list of its own.',
			cta: 'Add first item'
		},

		/** The add field [L2] [L3]: its icon is the list it adds to. */
		quickAdd: {
			/** Only when the household has no list at all. */
			placeholder: 'Add an item…',
			addTo: (list: string) => `Add to ${list}…`,
			/** The icon button in front of the field. */
			choose: (list: string) => `Adding to ${list}. Choose another list`,
			/** The menu of every list under that button. */
			menu: 'Lists',
			/** The line under the field when a known name moved the icon [L3]. */
			remembered: (list: string): RichText => [
				{ text: 'Goes on ' },
				{ text: list, strong: true },
				{ text: ', like last time.' }
			],
			/** After that line: keep the field on the list it was on. */
			keepHere: 'Keep here',
			keepOn: (list: string) => `Keep here, on ${list}`,
			/**
			 * The chip that shows the amount read from the line (plan 37). A toggle:
			 * its pressed state says whether it applies.
			 */
			amount: (amount: string) => `Read ${amount} as the amount`,
			submit: 'Add item',
			/**
			 * Under the field after an add that wrote no new row: the same thing was
			 * open on that list already, and the typed amount went onto it.
			 */
			toppedUp: (item: string, amount: string): RichText => [
				{ text: item, strong: true },
				{ text: ' was already on the list, now ' },
				{ text: amount, strong: true },
				{ text: '.' }
			],
			/** …or it was there already and nothing needed to change. */
			already: (item: string): RichText => [
				{ text: item, strong: true },
				{ text: ' is already on the list.' }
			]
		},

		/**
		 * The names the add field completes from — everything this household has
		 * put on the list before (→ SPEC §3.1). The options are household
		 * content, so all this needs is a name for the list they sit in.
		 */
		suggestions: {
			label: 'Suggestions'
		},

		/** The last line of a list's card: what was ticked off there today. */
		bought: {
			foot: (count: number) => `${count} bought`
		},

		/** Lists (plan 36): the cards, an opened list, New list [L6]. */
		lists: {
			/** A list whose every row is ticked off. */
			allDone: 'All done',
			toGet: (count: number) => `${count} to get`,
			/** Under the overview's title. */
			thingsToGet: (count: number) => (count === 1 ? '1 thing to get' : `${count} things to get`),
			nothingToGet: 'Nothing to get',
			/** An opened list's subtitle [L5]. */
			openedStatus: (left: number, bought: number) => `${left} to get · ${bought} bought`,
			/** The pill at a card's end: it opens the list and says what is left. */
			openWith: (list: string, left: number) =>
				left > 0 ? `Open ${list}, ${left} to get` : `Open ${list}, all done`,
			/** The ⋯ on an opened list. */
			edit: (list: string) => `Edit ${list}`,
			/** What the field's menu says is on a list: a count, or nothing. */
			status: (left: number) => (left > 0 ? String(left) : 'empty'),
			/** An opened list with nothing on it. */
			nothingYet: 'Nothing on it yet',
			notFound: 'This list is gone.',
			newList: 'New list',
			editTitle: 'Edit list',
			name: 'Name',
			namePlaceholder: 'Camping weekend',
			icon: 'Icon',
			create: 'Create list',
			/** The New list sheet's switch [L6]: the two kinds, no explanation. */
			kinds: {
				label: 'Kind of list',
				buy: 'Shopping list',
				checklist: 'Checklist'
			},
			/** A checklist: how far it is, on the overview row and in the field's menu. */
			ticked: (done: number, total: number) => `${done}/${total}`,
			/** A checklist's line on the overview: what is left, then the first names. */
			checklistPeek: (left: number, names: string) => `${left} left · ${names}`,
			/** An opened checklist's subtitle [L4], and its ring's spoken label. */
			doneOf: (done: number, total: number) => `${done} of ${total} done`,
			startOver: 'Start over',
			/**
			 * Changing the kind of a list that has ticked rows (plan 36: "the kind
			 * can be changed later"). Says what happens to them.
			 */
			toChecklist: {
				title: (list: string) => `Make ${list} a checklist?`,
				copy: (count: number) =>
					count === 1
						? 'Its 1 bought item stays ticked until you start the list over.'
						: `Its ${count} bought items stay ticked until you start the list over.`,
				confirm: 'Make it a checklist'
			},
			toShopping: {
				title: (list: string) => `Make ${list} a shopping list?`,
				copy: (count: number) =>
					count === 1
						? 'Its 1 ticked item goes under “1 bought” and is cleared overnight.'
						: `Its ${count} ticked items go under “${count} bought” and are cleared overnight.`,
				confirm: 'Make it a shopping list'
			},
			/** What each of the twelve icons is called, for a screen reader. */
			icons: {
				basket: 'Basket',
				bag: 'Bag',
				droplet: 'Drop',
				pill: 'Pill',
				hammer: 'Hammer',
				gift: 'Gift',
				luggage: 'Suitcase',
				tent: 'Tent',
				door: 'Door',
				paw: 'Paw',
				book: 'Book',
				home: 'House'
			}
		},

		row: {
			check: (item: string) => `Check off ${item}`,
			uncheck: (item: string) => `Put ${item} back on the list`,
			/** A ticked checklist row: the avatar on it, in words. */
			tickedBy: (name: string) => `ticked by ${name}`,
			reorder: (item: string) => `Drag to reorder ${item}`
		},

		/**
		 * The few seconds after a tick, above the tab bar (→ SPEC §3.1). Parts,
		 * not a string, so the name is the bold run and each language decides
		 * where the emphasis falls — English leads with it, another might not.
		 */
		undo: {
			checked: (item: string): RichText => [{ text: item, strong: true }, { text: ' checked off' }],
			/** Start over on a checklist [L4]. */
			startedOver: (list: string): RichText => [
				{ text: list, strong: true },
				{ text: ' started over' }
			],
			action: 'Undo'
		},

		/**
		 * A housemate changed the list while you were looking at it (→ SPEC §3.1,
		 * DECISIONS #135). The row already ticks itself off where it stands, in
		 * their colour — this is for the half of the list that is below the fold,
		 * and for an add, which has no row of yours to animate.
		 *
		 * Parts rather than a string, like `undo.checked`: the item is the bold
		 * run, and each language decides where that falls.
		 */
		live: {
			checked: (member: string, item: string): RichText => [
				{ text: `${member} got ` },
				{ text: item, strong: true }
			],
			checkedMany: (member: string, count: number): RichText => [
				{ text: `${member} got ` },
				{ text: count === 1 ? '1 thing' : `${count} things`, strong: true }
			],
			added: (member: string, item: string): RichText => [
				{ text: `${member} added ` },
				{ text: item, strong: true }
			],
			addedMany: (member: string, count: number): RichText => [
				{ text: `${member} added ` },
				{ text: count === 1 ? '1 thing' : `${count} things`, strong: true }
			]
		},

		/** Add / edit item [3a]. */
		sheet: {
			add: 'Add item',
			edit: 'Edit item',
			name: 'Item',
			namePlaceholder: 'Sourdough bread',
			quantity: 'Quantity',
			unit: 'Unit',
			/** A taste of the dropdown, under the field. */
			unitHint: 'pcs · g · kg · ml · L …',
			store: 'List',
			/** The CTA names where the item is going. */
			addTo: (store: string) => `Add to ${store} list`,
			addToList: 'Add to the list',
			/** Editing: who put it on the list (the row no longer shows them). */
			addedBy: (member: string) => `Added by ${member}`,
			delete: 'Delete item'
		},

		/** Manage lists (was Manage stores [7g]): the order the overview follows. */
		stores: {
			title: 'Manage lists',
			back: 'Back to lists',
			add: 'Add a list',
			items: (count: number) => (count === 1 ? '1 item' : `${count} items`),
			moveUp: (store: string) => `Move ${store} up`,
			moveDown: (store: string) => `Move ${store} down`,
			help: 'The overview follows this order, and the add field starts on the first shopping list.',
			deleteLabel: 'Delete list',
			deleteFailed: 'The list couldn’t be deleted. Try again.',
			deleteConfirm: (store: string) => `Delete ${store}?`,
			deleteMoves: (count: number) =>
				count === 1
					? 'Its 1 item moves to “Other”, so nothing falls off the list.'
					: `Its ${count} items move to “Other”, so nothing falls off the list.`,
			deleteEmpty: 'Nothing is on it, so nothing else changes.',
			/** A checklist's rows go with it (plan 36 step 2). */
			deleteChecklist: (count: number) =>
				count === 1 ? 'Its 1 item is deleted with it.' : `Its ${count} items are deleted with it.`,
			/**
			 * The three stores a new household starts with (→ SPEC §3.4). Written
			 * into the database when the household is created, in whatever language
			 * the person creating it was reading — theirs to rename afterwards.
			 */
			defaults: {
				grocery: 'Grocery',
				drugstore: 'Drugstore',
				hardware: 'Hardware store'
			}
		}
	},

	/* ── Home [8b] ─────────────────────────────────────────────────────────── */
	home: {
		title: 'Home',
		/**
		 * The header, above the member's name (→ SPEC §2).
		 *
		 * The `: string` matters: a function whose branches are all literals infers
		 * a literal *union*, and `de.ts` would then have to return the English
		 * words to type-check. Annotate any message function that never
		 * interpolates.
		 */
		greeting: (time: 'morning' | 'afternoon' | 'evening'): string =>
			time === 'morning'
				? 'Good morning'
				: time === 'afternoon'
					? 'Good afternoon'
					: 'Good evening',
		/** The gear in the header's corner, Home's one way into Settings (→ DECISIONS #266). */
		openSettings: 'Settings',
		/** The faces under the greeting: a picture, not a button, and the only
		 *  place the household is named out loud. */
		householdFaces: (names: string) => `Household: ${names}`,
		/** The raccoon is a button: six taps and it ducks away for another (→ DECISIONS #223). */
		pokeRaccoon: 'Poke the raccoon',
		/** Admin mode only (→ plan 34): tapping the raccoon picks any pose. */
		raccoonPicker: {
			open: 'Pick a raccoon',
			title: 'Pick a raccoon',
			today: 'Today',
			backToToday: 'Back to today’s raccoon'
		},

		/**
		 * The card at the very top of Home: the one chore that's on this member
		 * next, with the two taps it deserves (→ SPEC §2.1).
		 *
		 * `meta` is handed the two phrases the rest of the app already writes —
		 * "due today" and "Weekly" — and joins them itself, because the casing is a
		 * language's business: English starts the line with a capital and puts the
		 * cadence mid-sentence, where the Repeat dropdown had it capitalised.
		 * Lowercasing the first character rather than the whole word keeps "Every 2
		 * weeks" (and German's "Alle 2 Wochen") intact. A 0-point chore says
		 * nothing about points (→ DECISIONS #115).
		 */
		nextChore: {
			eyebrow: 'Your next chore',
			/** Every card past the first in Home's stack (→ SPEC §2.1). */
			alsoEyebrow: 'Also on you',
			/** The stack's counter, read aloud; the screen shows "2 / 3". */
			position: (index: number, total: number) => `${index} of ${total}`,
			/** Past the last card: the window holds more than the stack shows. */
			more: (count: number) => `+${count} more`,
			/** The "+N more" link, read aloud. */
			moreLabel: (count: number) =>
				count === 1 ? '1 more chore in Tasks' : `${count} more chores in Tasks`,
			meta: (due: string, repeat: string, points: number) => {
				const line = `${due.charAt(0).toUpperCase() + due.slice(1)} · ${repeat.charAt(0).toLowerCase() + repeat.slice(1)}`;
				return points > 0 ? `${line} · worth ${points} pts` : line;
			},
			markDone: 'Mark done'
		},

		overdue: {
			count: (count: number) => (count === 1 ? '1 task overdue' : `${count} tasks overdue`),
			/** The oldest one by name, and whether it is this member's [4e]. */
			detail: (task: string, mine: boolean) => (mine ? `${task} · your turn` : task),
			view: 'View'
		},

		/** The two counts [8b]; each reads *after* its number. */
		stats: {
			shopping: 'on shopping list',
			tasksDue: (count: number): string => (count === 1 ? 'task due today' : 'tasks due today')
		},

		dinner: {
			/**
			 * The card shows today's dinner, and falls back to whatever else the
			 * day holds when there is none — so the eyebrow has to say which meal
			 * it ended up showing (→ `services/home.ts`, DECISIONS #126).
			 */
			eyebrow: (slot: MealSlot) => (slot === 'dinner' ? 'Tonight’s dinner' : `Today’s ${slot}`),
			cooking: (cook: string) => `${cook} is cooking`,
			/** The rest of today, counted rather than listed — the tab is the list. */
			more: (count: number) => (count === 1 ? '+1 more today' : `+${count} more today`),
			/** Every dish of the meal the card shows: "Schnitzel + Salad" (→ #358). */
			dishes: (names: string[]) => names.join(' + '),
			add: 'Add tonight’s dinner'
		},

		activity: {
			title: 'Recent activity',
			/** The whole card links to History; this is the affordance. */
			all: 'All'
		},

		/** Where you stand this month — one line, no scoreboard. */
		standings: {
			tied: 'You’re tied this month',
			rank: (rank: number) => {
				const ordinals = ['1st', '2nd', '3rd', '4th', '5th'];
				return `You’re ${ordinals[rank - 1] ?? `${rank}th`} this month`;
			},
			each: (points: number) => `${points} pts each`,
			solo: (points: number) => `${points} pts this month`,
			ahead: (points: number, gap: number, rival: string) =>
				`${points} pts · ${gap} ahead of ${rival}`,
			behind: (points: number, gap: number, rival: string) =>
				`${points} pts · ${gap} behind ${rival}`
		}
	},

	/* ── Tasks [4a] [4b] [4c] [4d] ─────────────────────────────────────────── */
	tasks: {
		title: 'Tasks',
		/** Under the title [4a]: what is due — overdue first, since that's what to do first. */
		due: (overdue: number, today: number) =>
			overdue > 0 && today > 0
				? `${overdue} overdue · ${today} today`
				: overdue > 0
					? `${overdue} overdue`
					: today > 0
						? `${today} due today`
						: 'Nothing due today',
		/** The FAB [4a]; the sheet it opens titles itself. */
		newTask: 'New task',

		/**
		 * The list's five moods [4a]. Keyed by `TaskSectionKey`, which is all the
		 * server sends — a heading is copy, not data.
		 */
		sections: {
			overdue: 'Overdue',
			today: 'Today',
			upcoming: 'Upcoming',
			paused: 'Paused',
			undated: 'No date'
		},

		/** The segmented control above the list. */
		view: {
			label: 'Task view',
			todo: 'To do',
			history: 'History'
		},

		/**
		 * The To do → History link that took over from the recent-history preview
		 * [05]: how much got done lately, and the way through to the rest.
		 */
		summary: {
			doneThisWeek: (count: number) => `${count} done this week`,
			seeHistory: 'See history'
		},

		/** One per housemate on holiday [4a] — an info banner, never a warning. */
		awayBanner: {
			mine: (until: string) => `You're away until ${until}`,
			other: (name: string, until: string) => `${name} is away until ${until}`,
			detailMine: 'Your tasks are paused, nothing counts as overdue',
			detailOther: 'Their tasks are paused, nothing counts as overdue'
		},

		/** The brand-new household [7f]. */
		empty: {
			title: 'No tasks yet',
			copy: 'Add the chores you both forget and earn points when you tick them off. Start with a few?',
			starters: 'Popular starters',
			custom: 'Create a custom task'
		},

		/** The row [05] [4a]. */
		row: {
			/** The meta line's second half when the assignee is on holiday. */
			pausedUntil: (until: string) => `paused until ${until}`,
			/** An undated one-off has only its provenance to offer [05]. */
			addedBy: (name: string) => `added by ${name}`,
			/** The tick's label — it says what it will do, and to whose chore. */
			markDone: (task: string) => `Mark ${task} done`,
			markDoneFor: (task: string, assignee: string) => `Mark ${task} done (it's ${assignee}'s)`
		},

		/** The detail sheet [4b]. */
		detail: {
			wasDue: (date: string) => `was due ${date}`,
			pts: (points: number) => `${points} pts`,
			pausedNote: (name: string, until: string) =>
				`${name} is away until ${until}, so this one is paused, not overdue.`,
			markAsDone: (points: number) => `Mark as done · +${points}`,
			snooze: 'Snooze / reschedule',
			/** The roster, minus whoever has it (→ SPEC §5.3). */
			assignTo: (name: string) => `Assign to ${name}`,
			reassignTo: (name: string) => `Reassign to ${name}`,
			/** How the current member appears in those two rows. */
			me: 'me',
			/**
			 * With more than one person to hand it to, one row opens a list instead
			 * of a row per housemate (→ SPEC §5.3, DECISIONS #277).
			 */
			assign: 'Assign',
			reassign: 'Reassign',
			pickTitle: 'Who takes it?',
			/** The current member in that list: "Lukas (you)". */
			pickYou: (name: string) => `${name} (you)`,
			pickCurrent: 'current',
			pickBack: 'Back',
			skip: 'Skip this time',
			skipNote: '· no points',
			edit: 'Edit task',
			delete: 'Delete task',
			deleteConfirm: (task: string) => `Delete ${task}?`,
			deleteCopy:
				'It stops coming round. Everything already ticked off stays in history, and the points stay with the house.'
		},

		/** The celebration [4d]. */
		done: {
			label: 'Task completed',
			niceWork: (name: string) => `Nice work, ${name}!`,
			/** Done together (→ SPEC §5.4). Two are named or addressed, more are counted. */
			niceWorkTogether: (names: string[], includesMe: boolean) => {
				if (names.length === 2) {
					return includesMe ? 'Nice work, you two!' : `Nice work, ${list(names)}!`;
				}
				const count = ['three', 'four', 'five'][names.length - 3] ?? String(names.length);
				return `Nice work, all ${count}!`;
			},
			points: (points: number) => `+${points} points`,
			pointsEach: (points: number) => `+${points} ${points === 1 ? 'point' : 'points'} each`,
			/** The row of faces: who it is credited to, changeable until the pop-up closes. */
			who: 'Who did it?',
			whoYou: 'You',
			/** Read out on the last face left on: why a tap does nothing. */
			whoLast: 'Somebody has to have done it. Undo takes it back.',
			whoFailed: 'Couldn’t change that.',
			/** When it comes round again, and whose it is then; nobody's when anyone can take it. */
			nextDue: (date: string, name: string | null) =>
				name ? `Due again ${date} · ${name}` : `Due again ${date}`,
			/** The way out that keeps the tick; Undo is the other one. */
			close: 'Done',
			undo: 'Undo',
			undoFailed: 'Couldn’t undo that one.'
		},

		/**
		 * The "who did it?" choice [4d] — shown only when you tick off a task that
		 * was assigned to somebody else (→ SPEC §5.4). Whoever did it gets the
		 * points, and for an alternating task the next turn goes to the other.
		 */
		choice: {
			/** The dialog's a11y name. */
			label: 'Who did it?',
			/** The visible heading. */
			title: 'Who did it?',
			assigned: (name: string) => `This one’s assigned to ${name}.`,
			/** Credit the tapping member. */
			mine: 'I did it',
			/** Credit the assignee. */
			forThem: (name: string) => `${name} did it`
		},

		/**
		 * Snooze / reschedule [4c]. The sheet says which of the two it is doing:
		 * a task that has come due is *snoozed* (later than today), one still
		 * ahead of you is *rescheduled* (later than it was) — → SPEC §5.5.
		 */
		snooze: {
			title: 'Snooze until…',
			rescheduleTitle: 'Reschedule to…',
			orPick: 'Or pick a date',
			to: (date: string) => `Snooze to ${date}`,
			move: (date: string) => `Move to ${date}`,
			needsDate: 'Pick a date to snooze to.'
		},

		/** New / edit [3b]. */
		form: {
			new: 'New task',
			edit: 'Edit task',
			name: 'Task',
			namePlaceholder: 'Clean the bathroom',
			assignTo: 'Assign to',
			alternate: 'Alternate each time',
			/** "Lukas → Elisabeth → Lukas …" — the rotation, shown rather than promised. */
			rotation: (names: string[]) => `${names.join(' → ')} …`,
			repeat: 'Repeat',
			every: 'Every',
			unit: 'Unit',
			firstDue: 'First due',
			nextDue: 'Next due',
			/** Keep to the schedule (→ SPEC §5.2, plan 39). */
			keepSchedule: 'Keep to the schedule',
			scheduleOff: 'The next one counts from the day it’s done.',
			scheduleWeekly: (date: CalendarDate) =>
				`Always on a ${formatWeekdayLong(date, L)}, even if it’s done late.`,
			scheduleMonthly: 'Done late? The next one stays on its date.',
			/** Names the two choices for a screen reader. */
			scheduleWhich: 'Which day of the month',
			scheduleByWeekday: (date: CalendarDate) =>
				`On the ${weekName(date)} ${formatWeekdayLong(date, L)}`,
			scheduleByDay: (date: CalendarDate) => {
				const day = Number(date.slice(8, 10));
				return day >= 29 ? `On the ${ordinal(day)} (or the last day)` : `On the ${ordinal(day)}`;
			},
			/** "Coming up: Sun 6 Dec · Sun 3 Jan · Sun 7 Feb". */
			comingUp: (dates: string[]): RichText => [
				{ text: 'Coming up: ' },
				{ text: dates.join(' · '), strong: true }
			],
			/** "First on Sun 6 Dec, then a month after each time it's done." */
			countsFrom: (first: string, unit: 'week' | 'month', interval: number): RichText => [
				{ text: 'First on ' },
				{ text: first, strong: true },
				{
					text: `, then ${interval === 1 ? `a ${unit}` : `${interval} ${unit}s`} after each time it’s done.`
				}
			],
			dueShortcuts: 'Due date shortcuts',
			today: 'Today',
			tomorrow: 'Tomorrow',
			noDate: 'No date',
			effort: 'Effort → points',
			create: 'Create task'
		},

		/** The full feed [8a]. */
		historyScreen: {
			emptyTitle: 'Nothing done yet',
			emptyCopy:
				'Tick a task off and it lands here: what it was, who did it, and what it was worth.',
			backToHistory: 'Back to history',
			/** A month somebody paged into that turned out to hold nothing. */
			emptyStretch: 'Nothing was completed in this stretch.',
			showMonth: (month: string) => `Show ${month}`
		},

		/** History \u2192 "How chores are split" [8a] (\u2192 SPEC \u00A75.8). */
		split: {
			title: 'How chores are split',
			subtitle: "Each person's share of the scheduled chore load.",
			/** No recurring chores yet \u2014 nothing to divide up. */
			empty: 'Add a recurring chore to see how the plan splits.'
		},

		/** History \u2192 the points board and its timeframe toggle [8a]. */
		pointsBoard: {
			title: 'Points',
			together: (total: number) => `${total} together`,
			/** Names the timeframe toggle for a screen reader. */
			rangeLabel: 'Timeframe',
			ranges: {
				'30d': '30 days',
				'3m': '3 months',
				year: 'Year',
				all: 'All time'
			},
			/** The marker next to the reader's own row. */
			you: 'you'
		},

		/** History \u2192 the link down to the full completed feed [8a]. */
		allCompleted: 'All completed chores'
	},

	/* ── Cooking [04] [3d] [7a] ────────────────────────────────────────────── */
	cooking: {
		title: 'Cooking',
		/** Under the title [7a]: today's meals, by name when there is just the one. */
		today: (meals: string[]) =>
			meals.length === 0
				? 'Nothing planned today'
				: meals.length === 1
					? `Today: ${meals[0]}`
					: `${meals.length} meals today`,
		/** "35 min", or nothing when a recipe never said how long it takes. */
		cookTime: (minutes: number) => `${minutes} min`,
		/** "Serves 4" — the recipe header and the share text. */
		serves: (servings: number) => `Serves ${servings}`,

		/**
		 * Which week the plan is showing [04], and the day picker's groups [7a].
		 *
		 * `weekSwitch` rather than `weeks`: `week` below is the row copy, and one
		 * character between two neighbouring keys — in a file read side by side
		 * with its German twin — is a permanent misread waiting to happen.
		 */
		weekSwitch: {
			/** Names the two-way switch for a screen reader. */
			label: 'Which week',
			current: 'This week',
			next: 'Next week',
			/** On the switch, carrying how many of the seven days have a dinner. */
			currentCount: (planned: number) => `This week · ${planned}`,
			nextCount: (planned: number) => `Next week · ${planned}`
		},

		/** The meals of a day (→ `$lib/utils/meals`); a day holds one of each. */
		slots: {
			breakfast: 'Breakfast',
			lunch: 'Lunch',
			dinner: 'Dinner',
			snack: 'Snack'
		},

		/**
		 * The week's rows [04] — one per meal, so what a row writes is the meal's
		 * name and (in `cooking.slots`) which meal of the day it is. Who cooks is
		 * the avatar beside it, and `cookedBy` is that avatar said out loud.
		 */
		week: {
			cookedBy: (cook: string) => `${cook} cooks`,
			/** A day nobody has decided on yet — it keeps its row either way. */
			nothingPlanned: 'Nothing planned',
			/**
			 * Every row names its day out loud: the visible "THU" is written once
			 * per day, but a screen reader reads the rows one at a time.
			 */
			dayLabel: (weekday: string, day: string) => `${weekday} ${day}`,
			/** An empty day's row — the one row whose action isn't written on it. */
			planDay: (weekday: string, day: string) => `Plan a meal on ${weekday} ${day}`,
			/** Read out beside today's column in the strip. */
			today: '(today)'
		},

		/**
		 * What you can do with a planned meal [04] — the sheet a week row opens
		 * (→ DECISIONS #132). `mealMenu` beside `menu`, the recipe's ••• below:
		 * two menus over two different things.
		 */
		mealMenu: {
			showRecipe: 'Show recipe',
			startCooking: 'Start cook mode',
			change: 'Change meal',
			/** Opens on the tapped dish's meal — a salad beside the main (→ #358). */
			addAnother: (weekday: string) => `Add another dish on ${weekday}`,
			remove: 'Remove from the plan'
		},

		/** The library block under the week [04]. */
		library: {
			title: 'Recipe library',
			browseAll: (count: number) => `Browse all · ${count}`,
			recentlyAdded: 'Recently added',
			addedOn: (date: string) => `added ${date}`,
			firstTitle: 'Save your first recipe',
			firstSub: 'Then drop it onto any day of the week in a tap.'
		},

		/** "Which day?" [7a] — asked before the plan sheet can open. */
		dayPicker: {
			title: 'Which day?',
			eyebrow: 'Add to plan',
			free: 'Free',
			/** The row read out: "Thursday 17: free". */
			day: (weekday: string, day: string, meal: string) => `${weekday} ${day}: ${meal}`,
			freeQuiet: 'free',
			/** What a day already holds, on one line: "Pancakes · Pizza". */
			mealList: (names: string[]) => names.join(' · ')
		},

		/** Plan a meal [3d]. */
		plan: {
			eyebrow: 'Plan a meal',
			searchRecipes: 'Search your recipes',
			/** The radio group of recipes, named for a screen reader. */
			recipeGroup: 'Recipe',
			/** The quick chips under the search (→ plan 41). */
			quick: 'Show only',
			/** Above the recipes tagged for the chosen meal, and above the rest. */
			forSlot: {
				breakfast: 'For breakfast',
				lunch: 'For lunch',
				dinner: 'For dinner',
				snack: 'For a snack'
			},
			everythingElse: 'Everything else',
			/** The quick chips left no recipe. */
			quickNone: 'No recipe fits these. Tap a chip to take it off.',
			noMatch: 'No recipe by that name. Cook something not saved instead?',
			moreMatches: (count: number) => `${count} more match. Keep typing to narrow it down.`,
			mostRecent: (rest: number) => `Your most recent. Search to reach the other ${rest}.`,
			notSaved: 'Cook something not saved',
			notSavedPlaceholder: 'Pizza night',
			/** The chips above: which meal of that day this one is (→ #126). */
			whichMeal: 'Which meal?',
			/** Under them when that meal already has dishes: the new one joins them. */
			alongside: (dishes: string[]) => `Served with ${dishes.join(', ')}`,
			cooking: 'Who’s cooking?',
			optional: 'optional',
			addIngredients: 'Add ingredients to shopping list',
			/** The toggle raises the picker [3e] rather than pouring it all on. */
			addIngredientsNote: 'You’ll pick which ones',
			addTo: (weekday: string) => `Add to ${weekday}`,
			remove: 'Remove meal'
		},

		/** Browse all recipes, and [7e] when there is nothing in it yet. */
		recipes: {
			title: 'Recipes',
			saved: (count: number) => (count === 1 ? '1 saved' : `${count} saved`),
			back: 'Back to the week',
			emptyTitle: 'Build your cookbook',
			emptyCopy: 'Save the meals you cook often. Then drop them onto any day of the week in a tap.',
			emptyCta: 'Add a recipe'
		},

		/**
		 * What a recipe is tagged with (→ plan 40, `utils/recipe-tags`). Meal
		 * names are `slots` above — the same four words as the plan.
		 */
		tags: {
			label: 'Tags',
			/** The folded block's hint: what's inside. */
			folded: 'Meal, kind, diet',
			meal: 'Meal',
			kind: 'Kind',
			diet: 'Diet',
			free: 'Free from',
			/** A dotted chip's name: it was suggested, nobody chose it yet (→ plan 41). */
			suggestedMark: (name: string) => `${name}, suggested`,
			/** Under the chips: where the dotted ones came from. */
			suggestedFrom: {
				ai: 'The dotted ones are the AI’s suggestion. Tap one to change it.',
				guess: 'Dotted: our guess from the ingredients.'
			},
			kinds: {
				main: 'Main',
				soup: 'Soup',
				salad: 'Salad',
				side: 'Side',
				dessert: 'Dessert',
				baking: 'Baking'
			},
			diets: {
				meat: 'Meat',
				fish: 'Fish',
				vegetarian: 'Vegetarian',
				vegan: 'Vegan'
			},
			freeFrom: {
				gluten: 'Gluten-free',
				lactose: 'Lactose-free'
			}
		},

		/** "Sort your recipes" — tagging the library one card at a time (→ plan 41). */
		sort: {
			title: 'Sort your recipes',
			back: 'Back to recipes',
			progress: (done: number, total: number) => `${done} of ${total} done · stop any time`,
			progressLabel: (done: number, total: number) => `${done} of ${total} recipes sorted`,
			/** The dashed row at the end of the library. */
			row: (count: number) =>
				count === 1 ? '1 recipe has no tags yet' : `${count} recipes have no tags yet`,
			rowSub: 'Sort them in a minute',
			rowCta: 'Sort',
			/** The card's meta: how many ingredients, then the first few by name. */
			ingredients: (count: number, first: string) =>
				`${count === 1 ? '1 ingredient' : `${count} ingredients`}: ${first}`,
			skip: 'Skip',
			next: 'Next',
			ai: 'Let the AI suggest tags',
			aiSub: 'Sends the names and ingredients of the recipes still to sort. You check each one.',
			aiBusy: 'Asking the AI…',
			aiDone: (count: number) =>
				count === 0
					? 'The AI had nothing to suggest.'
					: count === 1
						? 'The AI suggested tags for 1 recipe. Check it as you go.'
						: `The AI suggested tags for ${count} recipes. Check each as you go.`
		},

		/** The library's filters (→ plan 40, SPEC §4.3). */
		filters: {
			search: 'Search recipes or ingredients',
			open: 'Filter',
			/** The Filter chip's name with its count, for a screen reader. */
			openCount: (count: number) => `Filter, ${count} on`,
			favourites: 'Favourites',
			under: (minutes: number) => `Under ${minutes} min`,
			remove: (name: string) => `Remove ${name}`,
			count: (shown: number, total: number) => `${shown} of ${total} recipes`,
			clear: 'Clear',
			sorts: {
				new: 'Newest first',
				az: 'A–Z',
				quick: 'Quickest',
				stale: 'Not cooked lately'
			},
			noneTitle: 'Nothing fits all of these',
			noneCopy: 'Drop one filter to see more:',
			without: (name: string) => `Without “${name}”`,
			recipes: (count: number) => (count === 1 ? '1 recipe' : `${count} recipes`),
			noMatch: (query: string) => `No recipe or ingredient matches “${query}”.`,
			sheet: {
				title: 'Filter recipes',
				onlyFavourites: 'Only favourites',
				hearted: (count: number) =>
					count === 1 ? '1 recipe has a heart' : `${count} recipes have a heart`,
				anyOf: 'any of',
				allOf: 'all of',
				vegetarianIncludesVegan: 'vegetarian includes vegan',
				readyIn: 'Ready in',
				atMost: 'minutes, at most',
				any: 'Any',
				sortBy: 'Sort by',
				show: (count: number) => (count === 1 ? 'Show 1 recipe' : `Show ${count} recipes`),
				nothingFits: 'Nothing fits',
				clearAll: 'Clear all'
			}
		},

		/** The "Add a recipe" chooser [plan 14] the New button opens — one door to
		 *  the four ways in: a link, a photo, pasted text, or by hand. */
		add: {
			title: 'Add a recipe',
			link: 'From a link',
			linkSub: 'Paste a recipe URL',
			photo: 'From a photo',
			photoSub: 'Snap a cookbook or magazine page',
			text: 'Paste text',
			textSub: 'Paste the recipe text',
			manual: 'Enter by hand',
			manualSub: 'Type it in yourself',
			/** The small tag on the two AI-powered options. */
			aiTag: 'AI',
			/** The multi-photo picker on the photo import mode. */
			addPhotos: 'Add photos',
			morePhotos: 'Add more',
			removePhoto: (number: number) => `Remove photo ${number}`
		},

		/** One recipe [7a]. */
		recipe: {
			back: 'Back to recipes',
			options: 'Recipe options',
			addToPlan: 'Add to plan',
			/** Beside "Ingredients" [7a]: it opens the picker [3e] rather than adding outright. */
			addToList: 'Add to list',
			ingredients: 'Ingredients',
			/** The stepper over the ingredient list (→ SPEC §4.5). */
			cookingFor: 'Cooking for',
			writtenFor: (count: number) => `written for ${count}`,
			steps: 'Steps',
			/** Half the action row [7a], so short (→ DECISIONS #345). */
			cook: 'Cook',
			/** Split so the middle run can be the link to the edit screen. */
			noStepsLead: 'No steps written down yet. ',
			noStepsLink: 'Add them',
			noStepsRest: ' and cook mode can walk you through it.',
			/** The heart in the photo's bar [7a] (→ plan 40). */
			favourite: 'Favourite',
			/** The tag pills under the meta line — each one opens the library filtered by it. */
			tags: 'Tags',
			showTagged: (name: string) => `Show recipes tagged ${name}`,
			/** An ingredient line and its note in the shared text (→ plan 43). */
			withNote: (line: string, note: string) => `${line}, ${note}`,
			/** The quiet link on the meta line to where the recipe came from: the host only. */
			source: (host: string) => `Original on ${host}`,
			sourceLabel: (host: string) => `Original on ${host}, opens in a new tab`,
			/** The last line of the shared text. */
			sharedSource: (url: string) => `Original: ${url}`
		},

		/** The ••• menu [7c]. */
		menu: {
			edit: 'Edit recipe',
			duplicate: 'Duplicate',
			/** Behind a duplicated recipe's name: "Gulasch (copy)". */
			copySuffix: '(copy)',
			share: 'Share',
			copy: 'Copy recipe',
			copied: 'Copied to clipboard',
			delete: 'Delete recipe',
			deleteConfirm: (name: string) => `Delete ${name}?`,
			deleteCopy:
				'Its ingredients and steps go with it. Days you already planned it on keep the name.',
			keep: 'Keep it',
			/** Plan 48: the saved recipe through the import's check, into the review. */
			tidy: 'Tidy with AI',
			tidyHint: 'Clean names, notes and links. You check it before anything changes.'
		},

		/** Tidying a saved recipe with AI (→ plan 48, SPEC §4.5). */
		tidy: {
			note: 'Tidied with AI. Nothing changes until you save.',
			empty: 'This recipe has no ingredients or steps to tidy.',
			failed: 'The tidy did not work. The recipe is as it was.',
			noStorage: 'This browser keeps nothing for the review. Try it outside a private window.'
		},

		/** New / edit recipe [3c], rebuilt around parts and links (→ plan 46). */
		form: {
			new: 'New recipe',
			edit: 'Edit recipe',
			editTitle: (name: string) => `Edit ${name}`,
			photo: 'Recipe photo',
			changePhoto: 'Change photo',
			addPhoto: 'Add a photo',
			removePhoto: 'Remove photo',
			name: 'Recipe name',
			namePlaceholder: 'Creamy mushroom pasta',
			time: 'Time (min)',
			servingsLabel: 'Servings',
			/** Optional: where the recipe came from online; empty takes it away. */
			sourceUrl: 'Link to the original recipe',
			sourceUrlPlaceholder: 'https://',
			ingredients: 'Ingredients',
			/** A row of the list [E1]: tapping it opens the ingredient sheet. */
			/** The drag grip beside a row: it moves the row, also into another part. */
			reorder: (name: string) => `Move ${name}`,
			/** The add field at the foot of each part [E1]: a whole line, read as you'd write it. */
			addLine: 'Add an ingredient',
			addLineExample: 'Add, e.g. “2 tbsp olive oil”',
			addLineTo: (part: string) => `Add an ingredient to ${part}`,
			addInSheet: 'Add an ingredient in detail',
			addInSheetTo: (part: string) => `Add an ingredient to ${part} in detail`,
			steps: 'Steps',
			stepPlaceholder: 'Boil the pasta until al dente, about 9 min.',
			stepLabel: (index: number) => `Step ${index}`,
			addStep: 'Add step',

			/**
			 * Parts of the dish (→ plan 43). A recipe without one never says the
			 * word: only "Add part" at the end of each list.
			 */
			part: {
				add: 'Add part',
				name: 'Name of the part',
				namePlaceholder: 'Sauce',
				confirm: 'Add',
				rename: (name: string) => `Rename ${name}`,
				/** Removes the heading; the part's rows join the part above it. */
				dissolve: 'Dissolve part',
				dissolveHint: 'The heading goes, its ingredients and steps stay.'
			},

			/** One ingredient [E2]: name, a number and a unit kept apart, note, part. */
			ingredientSheet: {
				eyebrow: 'Ingredient',
				newEyebrow: 'New ingredient',
				add: 'Add',
				name: 'Name',
				nameHint: 'what goes on the list',
				namePlaceholder: 'pasta',
				amount: 'Amount',
				number: 'Number',
				numberPlaceholder: '500',
				/** Numbers only: the field refuses a letter, and says so. */
				numberOnly: 'Numbers only, like 500, 1,5 or ½.',
				unitButton: (unit: string) => `Unit: ${unit}`,
				note: 'Note',
				noteHint: 'shown in the recipe',
				notePlaceholder: 'finely chopped',
				part: 'Part',
				noPart: 'none',
				done: 'Done',
				remove: 'Remove ingredient'
			},

			/** The unit panel [E2b]: every unit visible, nothing to type but your own. */
			units: {
				eyebrow: (name: string, number: string) => (number ? `${name} · ${number}` : name),
				title: 'Unit',
				units: 'Units',
				counted: 'Counted in',
				none: 'No unit',
				/** The everyday counting words the panel shows, in this language. */
				everyday: [
					'clove',
					'bunch',
					'can',
					'pinch',
					'slice',
					'jar',
					'bottle',
					'stick',
					'sprig',
					'leaf',
					'cube',
					'handful'
				],
				addOwn: 'Add your own',
				ownLabel: 'Your own unit',
				ownPlaceholder: 'scoop',
				ownAdd: 'Add',
				ownMark: (word: string) => `${word}, your own`
			},

			/** A step's two rows [E3a]: each says what it holds. */
			stepRow: {
				ingredients: 'Ingredients',
				ingredientsNone: 'Link the words that name them',
				timer: 'Timer',
				timerAdd: 'Add a timer',
				/** After "Ingredients" and "Timer", for who can't see the step around them. */
				forStep: (index: number) => `for step ${index}`
			},

			/** The ⋯ menu on a step. */
			stepMenu: {
				label: (index: number) => `More for step ${index}`,
				up: 'Move up',
				down: 'Move down',
				toPart: 'Move to part…',
				remove: 'Delete step'
			},

			/** Move to part [E3b]: every part, the current one marked. */
			movePart: {
				title: 'Move to part',
				eyebrow: (index: number) => `Step ${index}`,
				steps: (from: number, to: number) =>
					from === to ? `step ${from}` : `steps ${from} to ${to}`,
				none: 'No part',
				/** Rows without a part stand above every heading. */
				noneWhere: 'at the top, above the parts',
				add: 'New part'
			},

			/** The link sheet [E3]: tap a word to link it, an amount goes with its word. */
			links: {
				eyebrow: (index: number) => `Step ${index} · ingredients`,
				title: 'Tap a word to link it',
				showFor: 'Show for',
				people: 'people',
				linkTo: (word: string) => `Link “${word}” to`,
				/** The words of a link as they stand in the step, quoted the way the language quotes. */
				linkedWords: (words: string) => `“${words}”`,
				linked: 'Linked in this step',
				nothing: 'Nothing linked yet. Tap a word in the text.',
				/** After a coloured word in the text, for who can't see the colour: "mushrooms, linked to Champignons". */
				linkedTo: (ingredient: string) => `linked to ${ingredient}`,
				/** A stored link whose words were edited out of the step. */
				gone: 'no longer in the text',
				remove: (words: string) => `Remove the link of ${words}`,
				/** "200 g of 400 g · follows the number of people" */
				follows: (amount: string) => `${amount} · follows the number of people`,
				of: (amount: string, total: string) => `${amount} of ${total}`,
				stays: (amount: string) => `${amount} stays as written`,
				/** The picker's question when an amount in the text is tapped: "“150 g” belongs to". */
				amountTo: (amount: string) => `“${amount}” belongs to`,
				/** An amount the step says twice, neither of them beside the ingredient's words. */
				twice: (amount: string) =>
					`“${amount}” stands more than once in this step. Link the ingredient’s word next to the one you mean.`,
				help: 'Underlined is what cook mode underlines, and its amounts follow the number of people. Tap an amount to say which ingredient it belongs to.',
				unnamed: 'Used without being named',
				addIngredient: 'Add ingredient',
				pickIngredient: 'Which ingredient?',
				done: 'Done',
				back: 'Back'
			},

			/** "Nudeln · 10:00": the timer's name, then the clock. */
			timerChip: (name: string, duration: string) => `${name} · ${duration}`,
			timerSheet: {
				title: 'Step timer',
				eyebrow: (index: number) => `Step ${index}`,
				subtitle: 'Cook mode offers it on this step, under this name.',
				save: 'Save timer',
				remove: 'Remove timer'
			},
			saveRecipe: 'Save recipe'
		},

		/**
		 * The ingredient picker [3e] — which of a recipe's ingredients actually
		 * need buying (→ SPEC §4.8).
		 */
		pick: {
			eyebrow: 'Add to shopping list',
			subtitle: 'Tick what you need to buy.',
			/** The count above the list, and the control that sets it in one go. */
			chosen: (count: number, total: number) => `${count} of ${total} chosen`,
			all: 'Select all',
			none: 'Clear all',
			/** Under a row that a row on the list already covers. */
			have: (amount: string) =>
				amount ? `Already on the list · ${amount}` : 'Already on the list',
			/** Under a row whose amount will be added to one already there. */
			merge: (amount: string) => `On the list already, becomes ${amount}`,
			/** Why a row opens unticked (→ `services/pantry`). */
			staple: 'You usually have this',
			/**
			 * The parts of the dish one row is gathered from (→ plan 43): "Butter"
			 * in the Bolognese and in the Béchamel is one row on the list.
			 */
			parts: (parts: string[]) => parts.join(' · '),
			submit: (count: number) => (count === 1 ? 'Add 1 to the list' : `Add ${count} to the list`),
			nothing: 'Nothing selected'
		},

		/** What "add the ingredients to the shopping list" did [04] [7a]. */
		shoppingResult: {
			added: (count: number) =>
				count === 1
					? '1 ingredient on the shopping list'
					: `${count} ingredients on the shopping list`,
			/** Nothing new, but amounts grew — the merge is the whole result. */
			toppedUp: (count: number) =>
				count === 1 ? '1 amount topped up on the list' : `${count} amounts topped up on the list`,
			nothing: 'Everything is already on the list',
			merged: (count: number) =>
				count === 1 ? '1 amount topped up' : `${count} amounts topped up`,
			skipped: (count: number) =>
				count === 1 ? '1 was already on it' : `${count} were already on it`,
			openList: 'Open list'
		},

		/** Cook mode [7b] [7h] (→ SPEC §4.6). */
		cook: {
			title: (recipe: string) => `Cook · ${recipe}`,
			setTimer: 'Set a timer',
			close: 'Close cook mode',
			step: (index: number, total: number) => `Step ${index} of ${total}`,
			/** The step's part beside its number: "Step 5 of 10 · Béchamel" (→ plan 43). */
			stepPart: (part: string) => ` · ${part}`,
			startTimer: 'Set timer',
			startParsedTimer: (duration: string) => `Start ${duration} timer`,
			/** A step's own timer, by its name (→ plan 21): "Start Nudeln · 10:00". */
			startNamedTimer: (name: string, duration: string) => `Start ${name} · ${duration}`,
			ingredients: 'Ingredients',
			/** A step's two tabs, "Step | Ingredients 5" (→ DECISIONS #346). */
			tabStep: 'Step',
			tabsLabel: 'Step or ingredients',
			/** The Ingredients tab: the step's own on top, then the rest. */
			forThisStep: 'For this step',
			otherIngredients: 'Other ingredients',
			/** The header on a step when the count is known: "Lasagne · for 8" [C2]. */
			titleFor: (recipe: string, servings: number) => `${recipe} · for ${servings}`,
			/** "Get ready", the screen before step 1 [C1] (→ plan 47). */
			readyEyebrow: 'Before you start',
			readyTitle: 'Get ready',
			startCooking: 'Start cooking',
			/** Get ready opened from a step's Ingredients tab goes back to that step. */
			backToStep: (step: number) => `Back to step ${step}`,
			/** On the Ingredients tab: the list to tick off, again. */
			peekToReady: 'Back to Get ready',
			previous: 'Previous step',
			next: 'Next step',
			finish: 'Finish',
			eyebrow: 'Cook mode',
			noSteps:
				'This recipe has no steps written down yet. Add them and cook mode can walk you through it.',
			addSteps: 'Add the steps',

			/**
			 * On a highlighted row whose step wants only part of it: the amber
			 * amount is this step's, and this says what the row holds in total.
			 */
			peekShare: (amount: string) => `of ${amount}`,
			/**
			 * Read out with an underlined ingredient, so a screen reader gets the
			 * amount the bubble shows on tap: "the mushrooms, 500 g, in butter".
			 */
			stepAmount: (amount: string) => `, ${amount}, `,
			/** A step amount rewritten for tonight's count, said with what the recipe wrote (→ plan 23). */
			scaledFrom: (written: string) => ` (recipe says ${written})`,

			/** The manual timer sheet (→ DECISIONS #14). */
			timerTitle: 'Set a timer',
			timerSubtitle:
				'It rings while the app is open. With the phone locked, you get a notification.',
			minutes: 'Minutes',
			startMinutes: (minutes: number) => `Start ${minutes}-minute timer`,

			/** The sheet over a timer just started (→ DECISIONS #360). */
			warning: {
				title: 'Your timer is running',
				subtitle: 'Best keep the app open. That is when it rings most reliably.',
				rings: 'Normally rings',
				silent: 'May stay silent',
				/** One line each: `open` under the first heading, the rest under the second. */
				cases: {
					open: 'The app is open',
					locked: 'The phone is locked',
					otherApp: 'You are in another app',
					media: 'Music or a video is playing',
					closed: 'The app is closed'
				},
				/** Under "May stay silent", on a device that gets notifications. */
				notified: 'Then you may only get the notification.',
				tip: 'If it really matters, set a second timer.',
				never: 'Don’t show this again',
				understood: 'Got it'
			},

			/** The running ring [7h] and the chip it shrinks to. */
			timerLabel: (label: string, state: string) => `${label}: ${state}`,
			/** A rung timer read aloud: how long ago it reached zero. */
			timerOver: (over: string) => `done ${over} ago`,
			timerLeft: (remaining: string, total: string) => `${remaining} left of ${total}`,
			timerMeta: (label: string, total: string, paused: boolean) =>
				paused ? `${label} · ${total} · paused` : `${label} · ${total}`,
			/** On a timer that is *ringing* — it silences an alarm, not a banner. */
			dismiss: 'Stop',
			/** Under the timer's name on the phone's media player (→ DECISIONS #252). */
			trackRingsAt: (time: string) => `rings at ${time}`,
			resume: 'Resume',
			pause: 'Pause',
			addMinute: '+1:00',
			cancel: 'Cancel',
			paused: '(paused)',
			barDone: (label: string) => `${label} is done`,
			barRunning: (label: string, remaining: string) => `${label}, ${remaining} left`,
			barBackTo: (step: number) => `, back to step ${step}`,
			/** The default label a timer with no step at all gets. */
			defaultTimer: 'Timer',
			/**
			 * What a timer is called unless the cook names it (→ DECISIONS #134).
			 * Reads as "Step 2 · 8:00" on the ring and "⏲️ Step 2 is done" on a lock
			 * screen, so it is the bare step — not "Step 2 timer".
			 */
			timerForStep: (step: number) => `Step ${step}`,
			/** The sheet's optional name field; its placeholder is `timerForStep`. */
			timerName: 'What for?',
			/** The × on a bar: a timer you aren't standing on, stopped where it is. */
			timerCancelOne: (label: string) => `Cancel ${label}`,
			/** At the cap the Start chip stands down and says why (→ DECISIONS #102). */
			timerCapped: (max: number) =>
				`${max} timers at once is the limit. Stop one before you start another.`,
			/** No service worker, so the alarm can only fire while this tab lives. */
			offline: 'Offline: this one will only ring while the app is open.',
			timerFailed: "That timer wouldn't start."
		},

		/**
		 * The running-timer dock [7h] — the one row a timer shrinks to once you
		 * leave cook mode. Under `cooking` because that is what it is about, even
		 * though it shows up on every other tab (→ DECISIONS #104).
		 */
		dock: {
			running: (label: string, remaining: string) => `${label}, ${remaining} left`,
			done: (label: string) => `${label} is done`,
			/** Always said, so it is clear the row goes somewhere. */
			backTo: ', back to cooking',
			/** "+2" beside the soonest, when more than one is running. */
			more: (count: number) => `+${count}`,
			/** The same count, spelled out for the row's label. */
			andMore: (count: number) => (count === 1 ? ' and 1 more timer' : ` and ${count} more timers`),
			dismiss: (label: string) => `Stop ${label}`
		},

		/** Import a recipe from a link [3c as the preview] (→ SPEC §4.7, plan 12). */
		import: {
			title: 'Import a recipe',
			subtitle: 'From a link',
			back: 'Back to recipes',
			/** The one line under the header that says what to paste. */
			intro:
				'Paste a link to a recipe and we’ll fill in the name, photo, ingredients and steps for you to check.',
			urlLabel: 'Recipe link',
			urlPlaceholder: 'https://…',
			fetch: 'Fetch recipe',
			fetching: 'Fetching…',
			/** The way out by hand, offered under the field and after any failure.
			 *  Split so the middle run can be the link to the blank editor. */
			manualLead: 'No link? ',
			manualLink: 'Enter it by hand',
			manualRest: ' instead.',

			/** The typed fetch failures — one message each (→ server/recipe-import.ts). */
			error: {
				invalidUrl: 'That doesn’t look like a web address. Paste the recipe’s link.',
				blocked: 'That link can’t be opened from here. Try the recipe’s public web address.',
				unreachable: 'Couldn’t reach that page. Check the link and your connection.',
				refused:
					'That site doesn’t let apps read its recipes. Open it in your browser and copy the recipe from there.',
				notHtml: 'That link isn’t a web page. Paste the recipe’s page, not a file or an image.',
				tooLarge: 'That page is too big to read. Try a direct link to the recipe.',
				noRecipe: 'No recipe data on that page.',
				tooMany: 'That’s a lot of imports at once. Try again in an hour.'
			},

			/** AI import [plans 13, 22]: read a page with no recipe data, pasted text
			 *  or photos, and improve a page's own recipe card. Only offered when the
			 *  household has an AI provider set up (→ SPEC §4.7). */
			ai: {
				note: 'Made with AI. Check it over before saving.',
				/** The line typed for this import, quoted back on the draft it shaped. */
				adapted: (instructions: string) => `Adapted: “${instructions}”.`,
				/** A recipe card the model couldn't read still opens, read by rules (→ plan 44). */
				withoutAi: (reason: string) => `Imported without AI: ${reason}`,
				instructionsToggle: 'Add instructions for the AI',
				instructionsLabel: 'Instructions for the AI',
				instructionsPlaceholder: 'e.g. with tofu instead of meat, for 2 people',
				/** The household's standing line from Settings, shown so it's no surprise. */
				instructionsHousehold: (instructions: string) => `Always applied: “${instructions}”`,
				extracting: 'Extracting…',
				/** Playful lines that cycle on the cooking loader while the model works. The first is said aloud. */
				loading: [
					'Reading the recipe…',
					'Measuring the ingredients…',
					'Letting it simmer…',
					'Plating it up…'
				],
				pasteLabel: 'Recipe text',
				pastePlaceholder: 'Paste the whole recipe, ingredients and steps.',
				pasteSubmit: 'Extract recipe',
				photoHint: 'Up to 3 photos of a cookbook or magazine page.',
				photoSubmit: 'Extract from photos',
				hintLead: 'No recipe data on that page. ',
				hintLink: 'Set up AI features',
				hintRest: ' in Settings to extract it anyway.',
				/** Photo/text mode with no connection — an edge (the chooser routes such
				 *  taps to Settings), but a direct visit or a just-removed key lands here. */
				setupCopy:
					'AI features aren’t set up yet. Add a key from Gemini, ChatGPT, Claude or OpenRouter to read recipes from photos and pasted text.',
				setupCta: 'Set up AI features',
				/** The backup answered because the main provider couldn't (→ plan 20). */
				usedBackup: (backup: string, main: string) =>
					`${main} couldn’t answer, so your backup (${backup}) did.`,
				/** Provider failures are `ai.error.*`; these two are the import's own. */
				error: {
					noRecipe: 'Couldn’t find a recipe in that. Try clearer photos or more complete text.',
					noPhotos: 'Add at least one photo of the recipe.'
				}
			},

			/**
			 * The import's review [R1]–[R3] (→ plan 45, SPEC §4.7): the recipe as
			 * it will look, what the gate could not vouch for marked on the thing
			 * itself, each with its one-tap answers. `name` is an ingredient's
			 * name, `amount` an amount as printed ("500 g").
			 */
			review: {
				title: 'Check recipe',
				discard: 'Discard',
				/** The banner: how many questions are open. */
				count: (count: number) => (count === 1 ? '1 thing to check' : `${count} things to check`),
				/** Some were open and every one is answered now. */
				allChecked: 'Nothing left to check',
				ready: 'Ready to save.',
				/**
				 * Nothing asked: it claims nothing, because no question can also mean
				 * nothing was compared (no AI, photos). A tidy works on a saved recipe.
				 */
				auto: (from: ImportSource): string =>
					from === 'recipe' ? 'Tidied up automatically' : 'Imported automatically',
				autoLine: (from: ImportSource): string =>
					from === 'recipe'
						? 'Have a quick look that everything is right.'
						: 'Have a quick look that everything was read right.',
				/** Tapping the banner goes to the first open question. */
				showFirst: 'Go to the first thing to check',
				recipe: 'Recipe',
				ingredients: 'Ingredients',
				steps: 'Steps',
				also: 'Also',
				editEverything: 'Edit everything',
				/** A row's or step's button name: tapping it edits that one thing. */
				editStep: (number: number) => `Edit step ${number}`,
				editBasics: 'Edit name, time and servings',
				/** Under the name, where the AI cleaned the page's title: the title, one tap away. */
				pageName: (from: ImportSource, name: string) =>
					({
						page: `On the page: “${name}”`,
						text: `In your text: “${name}”`,
						photo: `In the photos: “${name}”`,
						recipe: `Saved as “${name}”`
					})[from],
				usePageName: 'Use that',
				/** An answered question, in its place. */
				checked: 'Checked',

				choice: (from: ImportSource, name: string, alternative: string) =>
					`${OFFERS[from]} ${name} or ${alternative}. Which do you use?`,
				amountDiffers: (from: ImportSource, page: string, answer: string) =>
					`${SAYS[from]} “${page}”. The AI read ${answer}.`,
				keepAmount: (amount: string) => `Keep ${amount}`,
				useAmount: (amount: string) => `Use ${amount}`,
				noAmount: 'no amount',
				nameDiffers: (from: ImportSource, page: string) => `${SAYS[from]} “${page}”.`,
				lineAdded: (from: ImportSource, page: string) =>
					`Also ${IN[from]}: “${page}”. The AI had left it out.`,
				reworded: (from: ImportSource, page: string) => `${SAYS[from]}: “${page}”`,
				rewordedUnknown: (from: ImportSource) => `This step is not word for word ${IN[from]}.`,
				usePageText: (from: ImportSource) =>
					({
						page: 'Use the page’s text',
						text: 'Use your text',
						photo: 'Use the text from the photos',
						recipe: 'Use the saved text'
					})[from],
				newUnit: (word: string) => `New unit: ${word}. Add it?`,
				addUnit: 'Add it',
				keepInNote: 'Keep it in the note',
				servingsQuestion: 'For how many people?',
				servingsPage: (from: ImportSource, page: string) =>
					`${SAYS[from]} “${page}”. Every amount scales from this number.`,
				servingsWhy: 'Every amount scales from this number.',
				servingsKeep: (count: number) => `Keep ${count}`,
				noSteps: (from: ImportSource) =>
					({
						page: 'This page has no method.',
						text: 'Your text has no method.',
						photo: 'The photos show no method.',
						recipe: 'This recipe has no steps.'
					})[from],
				addSteps: 'Add steps',
				saveWithout: 'Save without',
				sharesExceed: (name: string) => `The steps use more ${name} than the recipe lists.`,
				keep: 'Keep',
				edit: 'Edit',
				remove: 'Remove',

				/** The folded lists at the bottom. */
				leftOut: 'Left out of the steps',
				leftOutCount: (count: number) => (count === 1 ? '1 sentence' : `${count} sentences`),
				putBack: 'Put back',
				/** A tidy's left-out sentence (→ plan 48): the household's own, asked about. */
				leftOutLine: 'The AI left this out. It is removed when you save.',
				leaveOut: 'Leave it out',
				leftOutRemoved: 'Removed when you save.',
				notes: 'Notes from the import',
				noteCount: (count: number) => (count === 1 ? '1 note' : `${count} notes`),
				converted: (name: string) => `${name}: converted to metric.`,
				unused: (name: string) => `${name}: no step uses it.`,

				/** The step sheet: one step's text, its links one tap further. */
				stepSheet: (number: number) => `Step ${number}`,
				stepText: 'Text',
				removeStep: 'Remove step',
				done: 'Done',
				/** Going through the steps one by one: each step's sheet says Next. */
				walk: 'Go through',
				walkLabel: 'Go through the steps one by one',
				next: 'Next',
				/** The basics sheet: name, time and servings. */
				basics: 'Recipe',
				name: 'Name',
				time: 'Time in minutes',
				servings: 'Servings',

				/** `?draft=` names an import this tab no longer holds. */
				gone: 'This import is no longer here.',
				goneHint: 'It was saved, discarded or opened in another tab. Import it again.',
				again: 'Import again',
				/** The same, for a saved recipe's tidy (→ plan 48). */
				tidyGone: 'This tidy is no longer here.',
				tidyGoneHint: 'It was saved, discarded or opened in another tab. The recipe is as it was.',
				backToRecipe: 'Back to the recipe'
			}
		}
	},

	/* ── Expenses [9a]–[9g] (→ SPEC §11) ───────────────────────────────────── */
	/*
	 * A person is passed as their name, or as `null` when it is the reader —
	 * "Elisabeth → you", "You owe Marco" — because who "you" is changes the
	 * sentence, not just a word in it, and German changes it differently.
	 */
	expenses: {
		title: 'Expenses',
		/** Under the title [9a]: what the household spent this month, settle-ups not counted. */
		thisMonth: (minor: number, currency: string) =>
			minor > 0
				? `${formatMoney(minor, currency, INTL_LOCALE[L])} this month`
				: 'Nothing yet this month',
		/** The header's ••• [9a-owe]. */
		menu: {
			label: 'More',
			allActivity: 'All activity',
			settings: 'Expense settings',
			/** The series [9h], with how many are running in brackets after it. */
			recurring: (count: number) => (count > 0 ? `Recurring (${count})` : 'Recurring')
		},
		/** Amounts are the household currency, written the reader's way: "€24.50". */
		money: (minor: number, currency: string) => formatMoney(minor, currency, INTL_LOCALE[L]),
		/** The currency's mark beside the amount field [9b]. */
		symbol: (currency: string) => currencySymbol(currency, INTL_LOCALE[L]),
		/** …and which side of it: after for "12,50 €", before for "€ 12,50". */
		symbolAfter: (currency: string) => currencyAfter(currency, INTL_LOCALE[L]),
		/** Whether amounts are typed back as "24,50" rather than "24.50". */
		decimalComma: false,

		/** The balance card [9a]. */
		balance: {
			/**
			 * The card's sentence [10a]: "Elisabeth owes you €24.50", "Elisabeth and
			 * Marco owe you €41.30" — and from four people on it counts, "Four
			 * people owe you €81.30". The amount is the emphasised run.
			 */
			owedBy: (names: string[], amount: string): RichText => [
				{ text: `${people(names, true)} ${names.length === 1 ? 'owes' : 'owe'} you ` },
				{ text: amount, strong: true }
			],
			/** "You owe Marco €12.00" · "You owe Elisabeth and Marco €32.40" · "You owe four people …". */
			youOwe: (names: string[], amount: string): RichText => [
				{ text: `You owe ${people(names, false)} ` },
				{ text: amount, strong: true }
			],
			/**
			 * A payment between two others, under the sentence: "Elisabeth also owes
			 * Marco €8.40" — no "also" when the reader is square themselves.
			 */
			between: (from: string, to: string, amount: string, also: boolean): RichText => [
				{ text: `${from} ${also ? 'also ' : ''}owes ${to} ` },
				{ text: amount, strong: true }
			],
			settled: 'All settled up',
			settledDetail: 'Nobody owes anybody anything.',
			/** One person owes you: they paid you outside the app [10a]. */
			markPaid: 'Mark as paid',
			remind: 'Remind',
			remindEveryone: 'Remind everyone',
			reminded: 'Reminded',
			/**
			 * Nobody it was meant for will hear the nudge (→ SPEC §11.11): expense
			 * notifications switched off, or never set up on a device.
			 */
			remindOff: (name: string | null) =>
				name
					? `${name} hasn’t turned on expense notifications.`
					: 'Nobody in your household has expense notifications turned on.',
			remindLabel: (name: string) => `Remind ${name}`,
			/**
			 * You owe one person; and every row of several, owed or owing
			 * [10a · 2] [10a · 3] — one verb for "this payment happened".
			 */
			settleUp: 'Settle up',
			/** Four or more rows: the two largest show until this [10a · 4]. */
			showMore: (count: number) => `Show ${count} more`,
			showLess: 'Show less',
			/** The button, read out with the line it settles. */
			settleLabel: (action: string, line: string) => `${action}: ${line}`,
			/** The line, read out whole. */
			lineLabel: (from: string | null, to: string | null, amount: string) =>
				from === null
					? `You pay ${to} ${amount}`
					: to === null
						? `${from} pays you ${amount}`
						: `${from} pays ${to} ${amount}`
		},

		recent: 'Recent',
		allActivity: 'All activity',
		add: 'Add expense',

		/** A row in Recent and All activity [9a] [9f]. */
		row: {
			paid: (who: string | null, amount: string) => `${who ?? 'You'} paid ${amount}`,
			/** History by month [9f], where no heading names the day: "Lukas paid €42.10 · Oct 28". */
			paidOn: (who: string | null, amount: string, day: string) =>
				`${who ?? 'You'} paid ${amount} · ${day}`,
			lent: 'you lent',
			borrowed: 'you borrowed',
			notInvolved: 'not involved',
			/** Paid by you, for you alone. */
			justYou: 'just you',
			/** A payment's title: "Elisabeth paid Lukas €18.00". */
			payment: (from: string | null, to: string | null, amount: string) =>
				`${from ?? 'You'} paid ${to ?? 'you'} ${amount}`,
			paymentMeta: (when: string) => `Payment · ${when}`,
			paymentPlain: 'Payment',
			repeats: 'Repeats'
		},

		/** [9g] */
		empty: {
			title: 'Nothing to split yet',
			copy: 'Log the weekly shop, the rent, the pizza. Haushaltsheld keeps the tally.',
			add: 'Add an expense'
		},

		/** Add / edit [9b]. */
		form: {
			new: 'Add expense',
			edit: 'Edit expense',
			amount: 'Amount',
			whatFor: 'What for?',
			/**
			 * Who paid, the amount and the description as one sentence [10b]: "You ⌄
			 * paid €42.10 for what?". Words between the fields; the language decides
			 * where they sit (German puts the verb last). `you` is whether the payer
			 * picked is the reader, for the verb's agreement.
			 */
			sentence: (you: boolean): SentencePart[] => [
				{ field: 'payer' },
				'paid',
				{ field: 'amount' },
				'for',
				{ field: 'what' }
			],
			/** The reader among the payer picker's names. */
			payerYou: 'You',
			/** The description's placeholder inside the sentence. */
			whatPlaceholder: 'what?',
			suggestions: 'Past expenses',
			category: 'Category',
			paidBy: 'Paid by',
			split: 'Split',
			date: 'Date',
			today: 'Today',
			save: 'Save',
			delete: 'Delete expense',
			/** The Repeats row [9b] (→ SPEC §11.9), and its choices. */
			repeats: 'Repeats',
			never: 'Never',
			/**
			 * A series' cadence: "Weekly", "Quarterly", "Every 2 months". The
			 * every-one cadences and the quarter get their own word; the rest count.
			 */
			repeat: (unit: RepeatUnit, interval: number) => {
				if (interval === 1)
					return unit === 'week' ? 'Weekly' : unit === 'month' ? 'Monthly' : 'Yearly';
				if (unit === 'month' && interval === 3) return 'Quarterly';
				return `Every ${interval} ${unit}s`;
			},
			/** The choice that reveals the count + unit pair, as a chore's repeat does. */
			repeatCustom: 'Custom…',
			every: 'Every',
			unit: 'Unit',
			/** The custom row's unit dropdown, agreeing with the count before it. */
			units: (unit: RepeatUnit, count: number) => (count === 1 ? unit : `${unit}s`),
			/** The sheet when it edits a series [9h-stop]: the date row names the next one. */
			editSeries: 'Edit series',
			nextOne: 'Next one'
		},

		/** The split row's summary in [9b]: "Equally · everyone · €21.05 each". */
		summary: {
			everyone: 'everyone',
			people: (count: number) => (count === 1 ? '1 person' : `${count} people`),
			equal: (who: string, each: string) => `Equally · ${who} · ${each}\u00a0each`,
			amounts: (who: string) => `Amounts · ${who}`,
			/** "Lukas 30 · Elisabeth 70". */
			parts: (parts: { name: string; value: string }[]) =>
				parts.map(({ name, value }) => `${name} ${value}`).join(' · '),
			percent: (parts: string) => `By % · ${parts}`,
			shares: (parts: string) => `By shares · ${parts}`,
			invalid: 'Doesn’t add up yet'
		},

		/** [9c] */
		split: {
			title: 'Split',
			defaultTitle: 'Default split',
			subtitle: (amount: string, what: string) => (what ? `${amount} · ${what}` : amount),
			mode: 'How to split',
			modes: {
				equal: 'Equally',
				amounts: 'Amounts',
				percent: '%',
				shares: 'Shares'
			},
			paid: 'paid',
			notIn: 'not in',
			include: (name: string) => `${name} is in this`,
			input: (name: string) => `${name}’s part`,
			left: (amount: string) => `${amount} left to assign`,
			over: (amount: string) => `${amount} too much`,
			ofTotal: (sum: string, total: string) => `${sum} of ${total}`,
			addsUp: 'Adds up',
			percentOk: 'Adds up to 100%',
			percentLeft: (percent: string) => `${percent}% left`,
			percentOver: (percent: string) => `${percent}% too much`,
			sharesTotal: (count: number) => (count === 1 ? '1 share in all' : `${count} shares in all`),
			nobody: 'Pick at least one person.',
			done: 'Done',
			makeDefault: 'Make this the household default',
			defaultSaved: (parts: string) => `New expenses will start split ${parts}.`,
			defaultEqual: 'New expenses will start split equally between everyone.',
			/** A member who joined after a % or shares default was set (→ SPEC §11.5). */
			notInDefault: (name: string) => `${name} isn’t part of the default split.`
		},

		/** [9d] */
		settle: {
			title: 'Settle up',
			edit: 'Edit payment',
			from: 'From',
			to: 'To',
			/** The reader in the From / To pickers: their own name, marked — one form that fits both slots. */
			me: (name: string) => `${name} (you)`,
			owes: (from: string | null, to: string | null, amount: string) =>
				`${from ?? 'You'} ${from === null ? 'owe' : 'owes'} ${to ?? 'you'} ${amount} · lower it for a partial payment`,
			record: 'Record payment',
			delete: 'Delete payment'
		},

		/** [9e] */
		detail: {
			back: 'Back to expenses',
			edit: 'Edit',
			payment: 'Payment',
			meta: (category: string, date: string) => `${category} · ${date}`,
			/** "Monday, Oct 26" — the weekday and the date, joined the language's way. */
			dateLine: (weekday: string, date: string) => `${weekday}, ${date}`,
			/** "Added by Lukas · Oct 26, 19:00" — a day and a clock time. */
			stamp: (day: string, time: string) => `${day}, ${time}`,
			paidBy: 'Paid by',
			shares: (how: string) => `Shares · ${how}`,
			how: {
				equal: 'split equally',
				amounts: 'split by amounts',
				percent: 'split by %',
				shares: 'split by shares'
			},
			you: 'you',
			formerMember: 'Former member',
			/** Under a share that isn't the payer's own. */
			owesFor: (who: string | null, payer: string | null, amount: string) =>
				who === null
					? `you owe ${payer} ${amount} for this`
					: `owes ${payer ?? 'you'} ${amount} for this`,
			added: (who: string, when: string) => `Added by ${who} · ${when}`,
			edited: (who: string, when: string) => `Edited by ${who} · ${when}`,
			someone: 'someone',
			/** The pill under the date of an expense whose series is running [9e]: "Repeats quarterly". */
			repeats: (cadence: string) => `Repeats ${cadence.charAt(0).toLowerCase()}${cadence.slice(1)}`,
			editSeries: 'Edit series'
		},

		/** Recurring [9h] [9h-stop] (→ SPEC §11.9). */
		recurring: {
			title: 'Recurring',
			back: 'Back to expenses',
			intro:
				'Each one is added as a normal expense on its day, at 06:00. Changes here apply to future ones only.',
			/** A row's second line: "Monthly · next Dec 1", "Every 2 months · next Dec 1". */
			schedule: (cadence: string, next: string) => `${cadence} · next ${next}`,
			/** The sheet's subtitle: "€900.00 · Monthly on the 1st · Lukas pays". */
			summary: (amount: string, rule: string, pays: string) => `${amount} · ${rule} · ${pays}`,
			rule: {
				week: (weekday: string, interval: number) =>
					interval === 1 ? `Every ${weekday}` : `Every ${interval} weeks on ${weekday}`,
				month: (day: number, interval: number) =>
					interval === 1
						? `Monthly on the ${ordinal(day)}`
						: interval === 3
							? `Quarterly on the ${ordinal(day)}`
							: `Every ${interval} months on the ${ordinal(day)}`,
				year: (date: string, interval: number) =>
					interval === 1 ? `Yearly on ${date}` : `Every ${interval} years on ${date}`
			},
			pays: (who: string | null) => (who === null ? 'you pay' : `${who} pays`),
			nextOne: 'Next one',
			editSeries: 'Edit series',
			editSeriesDetail: 'Only the ones still to come',
			stop: 'Stop repeating',
			stopDetail: (count: number) =>
				count === 0
					? 'Nothing has been added from it yet'
					: count === 1
						? 'The one already added stays as it is'
						: `The ${count} already added stay as they are`,
			empty: 'Nothing repeats yet',
			emptyCopy:
				'Rent, subscriptions, the internet bill: add an expense and pick how often it “Repeats”, and it logs itself.'
		},

		/** [9f] */
		history: {
			title: 'All activity',
			back: 'Back to expenses',
			search: 'Search descriptions',
			filters: 'Filters',
			allFilters: 'All filters',
			clearAll: 'Clear all',
			/** The × on a set chip. */
			clear: (filter: string) => `Clear ${filter}`,
			time: 'Time',
			ranges: {
				all: 'All time',
				thisMonth: 'This month',
				lastMonth: 'Last month',
				last3Months: 'Last 3 months',
				thisYear: 'This year',
				custom: 'Pick dates'
			},
			/** Under each preset in the Time sheet: what it covers, then how it groups. */
			rangeHint: (covers: string | null, byDay: boolean) =>
				covers
					? `${covers} · ${byDay ? 'grouped by day' : 'grouped by month'}`
					: byDay
						? 'Grouped by day'
						: 'Grouped by month',
			/** The chip once dates are picked: "Oct 3 – Oct 20", "From Oct 3", "Until Oct 20". */
			customRange: (from: string | null, to: string | null) =>
				from && to ? `${from} – ${to}` : from ? `From ${from}` : `Until ${to}`,
			from: 'From',
			to: 'To',
			apply: 'Apply',
			paidBy: 'Paid by',
			anyPayer: 'Any payer',
			you: 'You',
			/** A set payer chip: "Paid by you", "Paid by Elisabeth". */
			paidByChip: (name: string | null) => `Paid by ${name ?? 'you'}`,
			category: 'Category',
			allCategories: 'All categories',
			/** Settle-ups, the last row of the Category sheet. */
			paymentsCategory: 'Payments',
			/** The chip with more than one picked: "Groceries +2". */
			categoryChip: (first: string, more: number) => (more > 0 ? `${first} +${more}` : first),
			/** "142 entries" — a mix of expenses and settle-ups. */
			entries: (count: number) => (count === 1 ? '1 entry' : `${count} entries`),
			expenses: (count: number) => (count === 1 ? '1 expense' : `${count} expenses`),
			payments: (count: number) => (count === 1 ? '1 payment' : `${count} payments`),
			show: (counted: string) => `Show ${counted}`,
			spent: (amount: string) => `${amount} spent`,
			/** Under a long list: "Show 52 more". */
			loadMore: (count: number) => `Show ${count} more`,
			empty: 'Nothing matches',
			emptyCopy: 'Try another word, or fewer filters.'
		},

		/** The fixed list [9b], keyed by `utils/expenses` `EXPENSE_CATEGORIES`. */
		categories: {
			groceries: 'Groceries',
			household: 'Household',
			bills: 'Rent & bills',
			eatingOut: 'Eating out',
			transport: 'Transport',
			leisure: 'Leisure',
			travel: 'Travel',
			other: 'Other'
		},

		/** The undo bar after a delete (→ SPEC §11.3). */
		undo: {
			deleted: (what: string): RichText => [{ text: what, strong: true }, { text: ' deleted' }],
			payment: 'Payment',
			action: 'Undo'
		},

		/** Settings → Expenses, and the tab's "Expense settings" (→ SPEC §11.10). */
		settings: {
			row: 'Expenses',
			title: 'Expenses',
			currency: 'Currency',
			currencyLocked: 'Can’t be changed once expenses are added.',
			ownerOnly: 'Only the owner can change the currency.',
			defaultSplit: 'Default split',
			equalEveryone: 'Equally between everyone'
		},

		/** Guests: people outside the household in the tally (→ SPEC §11.15) [G1]–[G5]. */
		guests: {
			/** Beside a guest's name in pickers and lists [G1]. */
			tag: 'Guest',
			/** The split sheet's last row [G1] and Expense settings' [G4]. */
			add: 'Add a guest',
			/** The payer picker's last entry, which opens [G2]. */
			someoneElse: 'Someone else…',
			/** [G2] */
			addTitle: 'Add a guest',
			addSubtitle: 'Someone outside the household who shares a cost with you.',
			name: 'Name',
			addCaption: 'No account needed. You can send them a link to their share afterwards.',
			addNamed: (name: string) => (name ? `Add ${name}` : 'Add'),
			/** Expense settings' group [G4]. */
			group: 'Guests',
			groupCaption: 'People outside the household who share a cost, like a friend on a trip.',
			/** Where a guest stands, as a row's second line [G4]: "Owes €132.20". */
			standing: (balanceMinor: number, amount: string) =>
				balanceMinor < 0 ? `Owes ${amount}` : balanceMinor > 0 ? `Is owed ${amount}` : 'Settled up',
			/** The guest sheet's subtitle [G5]: "Guest · owes €132.20". */
			subtitle: (balanceMinor: number, amount: string) =>
				balanceMinor < 0
					? `Guest · owes ${amount}`
					: balanceMinor > 0
						? `Guest · is owed ${amount}`
						: 'Guest · settled up',
			/** Tapping a guest's name or avatar on the balance card opens their sheet [G3]. */
			open: 'Guest: open their page',
			/** In Remind's place on a one-person card about a guest [G3]. */
			page: (name: string) => `${name}’s page`,
			saveName: 'Save name',
			includeInNew: 'Include in new expenses',
			includeInNewDetail: 'Added to every new expense automatically.',
			/** The switch under a % or shares default (→ SPEC §11.15). */
			includeOnlyEqual: 'Only with an equal default split',
			remove: 'Remove guest',
			removeWhenSettled: (name: string) => `Possible once ${name} is settled up.`,
			removeConfirm: (name: string) => `Remove ${name}?`,
			removeCopy:
				'They leave every picker and their link stops working. Their name stays on the expenses they were part of. Adding them again makes a new guest.',
			/** The link box in [G5] (→ SPEC §11.15). */
			link: {
				about: 'Shows their balance and the expenses they are part of.',
				share: 'Share link',
				copy: 'Copy',
				copied: 'Link copied',
				failed: 'The link couldn’t be loaded. Check your connection and try again.',
				retry: 'Try again',
				/** Neither share nor copy was allowed: the link to copy by hand. */
				manual: 'Copy the link from here:',
				/** The system share sheet's text, before the link. */
				shareText: 'Here is what we shared:',
				renew: 'Make a new link',
				renewConfirm: 'Make a new link?',
				renewCopy: 'The old link stops working.',
				renewed: 'New link made'
			}
		},

		/** The guest's own page, `/g/<token>` [G6] [G7] [G8] (→ SPEC §11.15). */
		guestPage: {
			title: (name: string) => `Hi ${name}`,
			sharedWith: (names: string[]) => `Shared with ${list(names)}`,
			/** The answer first, the app's own sentence from the guest's side. */
			youOwe: (name: string, amount: string): RichText => [
				{ text: `You owe ${name} ` },
				{ text: amount, strong: true }
			],
			owesYou: (name: string, amount: string): RichText => [
				{ text: `${name} owes you ` },
				{ text: amount, strong: true }
			],
			payHint: (names: string[]) =>
				`Pay ${list(names)} directly. Once it is marked as paid, this page follows.`,
			owedHint: 'Once it is marked as paid, this page follows.',
			settled: 'All settled up',
			settledDetail: 'Nothing left to pay.',
			shared: 'What you shared',
			/** "Sun 23 Nov · Lukas paid €144.00", "… · you paid €132.00". */
			paid: (day: string, who: string | null, amount: string) =>
				`${day} · ${who ?? 'you'} paid ${amount}`,
			yourShare: 'your share',
			/** A settle-up the guest sent or got: "You paid Lukas €132.20". */
			payment: (from: string | null, to: string | null, amount: string) =>
				`${from ?? 'You'} paid ${to ?? 'you'} ${amount}`,
			totalPaid: 'You paid',
			totalShare: 'Your share',
			empty: 'Nothing shared yet.',
			foot: (names: string[]) =>
				`Read only. ${list(names)} ${names.length === 1 ? 'keeps' : 'keep'} this tally with Haushaltsheld.`,
			/** Under the list: a card a guest can close for good (→ GetAppCard). */
			getApp: {
				title: 'Haushaltsheld for your household',
				detail: 'Shopping, cooking, chores and shared costs in one app.',
				action: 'Get the app',
				dismiss: 'No thanks'
			},
			/** [G8]: names nobody. */
			deadTitle: 'This link no longer works',
			deadCopy: 'Ask the person who sent it to you for a new one.',
			/** Any error but a dead link: the server, not the link. */
			brokenTitle: 'This page can’t be shown right now',
			brokenCopy: 'Try again in a little while.'
		},

		/** Home's one line (→ SPEC §11.13). */
		home: {
			owed: (amount: string, from: string): RichText => [
				{ text: 'You’re owed ' },
				{ text: amount, strong: true },
				{ text: ` · ${from}` }
			],
			owe: (to: string, amount: string): RichText => [
				{ text: `You owe ${to} ` },
				{ text: amount, strong: true }
			]
		},

		/**
		 * Leaving or removing someone who is in a recurring expense: those series
		 * stop (→ SPEC §11.13). Up to three by name; past that, two and a count.
		 */
		leaveSeries: (names: string[]) => `${few(names)} will stop repeating.`,

		/** Leaving or removing someone who isn't square (→ SPEC §11.13). */
		leaveBalance: (who: string | null, owes: boolean, amount: string) =>
			who === null
				? owes
					? `You still owe ${amount}. Settle up first?`
					: `You’re still owed ${amount}. Settle up first?`
				: owes
					? `${who} still owes ${amount}. Settle up first?`
					: `${who} is still owed ${amount}. Settle up first?`,

		errors: {
			amount: 'Enter an amount above 0.',
			description: 'Say what it was for.',
			date: 'The date can’t be in the future.',
			person: 'Someone here isn’t part of the household.',
			split: 'The split doesn’t add up.',
			samePerson: 'Pick two different people.',
			notFound: 'That expense isn’t there any more.',
			currency: 'Pick one of the listed currencies.',
			currencyLocked: 'The currency is fixed once there are expenses.',
			nextDate: 'The next one can’t be before today.',
			dateTooOld: 'That date is too long ago. Check the year.',
			seriesStart: 'A repeating expense can start at most a year ago.',
			seriesPerson: 'Someone in it has left the household, so it can’t repeat.',
			guestName: (max: number) => `Give the guest a name of up to ${max} characters.`,
			guestNameTaken: 'Someone in the household already goes by that name.',
			guestLimit: (max: number) => `A household can have ${max} guests at a time.`,
			guestBalance: 'A guest can only be removed once they are settled up.'
		}
	},

	/* ── Settings [6a] [6b] [6c] [6d] ──────────────────────────────────────── */
	settings: {
		title: 'Settings',

		/** The section headings, in the order they stack [6a]. */
		account: 'Account',
		notifications: 'Notifications',
		/**
		 * Push splits across two groups on purpose: *what* you want to hear about
		 * is one answer for the whole account, *where* it lands is one answer per
		 * browser, and one list of four switches read as a master and its three
		 * children (→ DECISIONS #130).
		 */
		thisDevice: 'This device',
		awayMode: 'Away mode',
		household: 'Household',

		displayName: 'Display name',
		members: 'Members',
		/** Optional, day and month (→ `members.birthday`, SPEC §15). */
		birthday: 'Birthday',
		birthdayNotSet: 'Not set',

		/**
		 * The language row and the sheet behind it (→ SPEC §6).
		 *
		 * "System" is not a language, it's the absence of a choice: it leaves
		 * `members.locale` NULL so each device follows its own `Accept-Language`
		 * (→ hooks.server.ts). The two named options are never translated — a
		 * German speaker looking for German looks for "Deutsch".
		 */
		language: {
			row: 'Language',
			title: 'Language',
			system: 'System',
			systemDetail: (detected: string) => `Follow this device, currently ${detected}`,
			/** The whole document reloads, which is worth saying before it happens. */
			note: 'Changing the language reloads the app.'
		},

		/**
		 * Appearance [6a] (→ SPEC §6). "System" leads, because following the phone
		 * is what most people want and what the app does until asked otherwise.
		 */
		theme: {
			row: 'Appearance',
			title: 'Appearance',
			system: 'System',
			/** Named, so the row isn't asking you to guess what your phone is set to. */
			systemDetail: (detected: string) => `Follow this device, currently ${detected}`,
			light: 'Light',
			dark: 'Dark',
			note: 'This is remembered on this device, so your phone and your laptop can differ.'
		},

		/** The three switches [6a]; the detail says what each one actually sends. */
		prefs: {
			taskReminders: 'Task reminders',
			taskRemindersDetail: 'The morning a task of yours is due',
			overdueNudges: 'Overdue nudges',
			overdueNudgesDetail: 'One nudge the morning after it slipped',
			shoppingUpdates: 'Shopping list updates',
			shoppingUpdatesDetail: 'When a housemate adds to the list',
			shopClosures: 'Shop closing days',
			shopClosuresDetail: 'A few days before a holiday shuts the shops',
			expenses: 'Expenses',
			expensesDetail: 'When an expense involves you',
			birthdays: 'Birthdays',
			birthdaysDetail: 'Just before a housemate’s birthday',
			/** Says the half the switches can't: these are the account, not the phone. */
			note: 'This applies on every device you switch on below.'
		},

		/** The round trip that proves push works (→ SPEC §6). */
		test: {
			send: 'Send test notification',
			sending: 'Sending…',
			notConfigured: 'Push isn’t configured on the server yet.',
			noDevice: 'No device is subscribed yet. Switch it on above.',
			sentOne: 'Sent to this device. It should arrive in a moment.',
			sentMany: (count: number) => `Sent to ${count} devices. They should arrive in a moment.`
		},

		signOut: 'Sign out',
		signingOut: 'Signing out…',
		signOutFailed: 'Couldn’t sign out. Check your connection and try again.',

		/** Your profile [6a]. */
		profile: {
			title: 'Your profile',
			eyebrow: 'Account',
			birthdayDay: 'Day',
			birthdayMonth: 'Month',
			/** The empty choice in both selects: no birthday. */
			birthdayNone: '–'
		},

		/** Rename the household [6a] — owner only (→ DECISIONS #10). */
		householdName: {
			title: 'Household name',
			eyebrow: 'Household',
			placeholder: 'Sonnengasse 12',
			note: 'Everyone in the house sees this name.'
		},

		/**
		 * The household's own unit words (→ plan 46): added from a recipe's unit
		 * panel, listed here where one can be removed.
		 */
		units: {
			row: 'Units',
			title: 'Your own units',
			subtitle:
				'Words your household added to the unit list. Removing one leaves the recipes that use it as they are.',
			empty: 'None yet. Add one from the unit list of an ingredient.',
			remove: (word: string) => `Remove ${word}`
		},

		/** What the ingredient picker opens unticked, learned or entered (→ SPEC §4.8). */
		staples: {
			row: 'Always at home',
			title: 'Always at home',
			subtitle: 'These start unticked when you put a recipe on the shopping list.',
			field: 'Ingredient',
			placeholder: 'e.g. Salt, Olive oil',
			hint: 'Use the name from your recipes.',
			add: 'Add',
			/** Beside a name the app picked up by itself. */
			learned: 'Learned',
			learnedNote:
				'“Learned” means you left it off twice. It goes again once you tick it in a recipe. What you add here stays.',
			empty: 'Nothing here yet. Add something, or leave an ingredient off the list twice.',
			remove: (name: string) => `Remove ${name}`
		},

		/**
		 * Which tabs the household has (→ SPEC §14). The owner's switches; everyone
		 * else reads the row. The tabs' names are `nav`'s.
		 */
		features: {
			row: 'Features',
			all: 'All on',
			some: (on: number, total: number) => `${on} of ${total}`,
			title: 'Features',
			subtitle: 'Choose what your household uses. This changes the tabs for everyone.',
			details: {
				shopping: 'Shopping lists and checklists',
				cooking: 'Meal plan and recipes',
				tasks: 'Recurring chores and points',
				expenses: 'Who paid and who owes whom'
			},
			note: 'Home is always there, and at least one other tab stays on.',
			confirm: {
				title: (tab: string) => `Turn off ${tab}?`,
				forEveryone: 'The tab goes for everyone in your household.',
				/** What stays behind it. Only asked when there is something. */
				stays: {
					shopping: (count: number) =>
						count === 1
							? 'Nothing is deleted. The open item is back when you turn it on again.'
							: `Nothing is deleted. The ${count} open items are back when you turn it on again.`,
					cooking: (count: number) =>
						count === 1
							? 'Nothing is deleted. Your recipe is back when you turn it on again.'
							: `Nothing is deleted. Your ${count} recipes are back when you turn it on again.`,
					tasks: (count: number) =>
						count === 1
							? 'Nothing is deleted. Your task is back when you turn it on again, and nobody is reminded until then.'
							: `Nothing is deleted. Your ${count} tasks are back when you turn it on again, and nobody is reminded until then.`,
					expenses: (count: number) =>
						count === 1
							? 'Nothing is deleted. The entry is back when you turn it on again.'
							: `Nothing is deleted. The ${count} entries are back when you turn it on again.`
				},
				unsettled: (amount: string) => `${amount} is not settled yet.`,
				repeating: 'Repeating expenses are not added while it is off.',
				turnOff: 'Turn off for everyone'
			}
		},

		/** The reader's own order of the tabs (→ SPEC §14). */
		tabOrder: {
			row: 'Tab order',
			title: 'Tab order',
			subtitle: 'Drag the tabs into your order, or tap the arrows. This changes only your own app.',
			alwaysFirst: 'Always first',
			move: (tab: string) => `Move ${tab}`,
			moveUp: (tab: string) => `Move ${tab} up`,
			moveDown: (tab: string) => `Move ${tab} down`
		},

		/** AI features [6a] — the household's own provider keys (→ plan 20, SPEC §6).
		 *  The keys stay server-side; this screen only ever sees a masked hint. */
		ai: {
			row: 'AI features',
			notSet: 'Not set up',
			/** The row's value: which provider and model the household's AI runs on. */
			value: (provider: string, model: string) => `${provider} · ${model}`,
			title: 'AI features',
			eyebrow: 'Household',
			what: 'Bring a key from an AI provider to import recipes from photos, pasted text and pages without recipe data.',
			freeNote:
				'A free tier (Gemini, or OpenRouter’s free models) is plenty for a household, but free tiers have limits and sometimes stop answering for a while. A backup keeps imports working when that happens.',
			primary: 'Main',
			backup: 'Backup',
			backupEmpty: 'Answers when the main provider is at its limit or down.',
			setUp: 'Set up',
			addBackup: 'Add a backup',
			edit: 'Edit',
			remove: 'Remove',
			keyHint: (hint: string) => `Key ${hint}`,
			back: 'Back',

			/** Setting up one connection — provider, key, model. */
			connection: {
				titlePrimary: 'Main provider',
				titleBackup: 'Backup provider',
				provider: 'Provider',
				getKey: (provider: string) => `Get a ${provider} key`,
				keyLabel: 'API key',
				keyPlaceholder: 'Paste the key',
				keyKeep: (hint: string) => `Leave empty to keep ${hint}.`,
				invalidKey: 'That doesn’t look like an API key. Paste the whole key.',
				loadModels: 'Load models',
				loadingModels: 'Loading models…',
				modelLabel: 'Model',
				modelsHint:
					'Straight from the provider’s own list, so new models show up the day they ship.',
				recommended: (label: string) => `${label} (recommended)`,
				free: (label: string) => `${label} · free`,
				otherModel: 'Other model…',
				modelIdLabel: 'Model id',
				modelIdPlaceholder: 'e.g. gemini-flash-latest',
				invalidModel: 'Type the model id exactly as the provider writes it.',
				needKey: 'Paste a key to see the models.',
				save: 'Save',
				saving: 'Saving…'
			},

			/** "Test connection" — a live call on the saved model. */
			test: {
				label: 'Test connection',
				testing: 'Testing…',
				ok: 'Connection works.'
			},

			/** Standing instructions for every AI import (→ plan 22). */
			instructions: {
				label: 'Household instructions',
				hint: 'Applied to every AI import, on top of anything typed for one recipe.',
				placeholder: 'e.g. we’re vegetarian; use metric units',
				save: 'Save instructions',
				saved: 'Saved.'
			}
		},

		/**
		 * Below the house itself: the app, not the household.
		 */
		about: 'About',
		version: {
			row: 'Version',
			/** Shown in place of the value for ~2s after a tap (→ `copyVersion`). */
			copied: 'Copied'
		},

		/**
		 * Send feedback [6a] (→ SPEC §6, plan 16). What the member writes is
		 * *theirs* — it reaches GitHub exactly as typed, in whatever language they
		 * wrote it in (→ SPEC §9). These are only the words around it.
		 */
		feedback: {
			row: 'Send feedback',
			title: 'Send feedback',
			eyebrow: 'Haushaltsheld',
			/** Names the switch for a screen reader; the two options are its segments. */
			kindLabel: 'Kind of feedback',
			bug: 'Something’s broken',
			idea: 'An idea',
			label: 'Your message',
			bugPlaceholder: 'What happened, and what did you expect instead?',
			ideaPlaceholder: 'What would you like the app to do?',
			send: 'Send',
			sending: 'Sending…',
			/** Said before it is sent, because it goes whether it is read or not. */
			attached: (version: string) =>
				`Your words go on a public list on GitHub, along with the app version (${version}), your language and your appearance. Your name and your browser stay in the app. They aren’t published. Write in whichever language you like.`,
			pickKind: 'Pick a bug or an idea.',
			empty: 'Write a line or two first.',
			/** Says *saved* first: that is true even when GitHub is unreachable. */
			thanks: 'Thanks! That’s saved, and on its way to Lukas.'
		},

		/** Test data and starting over, on the test environment only (→ SPEC §12). */
		testTools: {
			title: 'Test environment',
			data: {
				row: 'Test data',
				subtitle: 'Fill replaces what’s there with example data. Empty removes it.',
				everything: 'Everything',
				fill: 'Fill',
				empty: 'Empty',
				fillLabel: (what: string) => `Fill ${what}`,
				emptyLabel: (what: string) => `Empty ${what}`,
				filled: (what: string) => `${what}: filled with example data.`,
				emptied: (what: string) => `${what}: empty now.`,
				failed: "That didn't work. Try again."
			},
			startOver: {
				row: 'Start over',
				title: 'Start over?',
				copy: (household: string) =>
					`${household} and everything in it will be deleted for everyone who lives there. This can't be undone.`,
				stays: 'All accounts stay, and you stay signed in.',
				aiKey: 'Your AI key moves to the next household you create.',
				stale: 'You’re in a different household by now. Reload the page and try again.',
				confirm: 'Delete and start over',
				failed: "That didn't work. Try again."
			}
		},

		/** Leave household [6d] — three things to say, one confirm (→ SPEC §7). */
		leave: {
			label: 'Leave household',
			blockedTitle: 'Hand over the house first',
			blockedCopy: (household: string) =>
				`You're the owner of ${household}, and someone has to be able to manage members and the invite. Make a housemate the owner, then you can leave.`,
			goToMembers: 'Go to members',
			title: (household: string) => `Leave ${household}?`,
			lastCopy: (household: string) =>
				`You're the only one here, so leaving deletes ${household} for good: the shopping list, the meal plan, every task and all the points logged so far. This can't be undone.`,
			copy: "You'll lose access to the shared shopping list, tasks and meal plan. Your points stay with the household. Old invites stop working.",
			deleteAndLeave: 'Delete household & leave',
			failed: "That didn't work. Try again."
		},

		/** The roster [6b]. */
		roster: {
			title: 'Members',
			back: 'Back to settings',
			you: '(you)',
			owner: 'Owner',
			joined: (date: string) => `Joined ${date}`,
			memberJoined: (date: string) => `Member · joined ${date}`,
			manage: (name: string) => `Manage ${name}`,
			pendingInvite: 'Pending invite',
			noInvite: 'No invite is live',
			code: (code: string) => `Code ${code}`,
			nobodyCanJoin: 'Nobody can join with a code',
			revoke: 'Revoke',
			newCode: 'New code',
			invite: 'Invite housemate',
			helpOwner:
				'As the owner you can change roles or remove members. Everyone else can view this list and leave on their own.',
			helpMember:
				'The owner changes roles and removes members. You can invite housemates, and leave on your own from Settings.'
		},

		/** Manage a housemate [6c] — the owner's two irreversible decisions. */
		manage: {
			meta: (joined: string, points: number) =>
				`Member · joined ${joined} · ${points} pts this month`,
			makeOwner: 'Make owner',
			makeOwnerDetail: 'They’ll also be able to manage members',
			remove: 'Remove from household',
			removeDetail: 'Loses access · points stay with the house',
			removeLabel: 'Remove member',
			removeConfirm: (name: string) => `Remove ${name}?`,
			removeCopy:
				'They lose access to the shopping list, tasks and meal plan straight away. Anything assigned to them becomes Anyone’s, and every point they’ve scored stays with the house. Old invites stop working.',
			/** The guests whose links the removal closes (→ SPEC §11.13). */
			guestLinks: (names: string[]) =>
				names.length === 1
					? `The link you sent ${names[0]} stops working too. Share it again afterwards.`
					: `The links you sent ${few(names)} stop working too. Share them again afterwards.`,
			ownerConfirm: (name: string) => `Make ${name} the owner?`,
			ownerCopy:
				'They’ll be able to rename the household, manage the invite and remove members, including you. You stay a member of the house.',
			failed: "That didn't work."
		}
	},

	/* ── Sign in [5a] and onboarding [5b]–[5e] ─────────────────────────────── */
	auth: {
		signIn: 'Sign in',
		/** The wordmark is split so "held" can take the accent colour. */
		wordmarkLead: 'Haushalts',
		wordmarkAccent: 'held',
		tagline: 'Little helpers for every day',
		continueWithGoogle: 'Continue with Google',
		openingGoogle: 'Opening Google…',
		failed: 'Sign-in didn’t complete. Please try again.',
		footnote: 'New here? Signing in with Google creates your account.',
		/** The footnote when email codes are on too (plan 31). */
		footnoteEmail: 'New here? Signing in creates your account.',
		/** `/` while the redirect is in flight — a no-JS fallback nobody reads. */
		redirecting: 'Taking you to Haushaltsheld…',

		/** Sign in with an emailed code [5a] (plan 31). */
		email: 'Email',
		emailPlaceholder: 'you@example.com',
		sendCode: 'Get a sign-in code',
		sendingCode: 'Sending…',
		codeSent: (email: string, minutes: number) =>
			`We sent a 6-digit code to ${email}. It works for ${minutes} minutes.`,
		code: 'Code',
		verifyCode: 'Sign in',
		verifyingCode: 'Signing in…',
		/** "Didn't get the code? Send again" under the boxes. */
		noCode: 'Didn’t get the code?',
		resendCode: 'Send again',
		/** The same link while it counts down: "Send again in 0:42" (→ DECISIONS #183). */
		resendIn: (seconds: number) =>
			`Send again in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
		codeCooldown: (seconds: number) =>
			`Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'} before asking for another code.`,
		codeHourlyLimit: (minutes: number) =>
			`That’s enough codes for this address for now. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, or continue with Google.`,
		codeResent: (email: string, minutes: number) =>
			`We sent a new code to ${email}. It works for ${minutes} minutes; the old one no longer does.`,
		changeEmail: 'Use a different email',
		/** Between the email form and the Google button, as in the design. */
		or: 'or',
		invalidEmail: 'Enter a valid email address.',
		/** The deploy lets only some addresses in, the test environment that is (→ SPEC §1.1). */
		notAllowed: 'Only certain email addresses can sign in here, and this one isn’t one of them.',
		wrongCode: 'That code isn’t right. Check the email and try again.',
		codeExpired: 'That code has expired. Send yourself a new one.',
		tooManyAttempts: 'Too many tries with that code. Send yourself a new one.',
		tooManyRequests: 'Too many tries. Wait a minute, then try again.',
		/** The mail server refused or was unreachable (plan 31 → DECISIONS #178). */
		sendFailed:
			'The email couldn’t be sent, so no code is on its way. Try again in a moment, or continue with Google.',

		/**
		 * The sign-in mail itself (→ `lib/server/mail.ts`): `body` is the plain-text
		 * part, the rest is the HTML part (→ `lib/server/sign-in-mail.ts`, DECISIONS #294).
		 */
		mail: {
			subject: (code: string) => `${code} is your Haushaltsheld code`,
			body: (code: string, minutes: number) =>
				`Your sign-in code for Haushaltsheld:\n\n${code}\n\nIt works for ${minutes} minutes. If you didn’t ask for it, you can ignore this email. Nobody can sign in without the code.`,
			/** The inbox preview line, hidden in the mail itself. */
			preheader: (minutes: number) =>
				`Type it on the sign-in page to continue. It works for ${minutes} minutes.`,
			heading: 'Here’s your sign-in code',
			lead: 'Type it on the sign-in page to continue.',
			/** The pill under the code. */
			validFor: (minutes: number) => `Works for ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`,
			fine: 'Didn’t ask for this? You can ignore this email. Nobody can sign in without the code.',
			/** Under the card. */
			footer: 'You get this because someone asked for a sign-in code on Haushaltsheld.'
		}
	},

	onboarding: {
		/** "‹ · STEP 1 OF 3" [5c] [5d]. */
		step: (step: number, total: number) => `Step ${step} of ${total}`,
		backToStart: 'Back to the start',

		/** Create or join [5b]. */
		start: {
			title: 'Get started',
			/** `name` is empty for an email-code account, which has none yet (plan 31). */
			welcome: (name: string) => (name ? `Welcome, ${name}` : 'Welcome'),
			question: 'How would you like to start?',
			createTitle: 'Create a household',
			createCopy: 'Start fresh and invite the people you live with.',
			joinTitle: 'Join a household',
			joinCopy: 'Got an invite link or code? Enter it here.',
			continue: 'Continue',
			/** Under Continue — the way back for whoever signed in with the wrong account. */
			signedInAs: (email: string) => `Signed in as ${email}`,
			switchAccount: 'Use another account',
			switchingAccount: 'Signing out…',
			switchFailed: 'Couldn’t sign out. Check your connection and try again.'
		},

		/** Set up your home [5c]. */
		create: {
			title: 'Set up your home',
			householdName: 'Household name',
			householdPlaceholder: 'Sonnengasse 12',
			displayName: 'Your display name'
		},

		/** Which tabs the household uses; the rows are `settings.features`. */
		tabs: {
			title: 'What do you need?',
			sub: 'Turn off what your household won’t use. You can change this later in Settings → Features.'
		},

		/** Invite your housemates [5d]. */
		invite: {
			title: 'Invite your housemates',
			/** Two lines in the design; the break is between these. */
			titleLead: 'Invite your',
			titleRest: 'housemates',
			sub: 'You’ll share everything you add here.',
			backToMembers: 'Back to members',
			backToTabs: 'Back to choosing features',
			code: 'Invite code',
			copy: 'Copy',
			copied: 'Copied',
			share: 'Share invite',
			/** The OS share sheet's own text. */
			shareText: (household: string) => `Join ${household} on Haushaltsheld`,
			revoked:
				'This household has no active invite code. The owner can make a new one under Settings → Members.',
			members: 'Members',
			waiting: 'Waiting for someone to join…',
			done: 'Done'
		},

		/** Join a household [5e]. */
		join: {
			title: 'Join a household',
			profileTitle: 'Set up your profile',
			differentCode: 'Enter a different code',
			code: 'Invite code',
			submit: 'Join household',
			badCode: 'That code doesn’t match a household. Check it with whoever invited you.',
			/** This address tried too many wrong codes (→ `server/invite-limit.ts`). */
			tooManyTries: 'Too many tries. Wait a few minutes, then try again.',
			/** Every colour is worn, so nobody else fits (→ `MAX_MEMBERS`). */
			full: (max: number) =>
				`This household is full: it already has ${max} people, one for each colour. Ask whoever invited you to make room.`
		},

		/** The public invite landing, `/j/{code}`. */
		landing: {
			invited: 'You’re invited',
			notFound: 'Invite not found',
			copy: 'You’ll share everything in this household. Sign in to join.',
			gone: 'This invite link isn’t valid any more. The code may have been replaced or revoked. Ask your housemate for a fresh one.',
			/** …and here, where the code came with the link. */
			limitedTitle: 'Too many tries',
			limited: 'Wait a few minutes, then open the link again.',
			accept: 'Accept invitation',
			goToSignIn: 'Go to sign in',
			/** The preview card [5e]. */
			invitedBy: 'invited you to',
			invitedTo: 'You’ve been invited to'
		}
	},

	/* ── The two one-time offers on Home [8b] ──────────────────────────────── */
	enablePush: {
		/** The Settings row [6a]. */
		row: 'Enable on this device',
		toggle: 'Enable notifications on this device',
		unavailable: 'Unavailable',
		/** Why the switch isn't the answer, when there's something to say. */
		unsupported:
			'This browser can’t show notifications. On iPhone, add Haushaltsheld to your home screen first.',
		unconfigured: 'Push isn’t configured on the server yet.',
		denied:
			'Notifications are blocked for Haushaltsheld. Turn them back on in your browser’s site settings.',
		/**
		 * The state that used to say nothing: the switch is offered, so there's no
		 * problem to report — but "on this device" is the whole point of the row
		 * and it can't be left to the label alone (→ DECISIONS #130).
		 */
		perDevice: 'Each phone or laptop has to be switched on separately.',
		subscribed: 'Task reminders and shopping updates arrive here, even with the app closed.',
		failed: 'Something went wrong.'
	},

	/** What to be told about: the onboarding step and the card on Home that leads to it (→ SPEC §1.5b). */
	pushStep: {
		heading: 'Want a heads-up?',
		sub: 'Choose what reaches you. You can change it later in Settings.',
		turnOn: 'Turn on notifications',
		turningOn: 'Turning on…',
		failed: 'That didn’t work. Try again, or do it later in Settings.',
		cardDetail: 'Turn on notifications.',
		choose: 'Choose',
		notNow: 'Not now'
	},

	install: {
		title: 'Add to your home screen',
		detail: 'Install Haushaltsheld for one-tap, full-screen access.',
		add: 'Add',
		opening: 'Opening…',
		notNow: 'Not now',

		/** The button in onboarding and the row in Settings → This device. */
		row: 'Install app',
		/** The last onboarding step, and the sheet in Settings. */
		heading: 'Install the app',
		sub: 'Haushaltsheld then gets its own icon and opens full screen, like any other app.',
		later: 'Later',
		laterNote: 'You can also do this later in Settings → This device.',
		doneHeading: 'All set',
		doneSub:
			'Haushaltsheld will be with your other apps in a moment. Open it from there from now on.',
		moveIn: 'Move in',
		/** iPhone and iPad have no dialog. The quoted words are iOS's own. */
		ios: {
			share: 'Tap Share. In Safari it may be behind the ••• button.',
			choose: 'Scroll down and choose “Add to Home Screen”.',
			confirm: 'Tap “Add”.',
			note: 'The app will ask you to sign in once more. On iPhone and iPad, notifications only work in the installed app.'
		},
		/** Every other browser without an offer; the words differ between them. */
		menu: {
			open: 'Open your browser’s menu.',
			choose: 'Choose “Install app” or “Add to home screen”.',
			note: 'Nothing like that in the menu? Then the app is already installed, or this browser can’t install it. Haushaltsheld works in the browser too.'
		}
	},

	/* ── No connection (→ SPEC §8, DECISIONS #368) ─────────────────────────── */
	offline: {
		bar: 'Offline',
		/** On top of every screen while offline: when what is below it came from the server. */
		barAsOf: (time: string, date: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, date);
			if (days === 0) return `Offline, as of ${time}`;
			if (days === -1) return `Offline, as of yesterday, ${time}`;
			return `Offline, as of ${formatDayStamp(date, L, needsYear(date, today))}, ${time}`;
		},
		/** Why a tap did nothing. */
		refused: {
			change: 'Not possible offline',
			screen: 'Not available offline'
		}
	},

	/* ── Birthdays (→ SPEC §15) ────────────────────────────────────────────── */
	birthday: {
		/** The card's eyebrow: "Today", "Tomorrow", or "In 2 days" over a Sunday. */
		when: (date: CalendarDate, today: CalendarDate): string => {
			const days = daysBetween(today, date);
			return days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
		},
		/** "Anna and Ben’s birthday"; "Ben’s birthday too" when it is the reader's as well. */
		title: (names: string[], shared: boolean) => `${list(names)}’s birthday${shared ? ' too' : ''}`,
		/** "Saturday, December 19". */
		date: (date: CalendarDate) => birthdayDate(date),
		shared: 'You share the day'
	},

	/* ── The shop-closure notice [Home, Shopping] ──────────────────────────── */
	/*
	 * "The shops shut on Monday, and Saturday is your last chance" (→ SPEC §3.6).
	 * The headline is the news and the detail is what to do about it, which is
	 * why the holiday's *name* sits in the quieter line: knowing it's Corpus
	 * Christi changes nothing about the shopping.
	 */
	holiday: {
		/** The twelve Austrian days shops close for (→ `utils/holidays.ts`). */
		names: (keys: HolidayKey[]) => list(keys.map((key) => HOLIDAYS[key])),

		closed: (closureDate: CalendarDate, closedDays: number) =>
			closedDays === 1
				? `Shops are closed on ${formatWeekdayLong(closureDate, L)}`
				: `Shops are closed for ${closedDays} days`,

		/** "National Day · last shopping day is Saturday". */
		detail: (holidays: string, lastOpenDay: CalendarDate, today: CalendarDate) =>
			`${holidays} · last shopping day is ${shoppingDay(lastOpenDay, today)}`,

		/**
		 * The last open day, where the errand becomes the headline and the closure
		 * drops to the detail — reading order is urgency, and by this morning the
		 * urgent half is the shopping rather than the holiday (→ SPEC §3.6).
		 *
		 * The shops always shut *tomorrow* here: the last open day is by definition
		 * the day before the run starts, so the detail can say so outright.
		 */
		lastCall: 'Last chance to shop today',
		lastCallDetail: (holidays: string, closedDays: number) =>
			closedDays === 1
				? `${holidays} · closed tomorrow`
				: `${holidays} · closed for ${closedDays} days from tomorrow`,

		/** The answers the banner offers (→ DECISIONS #131). */
		remindTomorrow: 'Remind me tomorrow',
		dismiss: 'Got it'
	},

	/* ── Notifications ─────────────────────────────────────────────────────── */
	/*
	 * `title` carries the whole message: it's the bold line, the one that survives
	 * truncation on a lock screen, and the platform already prints the app name
	 * above it (→ DECISIONS #55).
	 *
	 * These are the one place the app speaks to somebody who isn't making the
	 * request, so the language comes from the *recipient's* `members.locale`
	 * rather than from `event.locals` (→ `server/push.ts`).
	 */
	push: {
		/** "🛒 Elisabeth added 3 items to the list" (→ SPEC §3.5). */
		shoppingAdd: (member: string, count: number) =>
			count === 1
				? `🛒 ${member} added 1 item to the list`
				: `🛒 ${member} added ${count} items to the list`,
		/**
		 * The same pour-in when nothing was new — a recipe's ingredients meeting
		 * rows already on the list (→ SPEC §4.8). Says "more of", because looking
		 * for a line that didn't appear is the wrong errand to send someone on.
		 */
		shoppingToppedUp: (member: string, count: number) =>
			count === 1
				? `🛒 ${member} needs more of 1 thing on the list`
				: `🛒 ${member} needs more of ${count} things on the list`,

		/** The two task nudges [4e] (→ SPEC §5.6). */
		taskDue: (emoji: string, task: string, assigned: boolean) =>
			`${emoji} ${task} is due today: ${assigned ? 'your turn' : 'anyone can pick this up'}`,
		taskOverdue: (emoji: string, task: string, assigned: boolean) =>
			`${emoji} ${task} is overdue: ${assigned ? "it's your turn" : 'anyone can pick this up'}`,

		/**
		 * The holiday heads-up (→ SPEC §3.6), sent once on the first morning of the
		 * notice. One of the few pushes with a body: what is shut and when to
		 * shop are two facts, and the second is the one worth acting on.
		 */
		shopsClosed: (holidays: string, closedDays: number) =>
			closedDays === 1
				? `🛍️ ${holidays}: the shops are closed`
				: `🛍️ ${holidays}: the shops are closed for ${closedDays} days`,
		shopsClosedBody: (lastOpenDay: CalendarDate, today: CalendarDate) =>
			`Last shopping day is ${shoppingDay(lastOpenDay, today)}.`,

		/**
		 * Before a housemate's birthday (→ SPEC §15). `names` never holds the
		 * reader's own; `shared` is when it is their birthday too.
		 */
		birthday: (names: string[], shared: boolean, date: CalendarDate, today: CalendarDate) =>
			`🎂 ${daysBetween(today, date) === 1 ? 'Tomorrow' : formatWeekdayLong(date, L)} is ${list(names)}’s birthday${shared ? ' too' : ''}`,
		/** `lastCall`: sent early, because the shops are shut until then. */
		birthdayBody: (date: CalendarDate, lastCall: boolean) =>
			lastCall
				? 'The shops are closed until then, so get what you need today.'
				: birthdayDate(date),

		/** Somebody used the invite code (→ SPEC §1.5), to everybody already there. */
		memberJoined: (who: string, household: string) => `👋 ${who} joined ${household}`,

		/** "Does this actually work?", answered on the device that asks (→ SPEC §6). */
		testTitle: '🔔 Notifications are on',
		testBody: 'This is what a nudge from Haushaltsheld looks like.',

		/** A cook timer that rang while the phone was locked (→ SPEC §4.6). */
		timerDone: (label: string) => `⏲️ ${label} is done`,

		/**
		 * The expense notices (→ SPEC §11.11), to the people in one and never to
		 * whoever did it. `what` is the household's own description, untranslated.
		 */
		expenseAdded: (who: string, what: string, amount: string, share: string) =>
			`🧾 ${who} added ${what} · ${amount} · your share ${share}`,
		expenseChanged: (who: string, what: string, share: string) =>
			`🧾 ${who} changed ${what} · your share is now ${share}`,
		paidYou: (who: string, amount: string) => `💸 ${who} paid you ${amount}`,
		/** An occurrence the 06:00 sweep logged — nobody did it, so nobody is named. */
		expenseRepeated: (what: string, share: string) => `🔁 ${what} was added · your share ${share}`,
		/** Remind on the balance card [10a]: sent by hand, never by the app. */
		reminder: (who: string, amount: string) => `👋 A nudge from ${who} · you owe ${amount}`
	},

	/* ── Refusals ──────────────────────────────────────────────────────────── */
	/*
	 * Everything the server says when it won't do something — inline form errors,
	 * the JSON endpoints' messages (cook mode shows those as-is), and the handful
	 * of `error()` pages a load can raise. Server code reaches them through
	 * `catalog(event.locals.locale)`, so a refusal comes back in the language the
	 * request was made in.
	 */
	/* ── AI providers (→ plan 20) ──────────────────────────────────────────── */
	ai: {
		/** Brand names — not translated, but here so every screen names them one way. */
		providers: {
			gemini: { name: 'Google Gemini', short: 'Gemini', hint: 'Free tier available' },
			openai: { name: 'ChatGPT (OpenAI)', short: 'OpenAI', hint: 'Paid, per use' },
			anthropic: { name: 'Claude (Anthropic)', short: 'Claude', hint: 'Paid, per use' },
			openrouter: {
				name: 'OpenRouter',
				short: 'OpenRouter',
				hint: 'Free models available · one key, many providers'
			}
		},

		/** Every provider failure, naming the provider — never the raw API error. */
		error: {
			noKey: 'Set up AI features in Settings first.',
			badKey: (provider: string) => `${provider} refused the key. Check it in Settings.`,
			rateLimited: (provider: string) =>
				`${provider} is at its limit right now. Wait a minute and try again, or add a backup in Settings.`,
			quota: (provider: string) =>
				`${provider} says the quota or credit is used up. Try again later, or add a backup in Settings.`,
			modelUnavailable: (provider: string) =>
				`${provider} doesn’t offer that model (any more). Pick another one in Settings.`,
			modelUnsupported: (provider: string) =>
				`That ${provider} model can’t do this. It may not read photos. Pick another one in Settings.`,
			unavailable: (provider: string) =>
				`${provider} isn’t answering right now. Try again shortly.`,
			timeout: (provider: string) => `${provider} took too long to answer. Try again.`,
			badOutput: (provider: string) =>
				`${provider} answered, but not in a shape the app can use. Try again, or another model.`,
			failed: (provider: string) =>
				provider
					? `${provider} didn’t work this time. Try again.`
					: 'The AI didn’t work this time. Try again.',
			backupFailed: (provider: string) => `The backup (${provider}) didn’t work either.`
		}
	},

	/** The page for an address that leads nowhere, or one that failed (→ `shell/ErrorPage`). */
	errorPage: {
		missingTitle: 'This page isn’t there',
		missingCopy: 'It may have been deleted, or the link is wrong.',
		brokenTitle: 'Something went wrong',
		brokenCopy: 'It wasn’t you. Try again in a moment.',
		retry: 'Try again'
	},

	errors: {
		/** Shared by every length-capped field. */
		keepUnder: (max: number) => `Keep it under ${max} characters.`,
		/** A field the server can't read or won't take (→ `server/form.ts`). */
		unreadable: 'That can’t be saved like this. Check it and try again.',
		numberBetween: (min: number, max: number, whole: boolean) =>
			`Enter a ${whole ? 'whole ' : ''}number from ${min} to ${max}.`,
		dateBetween: (from: string, to: string) => `Pick a date from ${from} to ${to}.`,
		/** One sentence for every table in `server/limits.ts` (→ DECISIONS #385). */
		limitReached: (max: number) => `You’ve reached the limit of ${max}. Nothing was saved.`,

		/** The API guards (→ `server/guards.ts`) and the uploads endpoint. */
		notSignedIn: 'Not signed in',
		notInHousehold: 'Not in a household',
		notFound: 'Not found',
		bodyTooLarge: 'That is too large to send.',
		/** Too many large uploads from everybody together (→ `server/request-body.ts`). */
		busy: 'A lot is being uploaded right now. Try again in a moment.',
		expectedJson: 'Expected JSON',
		/** The live stream's two protocol refusals (→ `api/live/+server.ts`). */
		noTopic: 'Name at least one topic',
		unknownTopic: (topics: string) => `Unknown topic: ${topics}`,

		/** The FK cascaded out from under the request (→ `(app)/+layout.server.ts`). */
		householdMissing: 'Your household record is missing. Please contact support.',

		tasks: {
			name: 'Give the task a name.',
			gone: 'That task has already been dealt with.',
			snoozeDate: 'Pick a date to snooze to.',
			notANotification: "That's not a notification setting."
		},

		shopping: {
			itemName: 'Give the item a name.',
			storeName: 'Give the list a name.'
		},

		/** "Add your own" in the unit panel (→ plan 46, `services/units.ts`). */
		units: {
			invalid: (max: number) => `One word of letters, up to ${max} characters.`,
			known: () => 'That one is on the list already.'
		},

		recipes: {
			name: 'Give the recipe a name.',
			sourceUrl: 'That link does not look right. Paste the whole address, starting with https://',
			gone: 'That recipe is gone.',
			gonePickAnother: 'That recipe is gone. Pick another, or name what you’re cooking.',
			mealDay: 'Pick a day for this meal.',
			mealChoice: 'Pick a recipe, or name what you’re cooking.',
			/** "Remove meal" on a meal a housemate took off the plan meanwhile. */
			mealGone: 'That meal is no longer on the plan.',
			timerLength: 'That is not a length of time.',
			/** The server's half of the cap — a forged or racing request (→ #102). */
			timerLimit: (max: number) => `${max} timers at once is the limit.`
		},

		/** Photo upload (→ `server/uploads.ts`), all shown on the recipe form. */
		photo: {
			notSaved: 'That photo couldn’t be saved.',
			tooLarge: (megabytes: number) => `That photo is too large. Pick one under ${megabytes} MB.`,
			notAnImage: 'That file isn’t an image.',
			unreadable: 'That image couldn’t be read. Try a JPEG or PNG.',
			storeFailed: 'Could not store that photo.',
			diskFailed: 'Could not store that photo. The server’s disk rejected it.'
		},

		/** `HouseholdError`, keyed by its own codes (→ `services/household.ts`). */
		household: {
			'color-taken': 'A housemate already has that colour.',
			'not-owner': 'Only the owner can do that.',
			'not-member': 'You’re not a member of this household any more.',
			'transfer-first': 'Make someone else the owner first. A household needs one.',
			'remove-self': 'To leave yourself, use Leave household in Settings.',
			'stale-roster':
				'You’re the only one here now, so leaving would delete the household. Reload and confirm again.',
			'last-tab': 'At least one tab besides Home stays on.'
		},

		/** The two profile fields, wherever they're written. */
		displayName: 'Tell us what to call you.',
		pickColour: 'Pick one of the colours.',
		birthday: 'Pick a day and a month that go together, or neither.',
		householdName: 'Give your home a name.',
		colourTakenJoin: 'Someone in the household already has that colour. Pick another.',
		ownerOnlyMembers: 'Only the owner can manage members.',
		alreadyLeft: 'They already left the household.'
	},

	/*
	 * The legal pages (→ SPEC §13). Only their names and the way to them: the
	 * text on them is the operator's, from the deploy, and never translated.
	 */
	legal: {
		imprint: 'Imprint',
		privacy: 'Privacy',
		/** The pair under the sign-in footnote, named for a screen reader. */
		links: 'Legal'
	},

	/** Admin mode (→ plan 34, SPEC §12). Only an admin ever reads these. */
	admin: {
		row: 'Admin',
		entered: 'Admin mode on',
		leave: 'Leave admin mode',
		title: 'Admin',
		subtitle: 'Every household on this server',
		back: 'Back to Settings',
		active7: 'Active in 7 days',
		active30: 'Active in 30 days',
		totals: {
			households: 'Households',
			users: 'Accounts',
			members: 'Members',
			pushDevices: 'Devices with push'
		},
		signups: 'New per week',
		thisWeek: 'This week',
		weekLabel: (start: string, households: number, users: number) =>
			`Week of ${start}: ${households} ${households === 1 ? 'household' : 'households'}, ${users} ${users === 1 ? 'account' : 'accounts'}`,
		list: 'Households',
		members: (count: number) => (count === 1 ? '1 member' : `${count} members`),
		since: (date: string) => `since ${date}`,
		lastActive: (day: string) => `Last active: ${day}`,
		neverActive: 'Never active'
	},

	/* ── The raccoon album (→ plan 35, SPEC §6) ───────────────────────────── */
	album: {
		title: 'Raccoon album',
		subtitle: 'Every raccoon you’ve met on Home.',
		back: 'Back to Settings',
		backHome: 'Back to Home',
		/** The Settings row's value: "17 of 72". */
		count: (found: number, total: number) => `${found} of ${total}`,
		found: (found: number, total: number) => `${found} of ${total} found`,
		/**
		 * Under it: the rare and legendary ones still out there, or how many are left
		 * when only common ones are. `left` is all of them, whatever their rarity.
		 */
		missing: (left: number, rare: number, legendary: number) => {
			if (left <= 0) return 'You’ve met every raccoon!';
			const parts = [
				rare > 0 ? `${rare} rare` : null,
				legendary > 0 ? `${legendary} legendary` : null
			].filter((part) => part !== null);
			return `${parts.length > 0 ? parts.join(' · ') : left} still to find`;
		},
		progress: (found: number, total: number) => `${found} of ${total} raccoons found`,
		filters: {
			label: 'Show',
			all: 'All'
		},
		/** The three rarities, by their stars (→ `utils/raccoon-album` `tierOf`). */
		tiers: { 1: 'Common', 2: 'Rare', 3: 'Legendary' } as Record<1 | 2 | 3, string>,
		stars: (stars: number) => (stars === 1 ? '1 star' : `${stars} stars`),
		/** "No. 009". */
		number: (number: string) => `No. ${number}`,
		newBadge: 'New',
		/** The card's fun fact, in this language's quotation marks. */
		quoted: (text: string) => `“${text}”`,
		empty: 'No raccoons here.',
		/** A tile, named for a screen reader. */
		tile: (number: string, name: string | null, isNew = false, revealed = false) =>
			!name
				? `No. ${number}, not met yet`
				: `No. ${number}, ${name}${revealed ? ', not met yet' : isNew ? ', new' : ''}`,
		/** The card's chip: when you can meet it. */
		window: {
			allYear: 'All year',
			easter: 'Easter',
			fasching: 'Shrove Tuesday',
			birthday: 'Your birthday',
			surprise: 'Surprise visit'
		},
		/**
		 * After the window, when a raccoon keeps to some days or hours: "Mon – Fri",
		 * "Weekends", "Fridays", "Mornings", "Mon – Fri, mornings".
		 */
		rule: (
			days: readonly Weekday[] | null,
			slots: readonly (DaySlot | 'night' | 'midnight')[] | null
		) => {
			const SLOTS = {
				morning: 'mornings',
				afternoon: 'afternoons',
				evening: 'evenings',
				night: 'nights',
				midnight: 'after midnight'
			};
			const when = slots ? list(slots.map((slot) => SLOTS[slot])) : null;
			const on = days
				? formatWeekdays(days, L, { weekend: 'Weekends', every: (day) => `${day}s` })
				: null;
			const text = on && when ? `${on}, ${when}` : (on ?? when ?? '');
			return text.charAt(0).toLocaleUpperCase(INTL_LOCALE[L]) + text.slice(1);
		},
		stats: {
			cosiness: 'Cosiness',
			mischief: 'Mischief',
			snacks: 'Snack mood',
			helpfulness: 'Helpfulness'
		},
		statValue: (name: string, value: number) => `${name}: ${value} of 5`,
		firstMet: (date: string) => [{ text: 'First met ' }, { text: date, strong: true }] as RichText,
		seen: (times: number) => [{ text: 'Seen ' }, { text: `${times}×`, strong: true }] as RichText,
		locked: {
			name: '? ? ? ? ?',
			title: 'Not met yet',
			hint: 'Keep an eye on Home'
		},
		/** Admin mode (→ DECISIONS #240): every card is open, the count stays real. */
		adminNote: 'Admin mode: every raccoon is shown, met or not. Your count stays your own.',
		/** An unmet card's footer in admin mode, where "First met" would go. */
		revealed: 'Not met yet · shown in admin mode',
		previous: (number: string) => `Previous raccoon ${number}`,
		next: (number: string) => `Next raccoon ${number}`,
		close: 'Close',
		/** Home's album card, while raccoons wait to be looked at. */
		home: {
			/** One new one, by its rarity. A common one doesn't say so. */
			rarity: { 1: 'New raccoon!', 2: 'Rare raccoon!', 3: 'Legendary raccoon!' } as Record<
				1 | 2 | 3,
				string
			>,
			several: 'New raccoons!',
			inAlbum: (count: number) => `${count} in your album`,
			newCount: (count: number) => `${count} new`,
			names: (names: string[], found: number, total: number) => {
				const [first, second] = names;
				const who =
					names.length === 2
						? `${first} and ${second}`
						: `${first}, ${second} and ${names.length - 2} more`;
				return `${who} · ${found} of ${total}`;
			}
		}
	},

	/**
	 * Every raccoon in the album: a name and a fun fact. The name says what the
	 * raccoon is ("Tennis Ace"), not an invented first name (Lukas 2026-11-05,
	 * DECISIONS #239). The app's own words, not household content, so German
	 * writes its own. Reviewed by Lukas 2026-11-07 (→ plan 35, DECISIONS #254).
	 */
	raccoons: {
		'welcome-a': {
			name: 'Welcome Committee',
			fact: 'Saw you coming a mile off. Still acts like it’s a surprise.'
		},
		'welcome-b': {
			name: 'Optimist',
			fact: 'Whatever you planned for today, you’ll get it done. Probably.'
		},
		reading: {
			name: 'Bookworm',
			fact: 'Has read every recipe in the cookbook twice.'
		},
		call: {
			name: 'On Hold',
			fact: 'Tried to cancel his subscription three years ago. His call is still important to them.'
		},
		phone: {
			name: 'Doomscrolling',
			fact: 'Your quick dopamine hit, any time of day.'
		},
		music: {
			name: 'Quiet Listener',
			fact: 'Hears everything except the people around him.'
		},
		singing: {
			name: 'Kitchen Karaoke Star',
			fact: 'Sings in the shower, in the kitchen and pretty much everywhere else.'
		},
		camera: {
			name: 'Hobby Photographer',
			fact: 'Usually fills the memory card on the first day of the holiday.'
		},
		painting: {
			name: 'Artist',
			fact: 'Has painted the fruit bowl so often that the fruit now poses.'
		},
		writing: {
			name: 'List Writer',
			fact: 'Still writes the shopping list by hand. For the feel of it.'
		},
		cards: {
			name: 'Poker Face',
			fact: 'Says he can’t play cards. Somehow wins every game night.'
		},
		arcade: {
			name: 'High Scorer',
			fact: 'Holds the record on every machine, and the one for “just one more round”.'
		},
		sports: {
			name: 'Fitness Fanatic',
			fact: 'Three workouts a day are mandatory!'
		},
		watering: {
			name: 'Plant Whisperer',
			fact: 'His roommate had to move out to make room for more plants.'
		},
		sleeping: {
			name: 'Night Shift',
			fact: 'Regularly sleeps through his big moment.'
		},
		'reminder-upcoming': {
			name: 'Friendly Reminder',
			fact: 'Rings once, very politely. Then again, just as politely. Just don’t make him ring a third time.'
		},
		'reminder-overdue': {
			name: 'Final Reminder',
			fact: 'Has never been late in their life and would like that in writing. Take note!'
		},
		snow: {
			name: 'Snowball Fight',
			fact: 'Never misses. The snow, at least.'
		},
		snowflake: {
			name: 'First Snow',
			fact: 'Has caught 2,000 snowflakes on her tongue. No two tasted the same.'
		},
		snowman: {
			name: 'Snowman',
			fact: 'Always gives the snowman a carrot of its own. Keeps a second one for himself, just in case.'
		},
		skiing: {
			name: 'Downhill',
			fact: 'The mountain is calling. So is the ski hut.'
		},
		skates: {
			name: 'Ice Skater',
			fact: 'Can do a perfect pirouette. Still working on stopping.'
		},
		cold: {
			name: 'Hot Cocoa',
			fact: 'There’s only one proper way to keep your paws warm.'
		},
		flower: {
			name: 'Flower Sniffer',
			fact: 'Some would call her a daydreamer. She calls it focusing on what matters.'
		},
		tennis: {
			name: 'Tennis Ace',
			fact: 'Calls “Out” on every ball, including his own.'
		},
		garden: {
			name: 'Gardener',
			fact: 'The only raccoon with a green thumb.'
		},
		butterfly: {
			name: 'Butterfly Hunter',
			fact: 'Is convinced her net must have a hole in it.'
		},
		fishing: {
			name: 'Angler',
			fact: 'Has been waiting for a bite since Tuesday. Which Tuesday, nobody quite remembers.'
		},
		sweets: {
			name: 'Sweet Tooth',
			fact: 'Keeps emergency chocolate in every pocket. Has a lot of emergencies.'
		},
		trash: {
			name: 'Bin Inspector',
			fact: 'Head of quality control.'
		},
		beach: {
			name: 'Beach Pro',
			fact: 'Put her towel down at seven in the morning. Hasn’t moved since.'
		},
		'water-pistol': {
			name: 'Water Fight!',
			fact: 'Swears he only fills it up to water the flowers.'
		},
		lemonade: {
			name: 'Freshly Squeezed',
			fact: 'Has dreamed of her own lemonade stand since she was little.'
		},
		coffee: {
			name: 'Coffee First',
			fact: 'Not a morning raccoon. Approachable from the third cup on.'
		},
		laptop: {
			name: 'Working from Home',
			fact: 'Was on mute for the whole meeting. Nobody has noticed yet.'
		},
		friday: {
			name: 'Clocked Out',
			fact: 'Hands up, it’s the weekend!'
		},
		midnight: {
			name: 'Midnight Snack',
			fact: 'You didn’t see anything!'
		},
		woken: {
			name: 'Rudely Awakened',
			fact: 'Was having such a lovely dream. Thanks for nothing.'
		},
		thief: {
			name: 'Robin Hood',
			fact: 'Doesn’t only rob the rich.'
		},
		unicorn: {
			name: 'Unicorn',
			fact: 'Turns up when you least expect it.'
		},
		paintball: {
			name: 'Paintball',
			fact: 'Sees his body as a canvas.'
		},
		travel: {
			name: 'Explorer',
			fact: 'Why use Google Maps when you could just get lost?'
		},
		babysitting: {
			name: 'Babysitter',
			fact: 'Can get any baby to sleep. Just not itself.'
		},
		bubbles: {
			name: 'Bubble Blower',
			fact: 'You’re never too old for soap bubbles.'
		},
		chess: {
			name: 'Grandmaster',
			fact: 'Checkmate!'
		},
		feast: {
			name: 'Bottomless Pit',
			fact: 'Takes “all you can eat” literally, every time.'
		},
		wizard: {
			name: 'Little Wizard',
			fact: 'Pays the Muggles a visit now and then.'
		},
		handyman: {
			name: 'Handyman',
			fact: 'Fixed the shelf. Three screws left over.'
		},
		'secret-agent': {
			name: 'Secret Agent',
			fact: 'On a secret mission. The mission is the fridge.'
		},
		meditating: {
			name: 'Inner Calm',
			fact: 'Others call it lazy. He calls it mindfulness.'
		},
		candle: {
			name: 'Candlelight',
			fact: 'Wanted to make it cosy for the guests. Now the fire brigade is here too.'
		},
		'red-panda': {
			name: 'Red Panda',
			fact: 'Definitely not a raccoon.'
		},
		safari: {
			name: 'Safari',
			fact: 'Has spotted three lions in the garden. The neighbour just says to leave his cats alone.'
		},
		'face-mask': {
			name: 'Spa Day',
			fact: 'You have to treat yourself sometimes.'
		},
		puppies: {
			name: 'Puppy Sitter',
			fact: 'Will definitely give the puppies back. Definitely.'
		},
		wine: {
			name: 'Sommelier',
			fact: 'There’s always room for one more glass.'
		},
		snooze: {
			name: 'Snooze Button',
			fact: 'Sees 7:00 as more of a suggestion.'
		},
		socks: {
			name: 'Sock Detective',
			fact: 'Hasn’t solved a single case. The washing machine remains the prime suspect.'
		},
		fruit: {
			name: 'Vitamin Boost',
			fact: 'Takes “eat the rainbow every day” very seriously.'
		},
		juggling: {
			name: 'Juggler',
			fact: 'Keeps three balls in the air. Four on a good day. He has no vases left.'
		},
		bath: {
			name: 'Bubble Bath',
			fact: 'The more bubbles, the better.'
		},
		mushrooms: {
			name: 'Mushroom Hunter',
			fact: 'Knows every mushroom in the forest. The red one with the spots goes back, promise.'
		},
		tea: {
			name: 'Teatime',
			fact: 'The teapot makes the tea? Around here, a very passionate raccoon does.'
		},
		knitting: {
			name: 'Bundled Up',
			fact: 'Holds the world record for the longest knitted scarf.'
		},
		valentines: {
			name: 'Valentine’s Day',
			fact: 'Love is all you need.'
		},
		fasching: {
			name: 'Carnival',
			fact: 'Dresses up as a pirate every year. Still looking for last year’s treasure.'
		},
		easter: {
			name: 'Easter',
			fact: 'Hides the eggs so well that even she can’t find them.'
		},
		halloween: {
			name: 'Halloween',
			fact: 'Carves the scariest pumpkin on the street, then gets a little scared of it himself.'
		},
		christmas: {
			name: 'Christmas',
			fact: 'Bakes 34 kinds of Christmas cookies and naturally tastes every tray. Thoroughly.'
		},
		'new-year': {
			name: 'New Year’s Eve',
			fact: 'Starts the countdown at eleven, just to be safe.'
		},
		birthday: {
			name: 'Birthday',
			fact: 'Only comes once a year, and only for you. Brought cake.'
		}
	} satisfies Record<AlbumName, { name: string; fact: string }>,

	/* ── The holiday pause (→ SPEC §5.5), in [4c] and [6a] ─────────────────── */
	away: {
		title: 'Going away?',
		detail: [
			{ text: 'Pause ' },
			{ text: 'all your tasks', strong: true },
			{
				text: " while you're on holiday. Nothing counts as overdue and no reminders are sent."
			}
		] as RichText,
		/** The switch itself, named for a screen reader. */
		toggle: 'Going away',
		backOn: 'Back on',
		/** Under the picker: the holiday is cut out of the calendar (→ SPEC §5.5). */
		shiftHint: "Tasks that come due while you're away move to after you're back.",
		/** The CTA under the picker: "Pause my tasks until Jul 24". */
		pauseUntil: (date: string) => `Pause my tasks until ${date}`,
		updateUntil: (date: string) => `Update my tasks until ${date}`
	}
};

export type Messages = typeof en;

/**
 * What the service worker says by itself (→ SPEC §8). Beside
 * the catalog rather than in it: the worker takes these words alone, and the
 * rest stays out of its file.
 */
export const workerCopy = {
	/** On the notification for a push that arrives unreadable. */
	push: 'Something at home needs you.',
	/** The page for a screen the phone has no copy of. */
	pageTitle: 'Offline · Haushaltsheld',
	title: 'You’re offline',
	copy: 'This screen isn’t saved on your phone. It’ll be right here when you’re back.',
	retry: 'Try again',
	home: 'Go to Home'
};
