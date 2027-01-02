/**
 * Every word the app says, in German.
 *
 * Typed as `Messages`, i.e. as `typeof en` — a key that is missing, misspelt or
 * has the wrong signature fails `npm run check`. Keep the sections, the order
 * and the comments' anchors in step with `en.ts`; the two files are meant to be
 * read side by side.
 *
 * Tone: the English copy is warm and plain-spoken, so the German is too — "du",
 * never "Sie", short sentences, no officialese. Where English has a shape
 * German doesn't ("It's Lukas's turn"), the German says the same thing its own
 * way ("Lukas ist dran") rather than translating the grammar.
 *
 * **Austrian German** — the household is in Vienna. Mostly that is `Intl`'s job
 * ("Jänner", not "Januar" → `INTL_LOCALE` in `../locale.ts`); where a word here
 * differs from the German-German one, Austrian wins ("Mist", not "Müll"). None
 * of it is dialect: this is the written standard as Austria writes it, so it
 * still reads plainly to any German speaker.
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
import { INTL_LOCALE } from '$lib/i18n/locale';
import type { RepeatUnit } from '$lib/utils/expenses';
import type { HolidayKey } from '$lib/utils/holidays';
import { formatAmount, formatIngredient } from '$lib/utils/ingredients';
import { currencyAfter, currencySymbol, formatMoney } from '$lib/utils/money';
import type { MealSlot } from '$lib/utils/meals';
import type { ImportSource } from '$lib/utils/recipes';
import { formatQuantity, type UnitLabels } from '$lib/utils/shopping';
import type { RecurUnit, TaskSchedule } from '$lib/utils/tasks';
import type { DaySlot, Weekday } from '$lib/assets/mascot/everyday';
import type { Messages, RichText, SentencePart, workerCopy as workerCopyEn } from './en';

const L = 'de';

const SAYS: Record<ImportSource, string> = {
	page: 'Auf der Seite steht',
	text: 'In deinem Text steht',
	photo: 'Auf den Fotos steht',
	recipe: 'Im gespeicherten Rezept steht'
};
const NAMES: Record<ImportSource, string> = {
	page: 'Die Seite nennt',
	text: 'Dein Text nennt',
	photo: 'Die Fotos nennen',
	recipe: 'Das gespeicherte Rezept nennt'
};
const IN: Record<ImportSource, string> = {
	page: 'auf der Seite',
	text: 'in deinem Text',
	photo: 'auf den Fotos',
	recipe: 'im gespeicherten Rezept'
};

const COUNTS = [
	'null',
	'eine',
	'zwei',
	'drei',
	'vier',
	'fünf',
	'sechs',
	'sieben',
	'acht',
	'neun',
	'zehn'
];

/** "Elisabeth und Marco" up to three, "Vier Personen" from four (→ `people` in en.ts). */
function people(names: string[], start: boolean): string {
	if (names.length < 4) return list(names);
	const count = COUNTS[names.length] ?? String(names.length);
	return `${start ? count[0].toUpperCase() + count.slice(1) : count} Personen`;
}

/** Stored canonically, shown in German: "EL"/"TL" are what a recipe here says. */
const UNITS: UnitLabels = {
	pcs: 'Stk.',
	g: 'g',
	kg: 'kg',
	ml: 'ml',
	L: 'l',
	pack: 'Pck.',
	tbsp: 'EL',
	tsp: 'TL'
};

/**
 * Austria's own names, which is the point of keeping them here rather than in
 * `utils/holidays.ts`: the 25th is **Christtag** and the 26th **Stefanitag**,
 * not the "1./2. Weihnachtsfeiertag" a German catalog would write (→ SPEC §3.6).
 */
const HOLIDAYS: Record<HolidayKey, string> = {
	newYear: 'Neujahr',
	epiphany: 'Heilige Drei Könige',
	easterMonday: 'Ostermontag',
	labourDay: 'Staatsfeiertag',
	ascension: 'Christi Himmelfahrt',
	whitMonday: 'Pfingstmontag',
	corpusChristi: 'Fronleichnam',
	assumption: 'Mariä Himmelfahrt',
	nationalDay: 'Nationalfeiertag',
	allSaints: 'Allerheiligen',
	christmas: 'Christtag',
	stStephen: 'Stefanitag'
};

/** "Christtag und Stefanitag" — `Intl` supplies the joiner. */
function list(items: string[]): string {
	return new Intl.ListFormat(INTL_LOCALE[L], { style: 'long', type: 'conjunction' }).format(items);
}

function few(names: string[]): string {
	return list(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} weitere`] : names);
}

/** Der letzte Einkaufstag, so benannt, wie man ihn ausspricht. */
/** "ersten" … "vierten", oder "letzten": in welcher Woche seines Monats ein Datum liegt. */
function weekName(date: CalendarDate): string {
	const week = weekOfMonth(date);
	return week === 'last' ? 'letzten' : ['ersten', 'zweiten', 'dritten', 'vierten'][week];
}

/** Der Tag, an den sich eine Aufgabe hält: "sonntags", "erster Sonntag", "am 6.". */
function scheduleDay(unit: RecurUnit, schedule: TaskSchedule): string {
	const weekday = formatWeekdayLong(schedule.anchor, L);
	if (unit === 'week') return `${weekday.toLowerCase()}s`;
	if (schedule.by === 'day') return `am ${Number(schedule.anchor.slice(8, 10))}.`;
	// Nominativ ohne Artikel, also stark: "ersten" → "erster Sonntag", "letzter Sonntag".
	return `${weekName(schedule.anchor).slice(0, -1)}r ${weekday}`;
}

function shoppingDay(lastOpenDay: CalendarDate, today: CalendarDate): string {
	const days = daysBetween(today, lastOpenDay);
	if (days <= 0) return 'heute';
	if (days === 1) return 'morgen';
	return formatWeekdayLong(lastOpenDay, L);
}

/** "Samstag, 19. Dezember". */
function birthdayDate(date: CalendarDate): string {
	return `${formatWeekdayLong(date, L)}, ${formatBirthday(date.slice(5), L)}`;
}

export const de: Messages = {
	/* ── The document itself ───────────────────────────────────────────────── */
	meta: {
		description:
			'Kleine Helfer für deinen Alltag. Die gemeinsame Haushalts-App für Einkauf, Essensplanung und Aufgaben.'
	},

	/* ── Words that repeat everywhere ──────────────────────────────────────── */
	common: {
		saveChanges: 'Änderungen speichern',
		cancel: 'Abbrechen',
		edit: 'Bearbeiten',
		backToHome: 'Zurück zur Startseite',
		anyone: 'Alle',
		name: 'Name',
		appName: 'Haushaltsheld',
		pageTitle: (screen: string) => `${screen} · Haushaltsheld`
	},

	/* ── The kit's own words ───────────────────────────────────────────────── */
	ui: {
		close: 'Schließen',
		dismiss: 'Nein danke',
		search: 'Suchen',
		clearSearch: 'Suche löschen',
		/** Kein `toLowerCase()`: deutsche Substantive bleiben großgeschrieben. */
		decrease: (label: string) => `${label} verringern`,
		increase: (label: string) => `${label} erhöhen`,
		yourColour: 'Deine Farbe',
		colours: {
			sage: 'Salbei',
			terracotta: 'Terrakotta',
			blue: 'Blau',
			amber: 'Bernstein',
			plum: 'Pflaume',
			teal: 'Petrol',
			indigo: 'Indigo',
			rose: 'Altrosa'
		},
		sort: {
			place: 'Platz in der Liste',
			of: (place: number, count: number) => `${place} von ${count}`,
			up: (name: string) => `${name} nach oben`,
			down: (name: string) => `${name} nach unten`,
			picked: (name: string) =>
				`${name} wird verschoben. Mit den Pfeiltasten bewegen, mit Enter ablegen.`,
			moved: (name: string, place: number, count: number) => `${name}: ${place} von ${count}`,
			dropped: (name: string, place: number, count: number) =>
				`${name} abgelegt: ${place} von ${count}`
		},
		colourTaken: (colour: string) => `${colour}, schon vergeben`
	},

	/* ── The tab bar [02] ──────────────────────────────────────────────────── */
	said: {
		saved: 'Gespeichert.',
		added: (name: string) => `${name} hinzugefügt.`,
		removed: (name: string) => `${name} entfernt.`,
		deleted: (name: string) => `${name} gelöscht.`,
		planned: (meal: string) => `${meal} eingeplant.`,
		movedTo: (task: string, day: string) => `${task} auf ${day} verschoben.`,
		stopped: (expense: string) => `${expense} wiederholt sich nicht mehr.`
	},
	nav: {
		home: 'Start',
		shopping: 'Listen',
		tasks: 'Aufgaben',
		cooking: 'Kochen',
		expenses: 'Ausgaben',
		sections: 'Bereiche',
		overdueBadge: (count: number) => `${count} überfällig`,
		back: 'Zurück'
	},

	/* ── Dates ─────────────────────────────────────────────────────────────── */
	date: {
		/** "14. Juli". */
		short: (date: CalendarDate, withYear = false) => formatShortDate(date, L, withYear),
		shortAuto: (date: CalendarDate, today: CalendarDate) =>
			formatShortDate(date, L, needsYear(date, today)),
		/** "Sa". */
		weekday: (date: CalendarDate) => formatWeekday(date, L),
		/** "MO". */
		weekdayShort: (date: CalendarDate) => formatWeekdayShort(date, L),
		/** "Donnerstag". */
		weekdayLong: (date: CalendarDate) => formatWeekdayLong(date, L),
		dayOfMonth: (date: CalendarDate) => dayOfMonth(date),
		monthRange: (from: CalendarDate, to: CalendarDate) => formatMonthRange(from, to, L),
		monthName: (date: CalendarDate, today: CalendarDate) => formatMonthName(date, today, L),
		/** "14. März". */
		birthday: (birthday: string) => formatBirthday(birthday, L),
		monthOfYear: (month: number) => formatMonthOfYear(month, L),
		dayRange: (from: string, to: string) => formatDayRange(from, to, L),
		monthSpan: (from: number, to: number) => formatMonthSpan(from, to, L),

		dayLabel: (date: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, date);
			if (days === 0) return 'Heute';
			if (days === -1) return 'Gestern';
			return formatDayStamp(date, L, needsYear(date, today));
		},

		/**
		 * "heute fällig", "morgen fällig", "in 2 Tagen", "seit 3 Tagen überfällig".
		 *
		 * Überfällig zählt im Deutschen mit "seit": "3 Tage überfällig" klingt nach
		 * einer Dauer, die noch bevorsteht.
		 */
		dueMeta: (dueDate: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, dueDate);
			if (days < 0) {
				return days === -1 ? 'seit 1 Tag überfällig' : `seit ${-days} Tagen überfällig`;
			}
			if (days === 0) return 'heute fällig';
			if (days === 1) return 'morgen fällig';
			if (days <= 3) return `in ${days} Tagen`;
			if (days <= 6) return formatWeekday(dueDate, L);
			return formatShortDate(dueDate, L, needsYear(dueDate, today));
		},

		/** "Heute · 17. Jul", "Sa · 19. Jul", "24. Jul". */
		dateLabel: (date: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, date);
			const short = formatShortDate(date, L, needsYear(date, today));
			if (days === 0) return `Heute · ${short}`;
			if (days === 1) return `Morgen · ${short}`;
			if (days === -1) return `Gestern · ${short}`;
			if (days > 1 && days <= 6) return `${formatWeekday(date, L)} · ${short}`;
			return short;
		}
	},

	/* ── Units and amounts ─────────────────────────────────────────────────── */
	units: {
		labels: UNITS,
		quantity: (quantity: number | null, unit: string | null) =>
			formatQuantity(quantity, unit, UNITS),
		amount: (quantity: number | null, unit: string | null) => formatAmount(quantity, unit, UNITS),
		ingredient: (row: { quantity: number | null; unit: string | null; name: string }) =>
			formatIngredient(row, UNITS)
	},

	/* ── Task vocabulary ───────────────────────────────────────────────────── */
	task: {
		efforts: {
			none: 'Keine',
			small: 'Klein',
			medium: 'Mittel',
			large: 'Groß',
			huge: 'Sehr groß'
		},
		repeats: {
			none: 'Einmalig',
			'day-1': 'Jeden Tag',
			'week-1': 'Jede Woche',
			'week-2': 'Alle 2 Wochen',
			'month-1': 'Jeden Monat'
		},
		repeatCustom: 'Eigener Rhythmus…',
		customUnits: {
			day: 'Tage',
			week: 'Wochen',
			month: 'Monate'
		},
		snoozes: {
			tomorrow: 'Morgen',
			days3: 'In 3 Tagen',
			week1: 'In 1 Woche',
			weeks2: 'In 2 Wochen'
		},
		postpones: {
			tomorrow: 'Einen Tag später',
			days3: '3 Tage später',
			week1: 'Eine Woche später',
			weeks2: '2 Wochen später'
		},
		starters: {
			bins: 'Mist rausbringen',
			bedsheets: 'Bettwäsche wechseln',
			bathroom: 'Bad putzen'
		},

		/** "Einmalig", "Täglich", "Wöchentlich", "Alle 2 Wochen", "Monatlich". */
		repeat: (unit: RecurUnit, interval: number, schedule: TaskSchedule | null = null) => {
			if (unit === 'none') return 'Einmalig';
			const plural = unit === 'day' ? 'Tage' : unit === 'week' ? 'Wochen' : 'Monate';
			const cadence =
				interval === 1
					? unit === 'day'
						? 'Täglich'
						: unit === 'week'
							? 'Wöchentlich'
							: 'Monatlich'
					: `Alle ${interval} ${plural}`;
			return schedule && unit !== 'day' ? `${cadence}, ${scheduleDay(unit, schedule)}` : cadence;
		},

		points: (points: number) => `+${points}`,
		pointsEach: (points: number) => `je +${points}`,
		doers: (names: string[]) => list(names),

		/**
		 * "Du bist dran" / "Elisabeth ist dran" — Deutsch braucht dafür keinen
		 * Genitiv, und "Elisabeths Runde" wäre steifer als das Original.
		 */
		turn: (assigneeName: string | null, isMine: boolean) => {
			if (!assigneeName) return 'Kann jemand übernehmen';
			return isMine ? 'Du bist dran' : `${assigneeName} ist dran`;
		},

		turnLabel: (assigneeName: string | null, isMine: boolean) => {
			if (!assigneeName) return 'Alle';
			return isMine ? 'Du bist dran' : `${assigneeName} ist dran`;
		},

		/** "erinnert gestern & heute früh". */
		reminderNote: (sentOn: (CalendarDate | null)[], today: CalendarDate) => {
			const phrases: string[] = [];

			for (const date of sentOn) {
				if (!date) continue;
				const days = daysBetween(today, date);
				const phrase =
					days === 0 ? 'heute früh' : days === -1 ? 'gestern' : formatShortDate(date, L);
				if (!phrases.includes(phrase)) phrases.push(phrase);
			}

			return phrases.length ? `erinnert ${phrases.join(' & ')}` : null;
		}
	},

	/* ── Shopping [03] [3a] [7d] [7g] ──────────────────────────────────────── */
	shopping: {
		title: 'Listen',
		manageStores: 'Listen verwalten',
		other: 'Sonstiges',

		empty: {
			title: 'Noch nichts auf einer Liste',
			copy: 'Trag ein, was ausgeht. Jedes Geschäft bekommt seine eigene Liste.',
			cta: 'Erstes Ding eintragen'
		},

		quickAdd: {
			placeholder: 'Etwas eintragen…',
			addTo: (list: string) => `${list}: eintragen…`,
			choose: (list: string) => `Liste: ${list}. Andere Liste wählen`,
			menu: 'Listen',
			remembered: (list: string): RichText => [
				{ text: 'Kommt auf ' },
				{ text: list, strong: true },
				{ text: ', wie letztes Mal.' }
			],
			keepHere: 'Hier lassen',
			keepOn: (list: string) => `Hier lassen, auf ${list}`,
			amount: (amount: string) => `${amount} als Menge lesen`,
			submit: 'Eintragen',
			toppedUp: (item: string, amount: string): RichText => [
				{ text: item, strong: true },
				{ text: ' war schon auf der Liste, jetzt ' },
				{ text: amount, strong: true },
				{ text: '.' }
			],
			already: (item: string): RichText => [
				{ text: item, strong: true },
				{ text: ' steht schon auf der Liste.' }
			]
		},

		suggestions: {
			label: 'Vorschläge'
		},

		bought: {
			foot: (count: number) => `${count} gekauft`
		},

		lists: {
			allDone: 'Alles erledigt',
			toGet: (count: number) => `${count} zu holen`,
			thingsToGet: (count: number) =>
				count === 1 ? '1 Sache zu holen' : `${count} Sachen zu holen`,
			nothingToGet: 'Nichts zu holen',
			openedStatus: (left: number, bought: number) => `${left} zu holen · ${bought} gekauft`,
			openWith: (list: string, left: number) =>
				left > 0 ? `${list} öffnen, ${left} zu holen` : `${list} öffnen, alles erledigt`,
			edit: (list: string) => `${list} bearbeiten`,
			status: (left: number) => (left > 0 ? String(left) : 'leer'),
			nothingYet: 'Noch nichts drauf',
			notFound: 'Diese Liste gibt es nicht mehr.',
			newList: 'Neue Liste',
			editTitle: 'Liste bearbeiten',
			name: 'Name',
			namePlaceholder: 'Campingwochenende',
			icon: 'Symbol',
			create: 'Liste anlegen',
			kinds: {
				label: 'Art der Liste',
				buy: 'Einkaufsliste',
				checklist: 'Checkliste'
			},
			ticked: (done: number, total: number) => `${done}/${total}`,
			checklistPeek: (left: number, names: string) => `${left} offen · ${names}`,
			doneOf: (done: number, total: number) => `${done} von ${total} erledigt`,
			startOver: 'Neu anfangen',
			toChecklist: {
				title: (list: string) => `${list} zur Checkliste machen?`,
				copy: (count: number) =>
					count === 1
						? 'Der eine gekaufte Eintrag bleibt abgehakt, bis du die Liste neu anfängst.'
						: `Die ${count} gekauften Einträge bleiben abgehakt, bis du die Liste neu anfängst.`,
				confirm: 'Zur Checkliste machen'
			},
			toShopping: {
				title: (list: string) => `${list} zur Einkaufsliste machen?`,
				copy: (count: number) =>
					count === 1
						? 'Der eine abgehakte Eintrag kommt unter „1 gekauft“ und wird über Nacht gelöscht.'
						: `Die ${count} abgehakten Einträge kommen unter „${count} gekauft“ und werden über Nacht gelöscht.`,
				confirm: 'Zur Einkaufsliste machen'
			},
			icons: {
				basket: 'Korb',
				bag: 'Tasche',
				droplet: 'Tropfen',
				pill: 'Tablette',
				hammer: 'Hammer',
				gift: 'Geschenk',
				luggage: 'Koffer',
				tent: 'Zelt',
				door: 'Tür',
				paw: 'Pfote',
				book: 'Buch',
				home: 'Haus'
			}
		},

		row: {
			check: (item: string) => `${item} abhaken`,
			uncheck: (item: string) => `${item} zurück auf die Liste`,
			tickedBy: (name: string) => `abgehakt von ${name}`,
			reorder: (item: string) => `${item} verschieben`
		},

		undo: {
			checked: (item: string): RichText => [{ text: item, strong: true }, { text: ' abgehakt' }],
			startedOver: (list: string): RichText => [
				{ text: list, strong: true },
				{ text: ' von vorn' }
			],
			action: 'Rückgängig'
		},

		live: {
			checked: (member: string, item: string): RichText => [
				{ text: `${member} hat ` },
				{ text: item, strong: true },
				{ text: ' geholt' }
			],
			checkedMany: (member: string, count: number): RichText => [
				{ text: `${member} hat ` },
				{ text: count === 1 ? '1 Sache' : `${count} Sachen`, strong: true },
				{ text: ' geholt' }
			],
			added: (member: string, item: string): RichText => [
				{ text: `${member} hat ` },
				{ text: item, strong: true },
				{ text: ' eingetragen' }
			],
			addedMany: (member: string, count: number): RichText => [
				{ text: `${member} hat ` },
				{ text: count === 1 ? '1 Sache' : `${count} Sachen`, strong: true },
				{ text: ' eingetragen' }
			]
		},

		sheet: {
			add: 'Eintragen',
			edit: 'Eintrag bearbeiten',
			name: 'Was',
			namePlaceholder: 'Sauerteigbrot',
			quantity: 'Menge',
			unit: 'Einheit',
			unitHint: 'Stk. · g · kg · ml · l …',
			store: 'Liste',
			addTo: (store: string) => `Auf die Liste für ${store}`,
			addToList: 'Auf die Liste',
			addedBy: (member: string) => `Hinzugefügt von ${member}`,
			delete: 'Eintrag löschen'
		},

		stores: {
			title: 'Listen verwalten',
			back: 'Zurück zu den Listen',
			add: 'Liste hinzufügen',
			items: (count: number) => (count === 1 ? '1 Eintrag' : `${count} Einträge`),
			moveUp: (store: string) => `${store} nach oben`,
			moveDown: (store: string) => `${store} nach unten`,
			help: 'Die Übersicht folgt dieser Reihenfolge, und das Eingabefeld beginnt bei der ersten Einkaufsliste.',
			deleteLabel: 'Liste löschen',
			deleteFailed: 'Die Liste konnte nicht gelöscht werden. Versuch es noch mal.',
			deleteConfirm: (store: string) => `${store} löschen?`,
			deleteMoves: (count: number) =>
				count === 1
					? 'Der eine Eintrag wandert zu „Sonstiges“, nichts geht verloren.'
					: `Die ${count} Einträge wandern zu „Sonstiges“, nichts geht verloren.`,
			deleteEmpty: 'Es steht nichts drauf, also ändert sich sonst nichts.',
			deleteChecklist: (count: number) =>
				count === 1
					? 'Der eine Eintrag wird mit ihr gelöscht.'
					: `Die ${count} Einträge werden mit ihr gelöscht.`,
			defaults: {
				grocery: 'Supermarkt',
				drugstore: 'Drogerie',
				hardware: 'Baumarkt'
			}
		}
	},

	/* ── Home [8b] ─────────────────────────────────────────────────────────── */
	home: {
		title: 'Start',
		greeting: (time: 'morning' | 'afternoon' | 'evening'): string =>
			time === 'morning' ? 'Guten Morgen' : time === 'afternoon' ? 'Guten Tag' : 'Guten Abend',
		openSettings: 'Einstellungen',
		householdFaces: (names: string) => `Haushalt: ${names}`,
		pokeRaccoon: 'Waschbär anstupsen',
		/** Admin mode only (→ plan 34): tapping the raccoon picks any pose. */
		raccoonPicker: {
			open: 'Waschbär auswählen',
			title: 'Waschbär auswählen',
			today: 'Heute',
			backToToday: 'Zurück zum Waschbären von heute'
		},

		/** "Heute fällig · wöchentlich · 10 Pkt. wert" — Kadenz klein, wie im Satz. */
		nextChore: {
			eyebrow: 'Deine nächste Aufgabe',
			alsoEyebrow: 'Auch für dich',
			position: (index: number, total: number) => `${index} von ${total}`,
			more: (count: number) => `+${count} weitere`,
			moreLabel: (count: number) =>
				count === 1
					? '1 weitere Aufgabe unter Aufgaben'
					: `${count} weitere Aufgaben unter Aufgaben`,
			meta: (due: string, repeat: string, points: number) => {
				const line = `${due.charAt(0).toUpperCase() + due.slice(1)} · ${repeat.charAt(0).toLowerCase() + repeat.slice(1)}`;
				return points > 0 ? `${line} · ${points} Pkt. wert` : line;
			},
			markDone: 'Als erledigt markieren'
		},

		overdue: {
			count: (count: number) =>
				count === 1 ? '1 Aufgabe überfällig' : `${count} Aufgaben überfällig`,
			detail: (task: string, mine: boolean) => (mine ? `${task} · du bist dran` : task),
			view: 'Ansehen'
		},

		stats: {
			shopping: 'auf der Einkaufsliste',
			tasksDue: (count: number): string =>
				count === 1 ? 'Aufgabe heute fällig' : 'Aufgaben heute fällig'
		},

		dinner: {
			eyebrow: (slot: MealSlot) =>
				slot === 'dinner'
					? 'Abendessen heute'
					: slot === 'breakfast'
						? 'Frühstück heute'
						: slot === 'lunch'
							? 'Mittagessen heute'
							: 'Snack heute',
			cooking: (cook: string) => `${cook} kocht`,
			more: (count: number) => `+${count} weitere heute`,
			dishes: (names: string[]) => names.join(' + '),
			add: 'Abendessen eintragen'
		},

		activity: {
			title: 'Zuletzt erledigt',
			all: 'Alle'
		},

		/** "Platz 1" statt eines Ordnungszahl-Adjektivs — im Deutschen natürlicher. */
		standings: {
			tied: 'Diesen Monat steht es unentschieden',
			rank: (rank: number) => `Diesen Monat auf Platz ${rank}`,
			each: (points: number) => `je ${points} Pkt.`,
			solo: (points: number) => `${points} Pkt. diesen Monat`,
			ahead: (points: number, gap: number, rival: string) => `${points} Pkt. · ${gap} vor ${rival}`,
			behind: (points: number, gap: number, rival: string) =>
				`${points} Pkt. · ${gap} hinter ${rival}`
		}
	},

	/* ── Tasks [4a] [4b] [4c] [4d] ─────────────────────────────────────────── */
	tasks: {
		title: 'Aufgaben',
		due: (overdue: number, today: number) =>
			overdue > 0 && today > 0
				? `${overdue} überfällig · ${today} heute`
				: overdue > 0
					? `${overdue} überfällig`
					: today > 0
						? `${today} heute fällig`
						: 'Heute nichts fällig',
		newTask: 'Neue Aufgabe',

		sections: {
			overdue: 'Überfällig',
			today: 'Heute',
			upcoming: 'Demnächst',
			paused: 'Pausiert',
			undated: 'Ohne Datum'
		},

		view: {
			label: 'Ansicht',
			todo: 'Übersicht',
			history: 'Historie'
		},

		summary: {
			doneThisWeek: (count: number) => `${count} diese Woche erledigt`,
			seeHistory: 'Zur Historie'
		},

		awayBanner: {
			mine: (until: string) => `Du bist bis ${until} weg`,
			other: (name: string, until: string) => `${name} ist bis ${until} weg`,
			detailMine: 'Deine Aufgaben sind pausiert, nichts gilt als überfällig',
			detailOther: 'Die Aufgaben sind pausiert, nichts gilt als überfällig'
		},

		empty: {
			title: 'Noch keine Aufgaben',
			copy: 'Trag die Sachen ein, die ihr beide vergesst. Abhaken bringt Punkte. Mit ein paar starten?',
			starters: 'Beliebte Klassiker',
			custom: 'Eigene Aufgabe anlegen'
		},

		row: {
			pausedUntil: (until: string) => `pausiert bis ${until}`,
			addedBy: (name: string) => `angelegt von ${name}`,
			markDone: (task: string) => `${task} als erledigt markieren`,
			markDoneFor: (task: string, assignee: string) =>
				`${task} als erledigt markieren (${assignee} ist dran)`
		},

		detail: {
			wasDue: (date: string) => `fällig war ${date}`,
			pts: (points: number) => `${points} Pkt.`,
			pausedNote: (name: string, until: string) =>
				`${name} ist bis ${until} weg, die hier ist pausiert, nicht überfällig.`,
			markAsDone: (points: number) => `Als erledigt markieren · +${points}`,
			snooze: 'Verschieben',
			// Beide dativ, damit `me` ("mir") in beiden passt — "an mir" wäre falsch.
			assignTo: (name: string) => `${name} zuweisen`,
			reassignTo: (name: string) => `${name} neu zuweisen`,
			me: 'mir',
			assign: 'Zuweisen',
			reassign: 'Neu zuweisen',
			pickTitle: 'Wer übernimmt?',
			pickYou: (name: string) => `${name} (du)`,
			pickCurrent: 'aktuell',
			pickBack: 'Zurück',
			skip: 'Diesmal überspringen',
			skipNote: '· keine Punkte',
			edit: 'Aufgabe bearbeiten',
			delete: 'Aufgabe löschen',
			deleteConfirm: (task: string) => `${task} löschen?`,
			deleteCopy:
				'Sie kommt dann nicht mehr wieder. Alles schon Erledigte bleibt in der Historie, die Punkte bleiben im Haus.'
		},

		done: {
			label: 'Aufgabe erledigt',
			niceWork: (name: string) => `Gut gemacht, ${name}!`,
			niceWorkTogether: (names: string[], includesMe: boolean) => {
				if (names.length === 2) {
					return includesMe ? 'Gut gemacht, ihr zwei!' : `Gut gemacht, ${list(names)}!`;
				}
				const count = ['drei', 'vier', 'fünf'][names.length - 3] ?? String(names.length);
				return `Gut gemacht, alle ${count}!`;
			},
			points: (points: number) => `+${points} Punkte`,
			pointsEach: (points: number) => `je +${points} ${points === 1 ? 'Punkt' : 'Punkte'}`,
			who: 'Wer hat’s gemacht?',
			whoYou: 'Du',
			whoLast: 'Jemand muss es gemacht haben. Mit Rückgängig nimmst du es zurück.',
			whoFailed: 'Das ließ sich nicht ändern.',
			nextDue: (date: string, name: string | null) =>
				name ? `Wieder fällig am ${date} · ${name}` : `Wieder fällig am ${date}`,
			close: 'Fertig',
			undo: 'Rückgängig',
			undoFailed: 'Das ließ sich nicht rückgängig machen.'
		},

		choice: {
			label: 'Wer hat’s gemacht?',
			title: 'Wer hat’s gemacht?',
			assigned: (name: string) => `Diese Aufgabe ist ${name} zugewiesen.`,
			mine: 'Ich war’s',
			forThem: (name: string) => `${name} war’s`
		},

		snooze: {
			title: 'Verschieben auf…',
			rescheduleTitle: 'Neu planen auf…',
			orPick: 'Oder Datum wählen',
			to: (date: string) => `Verschieben auf ${date}`,
			move: (date: string) => `Verlegen auf ${date}`,
			needsDate: 'Wähle ein Datum zum Verschieben.'
		},

		form: {
			new: 'Neue Aufgabe',
			edit: 'Aufgabe bearbeiten',
			name: 'Aufgabe',
			namePlaceholder: 'Bad putzen',
			assignTo: 'Zuweisen an',
			alternate: 'Immer abwechseln',
			rotation: (names: string[]) => `${names.join(' → ')} …`,
			repeat: 'Wiederholung',
			every: 'Alle',
			unit: 'Einheit',
			firstDue: 'Erstmals fällig',
			nextDue: 'Nächste Fälligkeit',
			keepSchedule: 'Fester Termin',
			scheduleOff: 'Der nächste Termin zählt ab dem Tag der Erledigung.',
			scheduleWeekly: (date: CalendarDate) =>
				`Immer am ${formatWeekdayLong(date, L)}, auch wenn es mal später wird.`,
			scheduleMonthly: 'Später erledigt? Der nächste Termin bleibt, wo er ist.',
			scheduleWhich: 'Welcher Tag im Monat',
			scheduleByWeekday: (date: CalendarDate) =>
				`Am ${weekName(date)} ${formatWeekdayLong(date, L)}`,
			scheduleByDay: (date: CalendarDate) => {
				const day = Number(date.slice(8, 10));
				return day >= 29 ? `Am ${day}. (oder am Monatsletzten)` : `Am ${day}.`;
			},
			comingUp: (dates: string[]): RichText => [
				{ text: 'Als Nächstes: ' },
				{ text: dates.join(' · '), strong: true }
			],
			countsFrom: (first: string, unit: 'week' | 'month', interval: number): RichText => [
				{ text: 'Zuerst am ' },
				{ text: first, strong: true },
				{
					text: `, danach jeweils ${
						unit === 'week'
							? interval === 1
								? 'eine Woche'
								: `${interval} Wochen`
							: interval === 1
								? 'einen Monat'
								: `${interval} Monate`
					} nach dem Erledigen.`
				}
			],
			dueShortcuts: 'Schnellauswahl für das Datum',
			today: 'Heute',
			tomorrow: 'Morgen',
			noDate: 'Kein Datum',
			effort: 'Aufwand → Punkte',
			create: 'Aufgabe anlegen'
		},

		historyScreen: {
			emptyTitle: 'Noch nichts erledigt',
			emptyCopy:
				'Hak eine Aufgabe ab und sie landet hier: was es war, wer es gemacht hat und was es wert war.',
			backToHistory: 'Zurück zur Historie',
			emptyStretch: 'In diesem Zeitraum wurde nichts erledigt.',
			showMonth: (month: string) => `${month} anzeigen`
		},

		split: {
			title: 'Wie sich die Aufgaben verteilen',
			subtitle: 'Der Anteil jeder Person an der geplanten Aufgabenlast.',
			empty: 'Leg eine wiederkehrende Aufgabe an, um die Verteilung zu sehen.'
		},

		pointsBoard: {
			title: 'Punkte',
			together: (total: number) => `${total} zusammen`,
			rangeLabel: 'Zeitraum',
			ranges: {
				'30d': '30 Tage',
				'3m': '3 Monate',
				year: 'Jahr',
				all: 'Gesamt'
			},
			you: 'du'
		},

		allCompleted: 'Alle erledigten Aufgaben'
	},

	/* ── Cooking [04] [3d] [7a] ────────────────────────────────────────────── */
	cooking: {
		title: 'Kochen',
		today: (meals: string[]) =>
			meals.length === 0
				? 'Heute nichts geplant'
				: meals.length === 1
					? `Heute: ${meals[0]}`
					: `Heute ${meals.length} Mahlzeiten`,
		cookTime: (minutes: number) => `${minutes} Min.`,
		serves: (servings: number) => `Für ${servings}`,

		weekSwitch: {
			label: 'Welche Woche',
			current: 'Diese Woche',
			next: 'Nächste Woche',
			currentCount: (planned: number) => `Diese Woche · ${planned}`,
			nextCount: (planned: number) => `Nächste Woche · ${planned}`
		},

		slots: {
			breakfast: 'Frühstück',
			lunch: 'Mittagessen',
			dinner: 'Abendessen',
			snack: 'Snack'
		},

		week: {
			cookedBy: (cook: string) => `${cook} kocht`,
			nothingPlanned: 'Nichts geplant',
			dayLabel: (weekday: string, day: string) => `${weekday}, ${day}.`,
			planDay: (weekday: string, day: string) => `Essen für ${weekday}, ${day}. eintragen`,
			today: '(heute)'
		},

		mealMenu: {
			showRecipe: 'Rezept ansehen',
			startCooking: 'Kochmodus starten',
			change: 'Essen ändern',
			addAnother: (weekday: string) => `Noch ein Gericht am ${weekday}`,
			remove: 'Aus dem Plan entfernen'
		},

		library: {
			title: 'Rezeptsammlung',
			browseAll: (count: number) => `Alle ansehen · ${count}`,
			recentlyAdded: 'Zuletzt hinzugefügt',
			addedOn: (date: string) => `am ${date} hinzugefügt`,
			firstTitle: 'Speichere dein erstes Rezept',
			firstSub: 'Danach landet es mit einem Tipp auf jedem Tag der Woche.'
		},

		dayPicker: {
			title: 'Welcher Tag?',
			eyebrow: 'In den Plan',
			free: 'Frei',
			day: (weekday: string, day: string, meal: string) => `${weekday}, ${day}., ${meal}`,
			freeQuiet: 'frei',
			mealList: (names: string[]) => names.join(' · ')
		},

		plan: {
			eyebrow: 'Essen planen',
			searchRecipes: 'Rezepte durchsuchen',
			recipeGroup: 'Rezept',
			quick: 'Nur zeigen',
			forSlot: {
				breakfast: 'Zum Frühstück',
				lunch: 'Zum Mittagessen',
				dinner: 'Zum Abendessen',
				snack: 'Als Snack'
			},
			everythingElse: 'Alles andere',
			quickNone: 'Kein Rezept passt dazu. Tipp einen Chip an, um ihn wegzunehmen.',
			noMatch: 'Kein Rezept mit dem Namen. Lieber etwas Ungespeichertes kochen?',
			moreMatches: (count: number) => `${count} weitere Treffer. Tipp weiter, um einzugrenzen.`,
			mostRecent: (rest: number) => `Deine neuesten. Such nach den anderen ${rest}.`,
			notSaved: 'Etwas kochen, das nicht gespeichert ist',
			notSavedPlaceholder: 'Pizzaabend',
			whichMeal: 'Welche Mahlzeit?',
			alongside: (dishes: string[]) => `Dazu: ${dishes.join(', ')}`,
			cooking: 'Wer kocht?',
			optional: 'optional',
			addIngredients: 'Zutaten auf die Einkaufsliste',
			addIngredientsNote: 'Du wählst gleich aus, welche',
			addTo: (weekday: string) => `Für ${weekday} eintragen`,
			remove: 'Essen entfernen'
		},

		recipes: {
			title: 'Rezepte',
			saved: (count: number) => (count === 1 ? '1 gespeichert' : `${count} gespeichert`),
			back: 'Zurück zur Woche',
			emptyTitle: 'Bau dein Kochbuch auf',
			emptyCopy:
				'Speichere, was ihr oft kocht. Danach landet es mit einem Tipp auf jedem Tag der Woche.',
			emptyCta: 'Rezept hinzufügen'
		},

		tags: {
			label: 'Tags',
			folded: 'Mahlzeit, Art, Ernährung',
			meal: 'Mahlzeit',
			kind: 'Art',
			diet: 'Ernährung',
			free: 'Frei von',
			suggestedMark: (name: string) => `${name}, vorgeschlagen`,
			suggestedFrom: {
				ai: 'Die markierten schlägt die KI vor. Tipp eins an, um es zu ändern.',
				guess: 'Markiert: unsere Vermutung aus den Zutaten.'
			},
			kinds: {
				main: 'Hauptspeise',
				soup: 'Suppe',
				salad: 'Salat',
				side: 'Beilage',
				dessert: 'Nachspeise',
				baking: 'Backen'
			},
			diets: {
				meat: 'Fleisch',
				fish: 'Fisch',
				vegetarian: 'Vegetarisch',
				vegan: 'Vegan'
			},
			freeFrom: {
				gluten: 'Glutenfrei',
				lactose: 'Laktosefrei'
			}
		},

		sort: {
			title: 'Rezepte sortieren',
			back: 'Zurück zu den Rezepten',
			progress: (done: number, total: number) =>
				`${done} von ${total} erledigt · jederzeit aufhören`,
			progressLabel: (done: number, total: number) => `${done} von ${total} Rezepten sortiert`,
			row: (count: number) =>
				count === 1 ? '1 Rezept hat noch keine Tags' : `${count} Rezepte haben noch keine Tags`,
			rowSub: 'In einer Minute sortiert',
			rowCta: 'Sortieren',
			ingredients: (count: number, first: string) =>
				`${count === 1 ? '1 Zutat' : `${count} Zutaten`}: ${first}`,
			skip: 'Überspringen',
			next: 'Weiter',
			ai: 'Tags von der KI vorschlagen lassen',
			aiSub: 'Schickt Namen und Zutaten der noch offenen Rezepte. Du prüfst jedes einzelne.',
			aiBusy: 'Die KI wird gefragt…',
			aiDone: (count: number) =>
				count === 0
					? 'Die KI hatte keine Vorschläge.'
					: count === 1
						? 'Die KI hat für 1 Rezept Tags vorgeschlagen. Prüf sie beim Durchgehen.'
						: `Die KI hat für ${count} Rezepte Tags vorgeschlagen. Prüf jedes beim Durchgehen.`
		},

		filters: {
			search: 'Rezepte oder Zutaten suchen',
			open: 'Filter',
			openCount: (count: number) => `Filter, ${count} aktiv`,
			favourites: 'Favoriten',
			under: (minutes: number) => `Bis ${minutes} Min.`,
			remove: (name: string) => `${name} entfernen`,
			count: (shown: number, total: number) => `${shown} von ${total} Rezepten`,
			clear: 'Zurücksetzen',
			sorts: {
				new: 'Neueste zuerst',
				az: 'A–Z',
				quick: 'Schnellste',
				stale: 'Länger nicht gekocht'
			},
			noneTitle: 'Nichts passt zu allem',
			noneCopy: 'Lass einen Filter weg, um mehr zu sehen:',
			without: (name: string) => `Ohne „${name}“`,
			recipes: (count: number) => (count === 1 ? '1 Rezept' : `${count} Rezepte`),
			noMatch: (query: string) => `Kein Rezept und keine Zutat passt zu „${query}“.`,
			sheet: {
				title: 'Rezepte filtern',
				onlyFavourites: 'Nur Favoriten',
				hearted: (count: number) =>
					count === 1 ? '1 Rezept hat ein Herz' : `${count} Rezepte haben ein Herz`,
				anyOf: 'eins davon',
				allOf: 'alle',
				vegetarianIncludesVegan: 'vegetarisch schließt vegan ein',
				readyIn: 'Fertig in',
				atMost: 'höchstens, in Minuten',
				any: 'Egal',
				sortBy: 'Sortieren nach',
				show: (count: number) => (count === 1 ? '1 Rezept zeigen' : `${count} Rezepte zeigen`),
				nothingFits: 'Nichts passt',
				clearAll: 'Zurücksetzen'
			}
		},

		add: {
			title: 'Rezept hinzufügen',
			link: 'Aus einem Link',
			linkSub: 'Einen Rezept-Link einfügen',
			photo: 'Aus einem Foto',
			photoSub: 'Kochbuch- oder Magazinseite abfotografieren',
			text: 'Text einfügen',
			textSub: 'Den Rezepttext einfügen',
			manual: 'Von Hand eintragen',
			manualSub: 'Selbst eintippen',
			aiTag: 'KI',
			addPhotos: 'Fotos hinzufügen',
			morePhotos: 'Mehr hinzufügen',
			removePhoto: (number: number) => `Foto ${number} entfernen`
		},

		recipe: {
			back: 'Zurück zu den Rezepten',
			options: 'Rezept-Optionen',
			addToPlan: 'In den Plan',
			addToList: 'Auf die Liste',
			ingredients: 'Zutaten',
			cookingFor: 'Für wie viele',
			writtenFor: (count: number) => `notiert für ${count}`,
			steps: 'Schritte',
			cook: 'Kochen',
			noStepsLead: 'Noch keine Schritte notiert. ',
			noStepsLink: 'Trag sie ein',
			noStepsRest: ', dann führt dich der Kochmodus durch.',
			favourite: 'Favorit',
			tags: 'Tags',
			showTagged: (name: string) => `Rezepte mit „${name}“ zeigen`,
			withNote: (line: string, note: string) => `${line}, ${note}`,
			source: (host: string) => `Original auf ${host}`,
			sourceLabel: (host: string) => `Original auf ${host}, öffnet in einem neuen Tab`,
			sharedSource: (url: string) => `Original: ${url}`
		},

		menu: {
			edit: 'Rezept bearbeiten',
			duplicate: 'Duplizieren',
			copySuffix: '(Kopie)',
			share: 'Teilen',
			copy: 'Rezept kopieren',
			copied: 'In die Zwischenablage kopiert',
			delete: 'Rezept löschen',
			deleteConfirm: (name: string) => `${name} löschen?`,
			deleteCopy:
				'Zutaten und Schritte gehen mit. Tage, an denen es schon eingeplant ist, behalten den Namen.',
			keep: 'Doch behalten',
			tidy: 'Mit KI aufräumen',
			tidyHint: 'Saubere Namen, Notizen und Verknüpfungen. Du prüfst es, bevor sich etwas ändert.'
		},

		tidy: {
			note: 'Mit KI aufgeräumt. Es ändert sich nichts, bis du speicherst.',
			empty: 'Dieses Rezept hat keine Zutaten oder Schritte zum Aufräumen.',
			failed: 'Das Aufräumen hat nicht geklappt. Das Rezept ist unverändert.',
			noStorage:
				'Dieser Browser hebt nichts für die Prüfung auf. Versuch es außerhalb eines privaten Fensters.'
		},

		form: {
			new: 'Neues Rezept',
			edit: 'Rezept bearbeiten',
			editTitle: (name: string) => `${name} bearbeiten`,
			photo: 'Rezeptfoto',
			changePhoto: 'Foto ändern',
			addPhoto: 'Foto hinzufügen',
			removePhoto: 'Foto entfernen',
			name: 'Rezeptname',
			namePlaceholder: 'Cremige Pilzpasta',
			time: 'Dauer (Min.)',
			servingsLabel: 'Portionen',
			sourceUrl: 'Link zum Originalrezept',
			sourceUrlPlaceholder: 'https://',
			ingredients: 'Zutaten',
			reorder: (name: string) => `${name} verschieben`,
			addLine: 'Zutat hinzufügen',
			addLineExample: 'Hinzufügen, z. B. „2 EL Olivenöl“',
			addLineTo: (part: string) => `Zutat zu ${part} hinzufügen`,
			addInSheet: 'Zutat ausführlich hinzufügen',
			addInSheetTo: (part: string) => `Zutat zu ${part} ausführlich hinzufügen`,
			steps: 'Schritte',
			stepPlaceholder: 'Die Nudeln bissfest kochen, etwa 9 Min.',
			stepLabel: (index: number) => `Schritt ${index}`,
			addStep: 'Schritt hinzufügen',

			part: {
				add: 'Teil hinzufügen',
				name: 'Name des Teils',
				namePlaceholder: 'Béchamel',
				confirm: 'Hinzufügen',
				rename: (name: string) => `${name} umbenennen`,
				dissolve: 'Teil auflösen',
				dissolveHint: 'Die Überschrift fällt weg, Zutaten und Schritte bleiben.'
			},

			ingredientSheet: {
				eyebrow: 'Zutat',
				newEyebrow: 'Neue Zutat',
				add: 'Hinzufügen',
				name: 'Name',
				nameHint: 'was auf die Liste kommt',
				namePlaceholder: 'Nudeln',
				amount: 'Menge',
				number: 'Zahl',
				numberPlaceholder: '500',
				numberOnly: 'Nur Zahlen, etwa 500, 1,5 oder ½.',
				unitButton: (unit: string) => `Einheit: ${unit}`,
				note: 'Notiz',
				noteHint: 'steht im Rezept',
				notePlaceholder: 'fein gehackt',
				part: 'Teil',
				noPart: 'keiner',
				done: 'Fertig',
				remove: 'Zutat entfernen'
			},

			units: {
				eyebrow: (name: string, number: string) => (number ? `${name} · ${number}` : name),
				title: 'Einheit',
				units: 'Einheiten',
				counted: 'Gezählt in',
				none: 'Ohne Einheit',
				everyday: [
					'Zehe',
					'Bund',
					'Dose',
					'Prise',
					'Scheibe',
					'Becher',
					'Glas',
					'Stange',
					'Zweig',
					'Blatt',
					'Msp.',
					'Würfel'
				],
				addOwn: 'Eigene hinzufügen',
				ownLabel: 'Eigene Einheit',
				ownPlaceholder: 'Kugel',
				ownAdd: 'Hinzufügen',
				ownMark: (word: string) => `${word}, eigene`
			},

			stepRow: {
				ingredients: 'Zutaten',
				ingredientsNone: 'Wörter verknüpfen, die sie nennen',
				timer: 'Timer',
				timerAdd: 'Timer hinzufügen',
				forStep: (index: number) => `für Schritt ${index}`
			},

			stepMenu: {
				label: (index: number) => `Mehr zu Schritt ${index}`,
				up: 'Nach oben',
				down: 'Nach unten',
				toPart: 'In anderen Teil…',
				remove: 'Schritt löschen'
			},

			movePart: {
				title: 'In anderen Teil',
				eyebrow: (index: number) => `Schritt ${index}`,
				steps: (from: number, to: number) =>
					from === to ? `Schritt ${from}` : `Schritte ${from} bis ${to}`,
				none: 'Ohne Teil',
				noneWhere: 'ganz oben, vor den Teilen',
				add: 'Neuer Teil'
			},

			links: {
				eyebrow: (index: number) => `Schritt ${index} · Zutaten`,
				title: 'Tipp auf ein Wort, um es zu verknüpfen',
				showFor: 'Zeigen für',
				people: 'Personen',
				linkTo: (word: string) => `„${word}“ verknüpfen mit`,
				linkedWords: (words: string) => `„${words}“`,
				linked: 'In diesem Schritt verknüpft',
				nothing: 'Noch nichts verknüpft. Tipp auf ein Wort im Text.',
				linkedTo: (ingredient: string) => `verknüpft mit ${ingredient}`,
				gone: 'steht nicht mehr im Text',
				remove: (words: string) => `Verknüpfung von ${words} entfernen`,
				follows: (amount: string) => `${amount} · passt sich der Personenzahl an`,
				of: (amount: string, total: string) => `${amount} von ${total}`,
				stays: (amount: string) => `${amount} bleibt, wie es dasteht`,
				amountTo: (amount: string) => `„${amount}“ gehört zu`,
				twice: (amount: string) =>
					`„${amount}“ steht mehrmals in diesem Schritt. Verknüpf das Wort der Zutat neben der gemeinten Menge.`,
				help: 'Unterstrichen ist, was der Kochmodus unterstreicht, und seine Mengen passen sich der Personenzahl an. Tipp auf eine Menge, um zu sagen, zu welcher Zutat sie gehört.',
				unnamed: 'Verwendet, ohne genannt zu werden',
				addIngredient: 'Zutat hinzufügen',
				pickIngredient: 'Welche Zutat?',
				done: 'Fertig',
				back: 'Zurück'
			},

			timerChip: (name: string, duration: string) => `${name} · ${duration}`,
			timerSheet: {
				title: 'Timer für den Schritt',
				eyebrow: (index: number) => `Schritt ${index}`,
				subtitle: 'Der Kochmodus bietet ihn bei diesem Schritt an, unter diesem Namen.',
				save: 'Timer speichern',
				remove: 'Timer entfernen'
			},
			saveRecipe: 'Rezept speichern'
		},

		pick: {
			eyebrow: 'Auf die Einkaufsliste',
			subtitle: 'Hak ab, was ihr noch braucht.',
			chosen: (count: number, total: number) => `${count} von ${total} ausgewählt`,
			all: 'Alle auswählen',
			none: 'Keine auswählen',
			have: (amount: string) => (amount ? `Steht schon drauf · ${amount}` : 'Steht schon drauf'),
			merge: (amount: string) => `Steht schon drauf, wird ${amount}`,
			staple: 'Habt ihr sonst immer da',
			parts: (parts: string[]) => parts.join(' · '),
			submit: (count: number) =>
				count === 1 ? '1 auf die Liste' : `${count} auf die Liste setzen`,
			nothing: 'Nichts ausgewählt'
		},

		shoppingResult: {
			added: (count: number) =>
				count === 1 ? '1 Zutat auf der Einkaufsliste' : `${count} Zutaten auf der Einkaufsliste`,
			toppedUp: (count: number) =>
				count === 1 ? '1 Menge auf der Liste erhöht' : `${count} Mengen auf der Liste erhöht`,
			nothing: 'Alles steht schon auf der Liste',
			merged: (count: number) => (count === 1 ? '1 Menge erhöht' : `bei ${count} die Menge erhöht`),
			skipped: (count: number) =>
				count === 1 ? '1 stand schon drauf' : `${count} standen schon drauf`,
			openList: 'Liste öffnen'
		},

		cook: {
			title: (recipe: string) => `Kochen · ${recipe}`,
			setTimer: 'Timer stellen',
			close: 'Kochmodus schließen',
			step: (index: number, total: number) => `Schritt ${index} von ${total}`,
			stepPart: (part: string) => ` · ${part}`,
			startTimer: 'Timer stellen',
			startParsedTimer: (duration: string) => `${duration}-Timer starten`,
			startNamedTimer: (name: string, duration: string) => `${name} · ${duration} starten`,
			ingredients: 'Zutaten',
			tabStep: 'Schritt',
			tabsLabel: 'Schritt oder Zutaten',
			forThisStep: 'Für diesen Schritt',
			otherIngredients: 'Restliche Zutaten',
			titleFor: (recipe: string, servings: number) => `${recipe} · für ${servings}`,
			readyEyebrow: 'Bevor es losgeht',
			readyTitle: 'Alles bereitlegen',
			startCooking: 'Los geht’s',
			backToStep: (step: number) => `Zurück zu Schritt ${step}`,
			peekToReady: 'Zurück zum Bereitlegen',
			previous: 'Vorheriger Schritt',
			next: 'Nächster Schritt',
			finish: 'Fertig',
			eyebrow: 'Kochmodus',
			noSteps:
				'Für dieses Rezept sind noch keine Schritte notiert. Trag sie ein, dann führt dich der Kochmodus durch.',
			addSteps: 'Schritte eintragen',

			peekShare: (amount: string) => `von ${amount}`,
			stepAmount: (amount: string) => `, ${amount}, `,
			scaledFrom: (written: string) => ` (im Rezept: ${written})`,

			timerTitle: 'Timer stellen',
			timerSubtitle:
				'Er klingelt, solange die App offen ist. Bei gesperrtem Handy kommt eine Benachrichtigung.',
			minutes: 'Minuten',
			startMinutes: (minutes: number) => `${minutes}-Minuten-Timer starten`,

			warning: {
				title: 'Dein Timer läuft',
				subtitle: 'Lass die App am besten offen, dann klingelt er am zuverlässigsten.',
				rings: 'Klingelt normalerweise',
				silent: 'Kann stumm bleiben',
				cases: {
					open: 'Die App ist offen',
					locked: 'Das Handy ist gesperrt',
					otherApp: 'Du bist in einer anderen App',
					media: 'Musik oder ein Video läuft',
					closed: 'Die App ist geschlossen'
				},
				notified: 'Dann kommt vielleicht nur die Benachrichtigung.',
				tip: 'Wenn es darauf ankommt, stell zusätzlich einen Timer.',
				never: 'Nicht mehr anzeigen',
				understood: 'Verstanden'
			},

			timerLabel: (label: string, state: string) => `${label}: ${state}`,
			timerOver: (over: string) => `seit ${over} fertig`,
			timerLeft: (remaining: string, total: string) => `${remaining} von ${total} übrig`,
			timerMeta: (label: string, total: string, paused: boolean) =>
				paused ? `${label} · ${total} · pausiert` : `${label} · ${total}`,
			dismiss: 'Stopp',
			/** Under the timer's name on the phone's media player (→ DECISIONS #252). */
			trackRingsAt: (time: string) => `klingelt um ${time}`,
			resume: 'Weiter',
			pause: 'Pause',
			addMinute: '+1:00',
			cancel: 'Abbrechen',
			paused: '(pausiert)',
			barDone: (label: string) => `${label} ist fertig`,
			barRunning: (label: string, remaining: string) => `${label}, noch ${remaining}`,
			barBackTo: (step: number) => `, zurück zu Schritt ${step}`,
			defaultTimer: 'Timer',
			timerForStep: (step: number) => `Schritt ${step}`,
			timerName: 'Wofür?',
			timerCancelOne: (label: string) => `${label} abbrechen`,
			timerCapped: (max: number) =>
				`${max} Timer gleichzeitig sind das Maximum. Stopp zuerst einen.`,
			offline: 'Offline: der klingelt nur, solange die App offen ist.',
			timerFailed: 'Der Timer ließ sich nicht starten.'
		},

		dock: {
			running: (label: string, remaining: string) => `${label}, noch ${remaining}`,
			done: (label: string) => `${label} ist fertig`,
			backTo: ', zurück zum Kochen',
			more: (count: number) => `+${count}`,
			/** „weiterer“/„weitere“: im Deutschen entscheidet die Zahl über die Endung. */
			andMore: (count: number) =>
				count === 1 ? ' und 1 weiterer Timer' : ` und ${count} weitere Timer`,
			dismiss: (label: string) => `${label} stoppen`
		},

		import: {
			title: 'Rezept importieren',
			subtitle: 'Aus einem Link',
			back: 'Zurück zu den Rezepten',
			intro:
				'Füg einen Link zu einem Rezept ein. Wir tragen Name, Foto, Zutaten und Schritte zum Prüfen ein.',
			urlLabel: 'Rezept-Link',
			urlPlaceholder: 'https://…',
			fetch: 'Rezept holen',
			fetching: 'Wird geholt…',
			manualLead: 'Kein Link? ',
			manualLink: 'Von Hand eintragen',
			manualRest: '.',

			error: {
				invalidUrl: 'Das sieht nicht nach einer Web-Adresse aus. Füg den Link zum Rezept ein.',
				blocked: 'Dieser Link lässt sich von hier nicht öffnen. Nimm die öffentliche Web-Adresse.',
				unreachable: 'Die Seite war nicht erreichbar. Prüf den Link und deine Verbindung.',
				refused:
					'Diese Seite lässt Apps ihre Rezepte nicht lesen. Öffne sie im Browser und kopier das Rezept von dort.',
				notHtml:
					'Dieser Link ist keine Webseite. Füg die Rezeptseite ein, keine Datei und kein Bild.',
				tooLarge: 'Die Seite ist zu groß zum Einlesen. Versuch einen direkten Link zum Rezept.',
				noRecipe: 'Auf der Seite wurde kein Rezept gefunden.',
				tooMany: 'Das sind viele Importe auf einmal. Versuch es in einer Stunde wieder.'
			},

			ai: {
				note: 'Mit KI erstellt. Vor dem Speichern kurz prüfen.',
				adapted: (instructions: string) => `Angepasst: „${instructions}“.`,
				withoutAi: (reason: string) => `Ohne KI importiert: ${reason}`,
				instructionsToggle: 'Anweisungen für die KI hinzufügen',
				instructionsLabel: 'Anweisungen für die KI',
				instructionsPlaceholder: 'z. B. mit Tofu statt Fleisch, für 2 Personen',
				instructionsHousehold: (instructions: string) => `Gilt immer: „${instructions}“`,
				extracting: 'Wird ausgelesen…',
				loading: [
					'Rezept wird gelesen…',
					'Zutaten werden abgemessen…',
					'Lass es köcheln…',
					'Wird angerichtet…'
				],
				pasteLabel: 'Rezepttext',
				pastePlaceholder: 'Füg das ganze Rezept ein, Zutaten und Schritte.',
				pasteSubmit: 'Rezept auslesen',
				photoHint: 'Bis zu 3 Fotos einer Kochbuch- oder Magazinseite.',
				photoSubmit: 'Aus Fotos auslesen',
				hintLead: 'Keine Rezeptdaten auf der Seite. ',
				hintLink: 'KI-Funktionen einrichten',
				hintRest: ', um es trotzdem auszulesen.',
				setupCopy:
					'Die KI-Funktionen sind noch nicht eingerichtet. Füg einen Schlüssel von Gemini, ChatGPT, Claude oder OpenRouter hinzu, um Rezepte aus Fotos und eingefügtem Text zu lesen.',
				setupCta: 'KI-Funktionen einrichten',
				usedBackup: (backup: string, main: string) =>
					`${main} konnte nicht antworten, darum hat dein Ersatz (${backup}) übernommen.`,
				error: {
					noRecipe:
						'Darin war kein Rezept zu finden. Versuch klarere Fotos oder vollständigeren Text.',
					noPhotos: 'Füg mindestens ein Foto des Rezepts hinzu.'
				}
			},

			review: {
				title: 'Rezept prüfen',
				discard: 'Verwerfen',
				count: (count: number) => (count === 1 ? '1 Sache zu prüfen' : `${count} Sachen zu prüfen`),
				allChecked: 'Alles geprüft',
				ready: 'Bereit zum Speichern.',
				auto: (from: ImportSource) =>
					from === 'recipe' ? 'Automatisch aufgeräumt' : 'Automatisch importiert',
				autoLine: (from: ImportSource) =>
					from === 'recipe'
						? 'Prüf kurz, ob alles stimmt.'
						: 'Prüf kurz, ob alles richtig erkannt wurde.',
				showFirst: 'Zur ersten offenen Frage',
				recipe: 'Rezept',
				ingredients: 'Zutaten',
				steps: 'Schritte',
				also: 'Außerdem',
				editEverything: 'Alles bearbeiten',
				editStep: (number: number) => `Schritt ${number} bearbeiten`,
				editBasics: 'Name, Zeit und Portionen bearbeiten',
				pageName: (from: ImportSource, name: string) =>
					({
						page: `Auf der Seite: „${name}“`,
						text: `In deinem Text: „${name}“`,
						photo: `Auf den Fotos: „${name}“`,
						recipe: `Bisher: „${name}“`
					})[from],
				usePageName: 'Den nehmen',
				checked: 'Geprüft',

				choice: (from: ImportSource, name: string, alternative: string) =>
					`${NAMES[from]} ${name} oder ${alternative}. Was nimmst du?`,
				amountDiffers: (from: ImportSource, page: string, answer: string) =>
					`${SAYS[from]} „${page}“. Die KI hat ${answer} gelesen.`,
				keepAmount: (amount: string) => `${amount} lassen`,
				useAmount: (amount: string) => `${amount} nehmen`,
				noAmount: 'keine Menge',
				nameDiffers: (from: ImportSource, page: string) => `${SAYS[from]} „${page}“.`,
				lineAdded: (from: ImportSource, page: string) =>
					`Steht auch ${IN[from]}: „${page}“. Die KI hatte es ausgelassen.`,
				reworded: (from: ImportSource, page: string) => `${SAYS[from]}: „${page}“`,
				rewordedUnknown: (from: ImportSource) => `Dieser Schritt steht so nicht ${IN[from]}.`,
				usePageText: (from: ImportSource) =>
					({
						page: 'Text der Seite nehmen',
						text: 'Deinen Text nehmen',
						photo: 'Text von den Fotos nehmen',
						recipe: 'Gespeicherten Text nehmen'
					})[from],
				newUnit: (word: string) => `Neue Einheit: ${word}. Hinzufügen?`,
				addUnit: 'Hinzufügen',
				keepInNote: 'In der Notiz lassen',
				servingsQuestion: 'Für wie viele Personen?',
				servingsPage: (from: ImportSource, page: string) =>
					`${SAYS[from]} „${page}“. Alle Mengen rechnen mit dieser Zahl.`,
				servingsWhy: 'Alle Mengen rechnen mit dieser Zahl.',
				servingsKeep: (count: number) => `${count} lassen`,
				noSteps: (from: ImportSource) =>
					({
						page: 'Die Seite hat keine Zubereitung.',
						text: 'Dein Text hat keine Zubereitung.',
						photo: 'Auf den Fotos ist keine Zubereitung.',
						recipe: 'Das Rezept hat keine Schritte.'
					})[from],
				addSteps: 'Schritte dazuschreiben',
				saveWithout: 'Ohne speichern',
				sharesExceed: (name: string) =>
					`Die Schritte brauchen mehr ${name}, als das Rezept angibt.`,
				keep: 'Lassen',
				edit: 'Bearbeiten',
				remove: 'Entfernen',

				leftOut: 'Aus den Schritten ausgelassen',
				leftOutCount: (count: number) => (count === 1 ? '1 Satz' : `${count} Sätze`),
				putBack: 'Zurückholen',
				leftOutLine: 'Die KI hat das weggelassen. Beim Speichern fällt es weg.',
				leaveOut: 'Weglassen',
				leftOutRemoved: 'Fällt beim Speichern weg.',
				notes: 'Hinweise vom Import',
				noteCount: (count: number) => (count === 1 ? '1 Hinweis' : `${count} Hinweise`),
				converted: (name: string) => `${name}: in metrische Einheiten umgerechnet.`,
				unused: (name: string) => `${name}: kein Schritt verwendet es.`,

				stepSheet: (number: number) => `Schritt ${number}`,
				stepText: 'Text',
				removeStep: 'Schritt entfernen',
				done: 'Fertig',
				walk: 'Durchgehen',
				walkLabel: 'Schritte einzeln durchgehen',
				next: 'Weiter',
				basics: 'Rezept',
				name: 'Name',
				time: 'Zeit in Minuten',
				servings: 'Portionen',

				gone: 'Dieser Import ist nicht mehr da.',
				goneHint:
					'Er wurde gespeichert, verworfen oder in einem anderen Tab geöffnet. Importier ihn noch einmal.',
				again: 'Noch einmal importieren',
				tidyGone: 'Dieses Aufräumen ist nicht mehr da.',
				tidyGoneHint:
					'Es wurde gespeichert, verworfen oder in einem anderen Tab geöffnet. Das Rezept ist unverändert.',
				backToRecipe: 'Zurück zum Rezept'
			}
		}
	},

	/* ── Expenses [9a]–[9g] (→ SPEC §11) ───────────────────────────────────── */
	expenses: {
		title: 'Ausgaben',
		thisMonth: (minor: number, currency: string) =>
			minor > 0
				? `${formatMoney(minor, currency, INTL_LOCALE[L])} diesen Monat`
				: 'Diesen Monat noch nichts',
		menu: {
			label: 'Mehr',
			allActivity: 'Alle Einträge',
			settings: 'Einstellungen für Ausgaben',
			recurring: (count: number) => (count > 0 ? `Wiederkehrend (${count})` : 'Wiederkehrend')
		},
		money: (minor: number, currency: string) => formatMoney(minor, currency, INTL_LOCALE[L]),
		/** The currency's mark beside the amount field [9b]. */
		symbol: (currency: string) => currencySymbol(currency, INTL_LOCALE[L]),
		/** …and which side of it: after for "12,50 €", before for "€ 12,50". */
		symbolAfter: (currency: string) => currencyAfter(currency, INTL_LOCALE[L]),
		/** Whether amounts are typed back as "24,50" rather than "24.50". */
		decimalComma: true,

		balance: {
			owedBy: (names: string[], amount: string): RichText => [
				{ text: `${people(names, true)} ${names.length === 1 ? 'schuldet' : 'schulden'} dir ` },
				{ text: amount, strong: true }
			],
			youOwe: (names: string[], amount: string): RichText => [
				{ text: `Du schuldest ${people(names, false)} ` },
				{ text: amount, strong: true }
			],
			between: (from: string, to: string, amount: string, also: boolean): RichText => [
				{ text: `${from} schuldet ${also ? 'außerdem ' : ''}${to} ` },
				{ text: amount, strong: true }
			],
			settled: 'Alles ausgeglichen',
			settledDetail: 'Niemand schuldet jemandem etwas.',
			markPaid: 'Als bezahlt markieren',
			remind: 'Erinnern',
			remindEveryone: 'Alle erinnern',
			reminded: 'Erinnert',
			remindOff: (name: string | null) =>
				name
					? `${name} hat Benachrichtigungen zu Ausgaben nicht eingeschaltet.`
					: 'Niemand in deinem Haushalt hat Benachrichtigungen zu Ausgaben eingeschaltet.',
			remindLabel: (name: string) => `${name} erinnern`,
			settleUp: 'Begleichen',
			showMore: (count: number) => `${count} weitere anzeigen`,
			showLess: 'Weniger anzeigen',
			/** The button, read out with the line it settles. */
			settleLabel: (action: string, line: string) => `${action}: ${line}`,
			lineLabel: (from: string | null, to: string | null, amount: string) =>
				from === null
					? `Du zahlst ${to} ${amount}`
					: to === null
						? `${from} zahlt dir ${amount}`
						: `${from} zahlt ${to} ${amount}`
		},

		recent: 'Zuletzt',
		allActivity: 'Alle Einträge',
		add: 'Ausgabe hinzufügen',

		row: {
			paid: (who: string | null, amount: string) =>
				who === null ? `Du hast ${amount} bezahlt` : `${who} hat ${amount} bezahlt`,
			paidOn: (who: string | null, amount: string, day: string) =>
				who === null
					? `Du hast ${amount} bezahlt · ${day}`
					: `${who} hat ${amount} bezahlt · ${day}`,
			lent: 'ausgelegt',
			borrowed: 'dein Anteil',
			notInvolved: 'nicht beteiligt',
			justYou: 'nur du',
			payment: (from: string | null, to: string | null, amount: string) =>
				from === null
					? `Du hast ${to} ${amount} gezahlt`
					: `${from} hat ${to ?? 'dir'} ${amount} gezahlt`,
			paymentMeta: (when: string) => `Zahlung · ${when}`,
			paymentPlain: 'Zahlung',
			repeats: 'Wiederholt sich'
		},

		empty: {
			title: 'Noch nichts zu teilen',
			copy: 'Trag den Wocheneinkauf ein, die Miete, die Pizza. Haushaltsheld rechnet mit.',
			add: 'Ausgabe eintragen'
		},

		form: {
			new: 'Ausgabe hinzufügen',
			edit: 'Ausgabe bearbeiten',
			amount: 'Betrag',
			whatFor: 'Wofür?',
			sentence: (you: boolean): SentencePart[] => [
				{ field: 'payer' },
				you ? 'hast' : 'hat',
				{ field: 'amount' },
				'für',
				{ field: 'what' },
				'bezahlt'
			],
			payerYou: 'Du',
			whatPlaceholder: 'was?',
			suggestions: 'Frühere Ausgaben',
			category: 'Kategorie',
			paidBy: 'Bezahlt von',
			split: 'Aufteilung',
			date: 'Datum',
			today: 'Heute',
			save: 'Speichern',
			delete: 'Ausgabe löschen',
			repeats: 'Wiederholen',
			never: 'Nie',
			repeat: (unit: RepeatUnit, interval: number) => {
				if (interval === 1) {
					return unit === 'week' ? 'Wöchentlich' : unit === 'month' ? 'Monatlich' : 'Jährlich';
				}
				if (unit === 'month' && interval === 3) return 'Vierteljährlich';
				const plural = unit === 'week' ? 'Wochen' : unit === 'month' ? 'Monate' : 'Jahre';
				return `Alle ${interval} ${plural}`;
			},
			repeatCustom: 'Eigener Rhythmus…',
			every: 'Alle',
			unit: 'Einheit',
			units: (unit: RepeatUnit, count: number) =>
				unit === 'week'
					? count === 1
						? 'Woche'
						: 'Wochen'
					: unit === 'month'
						? count === 1
							? 'Monat'
							: 'Monate'
						: count === 1
							? 'Jahr'
							: 'Jahre',
			editSeries: 'Serie bearbeiten',
			nextOne: 'Nächstes Mal'
		},

		summary: {
			everyone: 'alle',
			people: (count: number) => (count === 1 ? '1 Person' : `${count} Personen`),
			equal: (who: string, each: string) => `Gleich · ${who} · je\u00a0${each}`,
			amounts: (who: string) => `Beträge · ${who}`,
			parts: (parts: { name: string; value: string }[]) =>
				parts.map(({ name, value }) => `${name} ${value}`).join(' · '),
			percent: (parts: string) => `Nach % · ${parts}`,
			shares: (parts: string) => `Nach Anteilen · ${parts}`,
			invalid: 'Geht noch nicht auf'
		},

		split: {
			title: 'Aufteilung',
			defaultTitle: 'Standard-Aufteilung',
			subtitle: (amount: string, what: string) => (what ? `${amount} · ${what}` : amount),
			mode: 'Wie aufteilen',
			modes: {
				equal: 'Gleich',
				amounts: 'Beträge',
				percent: '%',
				shares: 'Anteile'
			},
			paid: 'bezahlt',
			notIn: 'nicht dabei',
			include: (name: string) => `${name} ist dabei`,
			input: (name: string) => `Teil von ${name}`,
			left: (amount: string) => `${amount} noch offen`,
			over: (amount: string) => `${amount} zu viel`,
			ofTotal: (sum: string, total: string) => `${sum} von ${total}`,
			addsUp: 'Geht auf',
			percentOk: 'Ergibt 100 %',
			percentLeft: (percent: string) => `${percent} % noch offen`,
			percentOver: (percent: string) => `${percent} % zu viel`,
			sharesTotal: (count: number) =>
				count === 1 ? '1 Anteil insgesamt' : `${count} Anteile insgesamt`,
			nobody: 'Wähl mindestens eine Person.',
			done: 'Fertig',
			makeDefault: 'Als Standard für den Haushalt',
			defaultSaved: (parts: string) => `Neue Ausgaben starten mit ${parts}.`,
			defaultEqual: 'Neue Ausgaben werden gleich auf alle aufgeteilt.',
			notInDefault: (name: string) => `${name} ist nicht Teil der Standard-Aufteilung.`
		},

		settle: {
			title: 'Ausgleichen',
			edit: 'Zahlung bearbeiten',
			from: 'Von',
			to: 'An',
			me: (name: string) => `${name} (du)`,
			owes: (from: string | null, to: string | null, amount: string) =>
				`${from === null ? `Du schuldest ${to}` : `${from} schuldet ${to ?? 'dir'}`} ${amount} · für eine Teilzahlung einfach weniger eintragen`,
			record: 'Zahlung eintragen',
			delete: 'Zahlung löschen'
		},

		detail: {
			back: 'Zurück zu den Ausgaben',
			edit: 'Bearbeiten',
			payment: 'Zahlung',
			meta: (category: string, date: string) => `${category} · ${date}`,
			/** "Monday, Oct 26" — the weekday and the date, joined the language's way. */
			dateLine: (weekday: string, date: string) => `${weekday}, ${date}`,
			/** "Added by Lukas · Oct 26, 19:00" — a day and a clock time. */
			stamp: (day: string, time: string) => `${day}, ${time}`,
			paidBy: 'Bezahlt von',
			shares: (how: string) => `Anteile · ${how}`,
			how: {
				equal: 'gleich aufgeteilt',
				amounts: 'nach Beträgen',
				percent: 'nach %',
				shares: 'nach Anteilen'
			},
			you: 'du',
			formerMember: 'Ehemaliges Mitglied',
			owesFor: (who: string | null, payer: string | null, amount: string) =>
				who === null
					? `du schuldest ${payer} dafür ${amount}`
					: `schuldet ${payer ?? 'dir'} dafür ${amount}`,
			added: (who: string, when: string) => `Eingetragen von ${who} · ${when}`,
			edited: (who: string, when: string) => `Bearbeitet von ${who} · ${when}`,
			someone: 'jemandem',
			repeats: (cadence: string) =>
				`Wiederholt sich ${cadence.charAt(0).toLowerCase()}${cadence.slice(1)}`,
			editSeries: 'Serie bearbeiten'
		},

		recurring: {
			title: 'Wiederkehrend',
			back: 'Zurück zu den Ausgaben',
			intro:
				'Jede wird an ihrem Tag um 6:00 als normale Ausgabe eingetragen. Änderungen hier gelten nur für die kommenden.',
			schedule: (cadence: string, next: string) => `${cadence} · als Nächstes ${next}`,
			summary: (amount: string, rule: string, pays: string) => `${amount} · ${rule} · ${pays}`,
			rule: {
				week: (weekday: string, interval: number) =>
					interval === 1 ? `Jeden ${weekday}` : `Alle ${interval} Wochen am ${weekday}`,
				month: (day: number, interval: number) =>
					interval === 1
						? `Monatlich am ${day}.`
						: interval === 3
							? `Vierteljährlich am ${day}.`
							: `Alle ${interval} Monate am ${day}.`,
				year: (date: string, interval: number) =>
					interval === 1 ? `Jährlich am ${date}` : `Alle ${interval} Jahre am ${date}`
			},
			pays: (who: string | null) => (who === null ? 'du zahlst' : `${who} zahlt`),
			nextOne: 'Nächstes Mal',
			editSeries: 'Serie bearbeiten',
			editSeriesDetail: 'Nur die kommenden',
			stop: 'Nicht mehr wiederholen',
			stopDetail: (count: number) =>
				count === 0
					? 'Bisher wurde noch keine eingetragen'
					: count === 1
						? 'Die eine schon eingetragene bleibt, wie sie ist'
						: `Die ${count} schon eingetragenen bleiben, wie sie sind`,
			empty: 'Noch nichts Wiederkehrendes',
			emptyCopy:
				'Miete, Abos, Internet: Leg eine Ausgabe an und wähl bei „Wiederholen“, wie oft. Dann trägt sie sich von selbst ein.'
		},

		history: {
			title: 'Alle Einträge',
			back: 'Zurück zu den Ausgaben',
			search: 'Beschreibung suchen',
			filters: 'Filter',
			allFilters: 'Alle Filter',
			clearAll: 'Zurücksetzen',
			clear: (filter: string) => `${filter} entfernen`,
			time: 'Zeitraum',
			ranges: {
				all: 'Gesamter Zeitraum',
				thisMonth: 'Dieser Monat',
				lastMonth: 'Letzter Monat',
				last3Months: 'Letzte 3 Monate',
				thisYear: 'Dieses Jahr',
				custom: 'Zeitraum wählen'
			},
			rangeHint: (covers: string | null, byDay: boolean) =>
				covers
					? `${covers} · ${byDay ? 'nach Tag gruppiert' : 'nach Monat gruppiert'}`
					: byDay
						? 'Nach Tag gruppiert'
						: 'Nach Monat gruppiert',
			customRange: (from: string | null, to: string | null) =>
				from && to ? `${from} – ${to}` : from ? `Ab ${from}` : `Bis ${to}`,
			from: 'Von',
			to: 'Bis',
			apply: 'Übernehmen',
			paidBy: 'Bezahlt von',
			anyPayer: 'Alle Personen',
			you: 'Du',
			paidByChip: (name: string | null) => (name ? `Von ${name} bezahlt` : 'Von dir bezahlt'),
			category: 'Kategorie',
			allCategories: 'Alle Kategorien',
			paymentsCategory: 'Zahlungen',
			categoryChip: (first: string, more: number) => (more > 0 ? `${first} +${more}` : first),
			entries: (count: number) => (count === 1 ? '1 Eintrag' : `${count} Einträge`),
			expenses: (count: number) => (count === 1 ? '1 Ausgabe' : `${count} Ausgaben`),
			payments: (count: number) => (count === 1 ? '1 Zahlung' : `${count} Zahlungen`),
			show: (counted: string) => `${counted} anzeigen`,
			spent: (amount: string) => `${amount} ausgegeben`,
			loadMore: (count: number) => `${count} weitere anzeigen`,
			empty: 'Nichts gefunden',
			emptyCopy: 'Versuch ein anderes Wort oder weniger Filter.'
		},

		categories: {
			groceries: 'Lebensmittel',
			household: 'Haushalt',
			bills: 'Miete & Rechnungen',
			eatingOut: 'Auswärts essen',
			transport: 'Unterwegs',
			leisure: 'Freizeit',
			travel: 'Reisen',
			other: 'Sonstiges'
		},

		undo: {
			deleted: (what: string): RichText => [{ text: what, strong: true }, { text: ' gelöscht' }],
			payment: 'Zahlung',
			action: 'Rückgängig'
		},

		settings: {
			row: 'Ausgaben',
			title: 'Ausgaben',
			currency: 'Währung',
			currencyLocked: 'Lässt sich nicht mehr ändern, sobald es Ausgaben gibt.',
			ownerOnly: 'Nur der Eigentümer kann die Währung ändern.',
			defaultSplit: 'Standard-Aufteilung',
			equalEveryone: 'Gleich auf alle'
		},

		guests: {
			tag: 'Gast',
			add: 'Gast hinzufügen',
			someoneElse: 'Jemand anderes…',
			addTitle: 'Gast hinzufügen',
			addSubtitle: 'Jemand außerhalb des Haushalts, der sich Kosten mit euch teilt.',
			name: 'Name',
			addCaption: 'Kein Konto nötig. Einen Link zum Anteil könnt ihr danach schicken.',
			addNamed: (name: string) => (name ? `${name} hinzufügen` : 'Hinzufügen'),
			group: 'Gäste',
			groupCaption:
				'Leute außerhalb des Haushalts, die sich Kosten mit euch teilen, etwa ein Freund auf Reisen.',
			standing: (balanceMinor: number, amount: string) =>
				balanceMinor < 0
					? `Schuldet ${amount}`
					: balanceMinor > 0
						? `Bekommt ${amount}`
						: 'Ausgeglichen',
			subtitle: (balanceMinor: number, amount: string) =>
				balanceMinor < 0
					? `Gast · schuldet ${amount}`
					: balanceMinor > 0
						? `Gast · bekommt ${amount}`
						: 'Gast · ausgeglichen',
			open: 'Gast: Seite öffnen',
			page: (name: string) => `Seite von ${name}`,
			saveName: 'Namen speichern',
			includeInNew: 'Bei neuen Ausgaben dabei',
			includeInNewDetail: 'Wird automatisch zu jeder neuen Ausgabe hinzugefügt.',
			includeOnlyEqual: 'Nur wenn die Standard-Aufteilung „Gleich“ ist',
			remove: 'Gast entfernen',
			removeWhenSettled: (name: string) => `Möglich, sobald mit ${name} alles ausgeglichen ist.`,
			removeConfirm: (name: string) => `${name} entfernen?`,
			removeCopy:
				'Der Gast verschwindet aus allen Auswahllisten, sein Link funktioniert nicht mehr. Sein Name bleibt bei den Ausgaben, an denen er beteiligt war. Fügt ihr ihn wieder hinzu, ist er ein neuer Gast.',
			link: {
				about: 'Zeigt den Stand und die Ausgaben, an denen der Gast beteiligt ist.',
				share: 'Link teilen',
				copy: 'Kopieren',
				copied: 'Link kopiert',
				failed: 'Der Link konnte nicht geladen werden. Prüf die Verbindung und versuch es nochmal.',
				retry: 'Nochmal versuchen',
				manual: 'Hier ist der Link zum Kopieren:',
				shareText: 'Das haben wir geteilt:',
				renew: 'Neuen Link erstellen',
				renewConfirm: 'Neuen Link erstellen?',
				renewCopy: 'Der alte Link funktioniert dann nicht mehr.',
				renewed: 'Neuer Link erstellt'
			}
		},

		guestPage: {
			title: (name: string) => `Hallo ${name}`,
			sharedWith: (names: string[]) => `Geteilt mit ${list(names)}`,
			youOwe: (name: string, amount: string): RichText => [
				{ text: `Du schuldest ${name} ` },
				{ text: amount, strong: true }
			],
			owesYou: (name: string, amount: string): RichText => [
				{ text: `${name} schuldet dir ` },
				{ text: amount, strong: true }
			],
			payHint: (names: string[]) =>
				`Zahl direkt an ${list(names)}. Sobald es als bezahlt eingetragen ist, zeigt es diese Seite.`,
			owedHint: 'Sobald es als bezahlt eingetragen ist, zeigt es diese Seite.',
			settled: 'Alles ausgeglichen',
			settledDetail: 'Nichts mehr zu zahlen.',
			shared: 'Was ihr geteilt habt',
			paid: (day: string, who: string | null, amount: string) =>
				who === null
					? `${day} · du hast ${amount} bezahlt`
					: `${day} · ${who} hat ${amount} bezahlt`,
			yourShare: 'dein Anteil',
			payment: (from: string | null, to: string | null, amount: string) =>
				from === null
					? `Du hast ${to ?? ''} ${amount} gezahlt`
					: `${from} hat ${to === null ? 'dir' : to} ${amount} gezahlt`,
			totalPaid: 'Du hast bezahlt',
			totalShare: 'Dein Anteil',
			empty: 'Noch nichts geteilt.',
			foot: (names: string[]) =>
				`Schreibgeschützt. ${list(names)} ${names.length === 1 ? 'verwaltet' : 'verwalten'} diese Abrechnung mit Haushaltsheld.`,
			getApp: {
				title: 'Haushaltsheld für deinen Haushalt',
				detail: 'Einkauf, Kochen, Aufgaben und geteilte Kosten in einer App.',
				action: 'App holen',
				dismiss: 'Ausblenden'
			},
			deadTitle: 'Dieser Link funktioniert nicht mehr',
			deadCopy: 'Frag die Person, die ihn dir geschickt hat, nach einem neuen.',
			brokenTitle: 'Diese Seite kann gerade nicht angezeigt werden',
			brokenCopy: 'Versuch es in einer Weile noch einmal.'
		},

		home: {
			owed: (amount: string, from: string): RichText => [
				{ text: 'Du bekommst ' },
				{ text: amount, strong: true },
				{ text: ` · ${from}` }
			],
			owe: (to: string, amount: string): RichText => [
				{ text: `Du schuldest ${to} ` },
				{ text: amount, strong: true }
			]
		},

		leaveSeries: (names: string[]) =>
			`${few(names)} ${names.length === 1 ? 'wiederholt' : 'wiederholen'} sich dann nicht mehr.`,

		leaveBalance: (who: string | null, owes: boolean, amount: string) =>
			who === null
				? owes
					? `Du schuldest noch ${amount}. Vorher ausgleichen?`
					: `Du bekommst noch ${amount}. Vorher ausgleichen?`
				: owes
					? `${who} schuldet noch ${amount}. Vorher ausgleichen?`
					: `${who} bekommt noch ${amount}. Vorher ausgleichen?`,

		errors: {
			amount: 'Gib einen Betrag über 0 ein.',
			description: 'Schreib dazu, wofür.',
			date: 'Das Datum darf nicht in der Zukunft liegen.',
			person: 'Jemand hier gehört nicht zum Haushalt.',
			split: 'Die Aufteilung geht nicht auf.',
			samePerson: 'Wähl zwei verschiedene Personen.',
			notFound: 'Diese Ausgabe gibt es nicht mehr.',
			currency: 'Wähl eine der angebotenen Währungen.',
			currencyLocked: 'Die Währung steht fest, sobald es Ausgaben gibt.',
			nextDate: 'Das nächste Mal kann nicht vor heute liegen.',
			dateTooOld: 'Das Datum liegt zu weit zurück. Schau dir das Jahr an.',
			seriesStart: 'Eine wiederkehrende Ausgabe kann höchstens vor einem Jahr beginnen.',
			seriesPerson:
				'Jemand darin ist nicht mehr im Haushalt, deshalb kann sie sich nicht wiederholen.',
			guestName: (max: number) => `Gib dem Gast einen Namen mit höchstens ${max} Zeichen.`,
			guestNameTaken: 'So heißt schon jemand im Haushalt.',
			guestLimit: (max: number) => `Ein Haushalt kann ${max} Gäste gleichzeitig haben.`,
			guestBalance: 'Ein Gast kann erst entfernt werden, wenn alles ausgeglichen ist.'
		}
	},

	/* ── Settings [6a] [6b] [6c] [6d] ──────────────────────────────────────── */
	settings: {
		title: 'Einstellungen',

		account: 'Konto',
		notifications: 'Benachrichtigungen',
		thisDevice: 'Dieses Gerät',
		awayMode: 'Abwesenheit',
		household: 'Haushalt',

		displayName: 'Anzeigename',
		members: 'Mitglieder',
		birthday: 'Geburtstag',
		birthdayNotSet: 'Nicht angegeben',

		language: {
			row: 'Sprache',
			title: 'Sprache',
			system: 'System',
			systemDetail: (detected: string) => `Diesem Gerät folgen, zurzeit ${detected}`,
			note: 'Beim Sprachwechsel lädt die App neu.'
		},

		theme: {
			row: 'Erscheinungsbild',
			title: 'Erscheinungsbild',
			system: 'System',
			systemDetail: (detected: string) => `Diesem Gerät folgen, zurzeit ${detected}`,
			light: 'Hell',
			dark: 'Dunkel',
			note: 'Das merkt sich dieses Gerät. Handy und Laptop dürfen sich unterscheiden.'
		},

		prefs: {
			taskReminders: 'Aufgaben-Erinnerungen',
			taskRemindersDetail: 'Am Morgen, an dem eine deiner Aufgaben fällig ist',
			overdueNudges: 'Überfällig-Hinweise',
			overdueNudgesDetail: 'Ein Hinweis am Morgen danach',
			shoppingUpdates: 'Einkaufsliste',
			shoppingUpdatesDetail: 'Wenn jemand etwas auf die Liste setzt',
			shopClosures: 'Einkaufen vor Feiertagen',
			shopClosuresDetail: 'Ein paar Tage bevor ein Feiertag die Geschäfte zusperrt',
			expenses: 'Ausgaben',
			expensesDetail: 'Wenn eine Ausgabe dich betrifft',
			birthdays: 'Geburtstage',
			birthdaysDetail: 'Kurz bevor jemand im Haushalt Geburtstag hat',
			note: 'Das gilt auf jedem Gerät, das du unten einschaltest.'
		},

		test: {
			send: 'Testbenachrichtigung senden',
			sending: 'Wird gesendet…',
			notConfigured: 'Push ist auf dem Server noch nicht eingerichtet.',
			noDevice: 'Noch kein Gerät angemeldet. Schalte es oben ein.',
			sentOne: 'An dieses Gerät geschickt. Sollte gleich ankommen.',
			sentMany: (count: number) => `An ${count} Geräte geschickt. Sollten gleich ankommen.`
		},

		signOut: 'Abmelden',
		signingOut: 'Wird abgemeldet…',
		signOutFailed: 'Abmelden hat nicht geklappt. Prüf die Verbindung und versuch es nochmal.',

		profile: {
			title: 'Dein Profil',
			eyebrow: 'Konto',
			birthdayDay: 'Tag',
			birthdayMonth: 'Monat',
			birthdayNone: '–'
		},

		householdName: {
			title: 'Name des Haushalts',
			eyebrow: 'Haushalt',
			placeholder: 'Sonnengasse 12',
			note: 'Alle im Haus sehen diesen Namen.'
		},

		units: {
			row: 'Einheiten',
			title: 'Eigene Einheiten',
			subtitle:
				'Wörter, die euer Haushalt zur Liste der Einheiten hinzugefügt hat. Entfernen lässt die Rezepte, die sie verwenden, wie sie sind.',
			empty: 'Noch keine. Füg eine in der Einheitenliste einer Zutat hinzu.',
			remove: (word: string) => `${word} entfernen`
		},

		staples: {
			row: 'Haben wir immer da',
			title: 'Haben wir immer da',
			subtitle: 'Das ist schon abgewählt, wenn ihr ein Rezept auf die Einkaufsliste setzt.',
			field: 'Zutat',
			placeholder: 'z. B. Salz, Olivenöl',
			hint: 'Nehmt den Namen aus euren Rezepten.',
			add: 'Hinzufügen',
			learned: 'Gemerkt',
			learnedNote:
				'„Gemerkt“ heißt, ihr habt es zweimal weggelassen. Es verschwindet, sobald ihr es bei einem Rezept wieder anhakt. Was ihr hier eintragt, bleibt.',
			empty: 'Noch nichts. Tragt etwas ein oder lasst eine Zutat zweimal weg.',
			remove: (name: string) => `${name} entfernen`
		},

		features: {
			row: 'Bereiche',
			all: 'Alle an',
			some: (on: number, total: number) => `${on} von ${total}`,
			title: 'Bereiche',
			subtitle: 'Wähl aus, was euer Haushalt nutzt. Das ändert die Tabs für alle.',
			details: {
				shopping: 'Einkaufslisten und Checklisten',
				cooking: 'Essensplan und Rezepte',
				tasks: 'Wiederkehrende Aufgaben und Punkte',
				expenses: 'Wer gezahlt hat und wer wem etwas schuldet'
			},
			note: 'Start ist immer da, und mindestens ein weiterer Tab bleibt an.',
			confirm: {
				title: (tab: string) => `${tab} ausschalten?`,
				forEveryone: 'Der Tab verschwindet für alle in eurem Haushalt.',
				stays: {
					shopping: (count: number) =>
						count === 1
							? 'Es wird nichts gelöscht. Der offene Eintrag ist wieder da, sobald du den Bereich einschaltest.'
							: `Es wird nichts gelöscht. Die ${count} offenen Einträge sind wieder da, sobald du den Bereich einschaltest.`,
					cooking: (count: number) =>
						count === 1
							? 'Es wird nichts gelöscht. Euer Rezept ist wieder da, sobald du den Bereich einschaltest.'
							: `Es wird nichts gelöscht. Eure ${count} Rezepte sind wieder da, sobald du den Bereich einschaltest.`,
					tasks: (count: number) =>
						count === 1
							? 'Es wird nichts gelöscht. Eure Aufgabe ist wieder da, sobald du den Bereich einschaltest. Bis dahin wird niemand erinnert.'
							: `Es wird nichts gelöscht. Eure ${count} Aufgaben sind wieder da, sobald du den Bereich einschaltest. Bis dahin wird niemand erinnert.`,
					expenses: (count: number) =>
						count === 1
							? 'Es wird nichts gelöscht. Der Eintrag ist wieder da, sobald du den Bereich einschaltest.'
							: `Es wird nichts gelöscht. Die ${count} Einträge sind wieder da, sobald du den Bereich einschaltest.`
				},
				unsettled: (amount: string) => `${amount} sind noch nicht ausgeglichen.`,
				repeating: 'Wiederkehrende Ausgaben werden währenddessen nicht eingetragen.',
				turnOff: 'Für alle ausschalten'
			}
		},

		tabOrder: {
			row: 'Reihenfolge der Tabs',
			title: 'Reihenfolge der Tabs',
			subtitle:
				'Zieh die Tabs in deine Reihenfolge oder tipp auf die Pfeile. Das ändert nur deine eigene App.',
			alwaysFirst: 'Immer zuerst',
			move: (tab: string) => `${tab} verschieben`,
			moveUp: (tab: string) => `${tab} nach oben`,
			moveDown: (tab: string) => `${tab} nach unten`
		},

		ai: {
			row: 'KI-Funktionen',
			notSet: 'Nicht eingerichtet',
			value: (provider: string, model: string) => `${provider} · ${model}`,
			title: 'KI-Funktionen',
			eyebrow: 'Haushalt',
			what: 'Bring einen Schlüssel eines KI-Anbieters mit, um Rezepte aus Fotos, eingefügtem Text und Seiten ohne Rezeptdaten zu importieren.',
			freeNote:
				'Ein Gratis-Kontingent (Gemini oder die Gratis-Modelle von OpenRouter) reicht für einen Haushalt, aber Gratis-Kontingente sind begrenzt und antworten manchmal eine Zeit lang nicht. Ein Ersatz hält die Importe dann am Laufen.',
			primary: 'Haupt-Anbieter',
			backup: 'Ersatz',
			backupEmpty: 'Springt ein, wenn der Haupt-Anbieter am Limit oder nicht erreichbar ist.',
			setUp: 'Einrichten',
			addBackup: 'Ersatz hinzufügen',
			edit: 'Bearbeiten',
			remove: 'Entfernen',
			keyHint: (hint: string) => `Schlüssel ${hint}`,
			back: 'Zurück',

			connection: {
				titlePrimary: 'Haupt-Anbieter',
				titleBackup: 'Ersatz-Anbieter',
				provider: 'Anbieter',
				getKey: (provider: string) => `${provider}-Schlüssel holen`,
				keyLabel: 'API-Schlüssel',
				keyPlaceholder: 'Schlüssel einfügen',
				keyKeep: (hint: string) => `Leer lassen, um ${hint} zu behalten.`,
				invalidKey: 'Das sieht nicht nach einem API-Schlüssel aus. Füg den ganzen Schlüssel ein.',
				loadModels: 'Modelle laden',
				loadingModels: 'Modelle werden geladen…',
				modelLabel: 'Modell',
				modelsHint:
					'Direkt aus der Liste des Anbieters. Neue Modelle tauchen auf, sobald es sie gibt.',
				recommended: (label: string) => `${label} (empfohlen)`,
				free: (label: string) => `${label} · gratis`,
				otherModel: 'Anderes Modell…',
				modelIdLabel: 'Modell-ID',
				modelIdPlaceholder: 'z. B. gemini-flash-latest',
				invalidModel: 'Schreib die Modell-ID genau so, wie der Anbieter sie schreibt.',
				needKey: 'Füg einen Schlüssel ein, um die Modelle zu sehen.',
				save: 'Speichern',
				saving: 'Wird gespeichert…'
			},

			test: {
				label: 'Verbindung testen',
				testing: 'Wird getestet…',
				ok: 'Verbindung funktioniert.'
			},

			instructions: {
				label: 'Anweisungen für den Haushalt',
				hint: 'Gelten für jeden KI-Import, zusätzlich zu dem, was du bei einem Rezept eintippst.',
				placeholder: 'z. B. wir essen vegetarisch; metrische Einheiten',
				save: 'Anweisungen speichern',
				saved: 'Gespeichert.'
			}
		},

		about: 'Über die App',
		version: {
			row: 'Version',
			copied: 'Kopiert'
		},

		feedback: {
			row: 'Feedback senden',
			title: 'Feedback senden',
			eyebrow: 'Haushaltsheld',
			kindLabel: 'Art des Feedbacks',
			bug: 'Etwas ist kaputt',
			idea: 'Eine Idee',
			label: 'Deine Nachricht',
			bugPlaceholder: 'Was ist passiert, und was hättest du stattdessen erwartet?',
			ideaPlaceholder: 'Was soll die App können?',
			send: 'Senden',
			sending: 'Wird gesendet…',
			attached: (version: string) =>
				`Deine Worte landen auf einer öffentlichen Liste auf GitHub, dazu die App-Version (${version}), deine Sprache und das Erscheinungsbild. Dein Name und dein Browser bleiben in der App. Sie werden nicht veröffentlicht. Schreib in der Sprache, die dir liegt.`,
			pickKind: 'Wähl einen Fehler oder eine Idee.',
			empty: 'Schreib erst ein, zwei Zeilen.',
			thanks: 'Danke! Gespeichert und auf dem Weg zu Lukas.'
		},

		testTools: {
			title: 'Testumgebung',
			data: {
				row: 'Testdaten',
				subtitle: 'Füllen ersetzt, was da ist, durch Beispieldaten. Leeren entfernt es.',
				everything: 'Alles',
				fill: 'Füllen',
				empty: 'Leeren',
				fillLabel: (what: string) => `${what} füllen`,
				emptyLabel: (what: string) => `${what} leeren`,
				filled: (what: string) => `${what}: mit Beispieldaten gefüllt.`,
				emptied: (what: string) => `${what}: jetzt leer.`,
				failed: 'Das hat nicht geklappt. Versuch es nochmal.'
			},
			startOver: {
				row: 'Von vorne anfangen',
				title: 'Von vorne anfangen?',
				copy: (household: string) =>
					`${household} wird mit allem, was darin ist, für alle Mitglieder gelöscht. Das lässt sich nicht rückgängig machen.`,
				stays: 'Alle Konten bleiben, und du bleibst angemeldet.',
				aiKey: 'Dein KI-Schlüssel kommt in den nächsten Haushalt mit, den du erstellst.',
				stale:
					'Du bist inzwischen in einem anderen Haushalt. Lade die Seite neu und versuch es nochmal.',
				confirm: 'Löschen und neu anfangen',
				failed: 'Das hat nicht geklappt. Versuch es nochmal.'
			}
		},

		leave: {
			label: 'Haushalt verlassen',
			blockedTitle: 'Übergib das Haus zuerst',
			blockedCopy: (household: string) =>
				`Du bist Besitzer:in von ${household}, und jemand muss Mitglieder und Einladung verwalten können. Mach jemand anderen zur Besitzer:in, dann kannst du gehen.`,
			goToMembers: 'Zu den Mitgliedern',
			title: (household: string) => `${household} verlassen?`,
			lastCopy: (household: string) =>
				`Du bist die einzige Person hier. Wenn du gehst, wird ${household} endgültig gelöscht: Einkaufsliste, Essensplan, alle Aufgaben und sämtliche Punkte. Das lässt sich nicht rückgängig machen.`,
			copy: 'Du verlierst den Zugriff auf Einkaufsliste, Aufgaben und Essensplan. Deine Punkte bleiben beim Haushalt. Alte Einladungen funktionieren nicht mehr.',
			deleteAndLeave: 'Haushalt löschen & gehen',
			failed: 'Das hat nicht geklappt. Versuch es nochmal.'
		},

		roster: {
			title: 'Mitglieder',
			back: 'Zurück zu den Einstellungen',
			you: '(du)',
			owner: 'Besitzer:in',
			joined: (date: string) => `Dabei seit ${date}`,
			memberJoined: (date: string) => `Mitglied · dabei seit ${date}`,
			manage: (name: string) => `${name} verwalten`,
			pendingInvite: 'Offene Einladung',
			noInvite: 'Keine Einladung aktiv',
			code: (code: string) => `Code ${code}`,
			nobodyCanJoin: 'Niemand kann mit einem Code beitreten',
			revoke: 'Zurückziehen',
			newCode: 'Neuer Code',
			invite: 'Mitbewohner:in einladen',
			helpOwner:
				'Als Besitzer:in kannst du Rollen ändern oder Mitglieder entfernen. Alle anderen sehen diese Liste und können selbst gehen.',
			helpMember:
				'Die Besitzer:in ändert Rollen und entfernt Mitglieder. Du kannst Leute einladen und in den Einstellungen selbst gehen.'
		},

		manage: {
			meta: (joined: string, points: number) =>
				`Mitglied · dabei seit ${joined} · ${points} Pkt. diesen Monat`,
			makeOwner: 'Zur Besitzer:in machen',
			makeOwnerDetail: 'Kann dann auch Mitglieder verwalten',
			remove: 'Aus dem Haushalt entfernen',
			removeDetail: 'Verliert den Zugriff · Punkte bleiben im Haus',
			removeLabel: 'Mitglied entfernen',
			removeConfirm: (name: string) => `${name} entfernen?`,
			removeCopy:
				'Der Zugriff auf Einkaufsliste, Aufgaben und Essensplan ist sofort weg. Zugewiesene Aufgaben sind danach für alle offen, und alle Punkte bleiben im Haus. Alte Einladungen funktionieren nicht mehr.',
			guestLinks: (names: string[]) =>
				names.length === 1
					? `Auch der Link von ${names[0]} funktioniert dann nicht mehr. Teil ihn danach neu.`
					: `Auch die Links von ${few(names)} funktionieren dann nicht mehr. Teil sie danach neu.`,
			ownerConfirm: (name: string) => `${name} zur Besitzer:in machen?`,
			ownerCopy:
				'Die Person kann dann den Haushalt umbenennen, die Einladung verwalten und Mitglieder entfernen, auch dich. Du bleibst Mitglied im Haus.',
			failed: 'Das hat nicht geklappt.'
		}
	},

	/* ── Sign in [5a] and onboarding [5b]–[5e] ─────────────────────────────── */
	auth: {
		signIn: 'Anmelden',
		/** Der Wortmarke bleibt englisch — sie ist der Produktname. */
		wordmarkLead: 'Haushalts',
		wordmarkAccent: 'held',
		tagline: 'Kleine Helfer für deinen Alltag',
		continueWithGoogle: 'Weiter mit Google',
		openingGoogle: 'Google wird geöffnet…',
		failed: 'Die Anmeldung ist nicht durchgegangen. Versuch es nochmal.',
		footnote: 'Neu hier? Mit der Google-Anmeldung wird dein Konto angelegt.',
		footnoteEmail: 'Neu hier? Mit der Anmeldung wird dein Konto angelegt.',
		redirecting: 'Weiter zu Haushaltsheld…',

		email: 'E-Mail',
		emailPlaceholder: 'du@beispiel.at',
		sendCode: 'Anmeldecode anfordern',
		sendingCode: 'Wird gesendet…',
		codeSent: (email: string, minutes: number) =>
			`Wir haben einen 6-stelligen Code an ${email} geschickt. Er gilt ${minutes} Minuten.`,
		code: 'Code',
		verifyCode: 'Anmelden',
		verifyingCode: 'Anmeldung läuft…',
		noCode: 'Keinen Code bekommen?',
		resendCode: 'Nochmal schicken',
		resendIn: (seconds: number) =>
			`Nochmal schicken in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
		codeCooldown: (seconds: number) =>
			`Warte ${seconds} ${seconds === 1 ? 'Sekunde' : 'Sekunden'}, bevor du einen neuen Code anforderst.`,
		codeHourlyLimit: (minutes: number) =>
			`Für diese Adresse wurden gerade genug Codes verschickt. Versuch es in ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'} nochmal oder melde dich mit Google an.`,
		codeResent: (email: string, minutes: number) =>
			`Wir haben einen neuen Code an ${email} geschickt. Er gilt ${minutes} Minuten, der alte nicht mehr.`,
		changeEmail: 'Andere E-Mail verwenden',
		or: 'oder',
		invalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
		notAllowed: 'Hier können sich nur bestimmte E-Mail-Adressen anmelden. Diese ist nicht dabei.',
		wrongCode: 'Der Code stimmt nicht. Schau nochmal in die E-Mail.',
		codeExpired: 'Der Code ist abgelaufen. Schick dir einen neuen.',
		tooManyAttempts: 'Zu viele Versuche mit diesem Code. Schick dir einen neuen.',
		tooManyRequests: 'Zu viele Versuche. Warte eine Minute und versuch es dann nochmal.',
		sendFailed:
			'Die E-Mail konnte nicht gesendet werden, es ist also kein Code unterwegs. Versuch es gleich nochmal oder melde dich mit Google an.',

		mail: {
			subject: (code: string) => `${code} ist dein Haushaltsheld-Code`,
			body: (code: string, minutes: number) =>
				`Dein Anmeldecode für Haushaltsheld:\n\n${code}\n\nEr gilt ${minutes} Minuten. Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren. Ohne den Code kann sich niemand anmelden.`,
			preheader: (minutes: number) =>
				`Gib ihn auf der Anmeldeseite ein, um weiterzumachen. Er gilt ${minutes} Minuten.`,
			heading: 'Hier ist dein Anmeldecode',
			lead: 'Gib ihn auf der Anmeldeseite ein, um weiterzumachen.',
			validFor: (minutes: number) => `Gilt ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'}`,
			fine: 'Nicht von dir angefordert? Dann kannst du diese E-Mail ignorieren. Ohne den Code kann sich niemand anmelden.',
			footer:
				'Du bekommst diese E-Mail, weil jemand auf Haushaltsheld einen Anmeldecode angefordert hat.'
		}
	},

	onboarding: {
		step: (step: number, total: number) => `Schritt ${step} von ${total}`,
		backToStart: 'Zurück zum Anfang',

		start: {
			title: 'Los geht’s',
			welcome: (name: string) => (name ? `Willkommen, ${name}` : 'Willkommen'),
			question: 'Wie möchtest du starten?',
			createTitle: 'Haushalt anlegen',
			createCopy: 'Frisch anfangen und die Leute einladen, mit denen du wohnst.',
			joinTitle: 'Haushalt beitreten',
			joinCopy: 'Einladungslink oder Code da? Hier eintragen.',
			continue: 'Weiter',
			signedInAs: (email) => `Angemeldet als ${email}`,
			switchAccount: 'Anderes Konto verwenden',
			switchingAccount: 'Wird abgemeldet…',
			switchFailed: 'Abmelden hat nicht geklappt. Prüf die Verbindung und versuch es nochmal.'
		},

		create: {
			title: 'Richte dein Zuhause ein',
			householdName: 'Name des Haushalts',
			householdPlaceholder: 'Sonnengasse 12',
			displayName: 'Dein Anzeigename'
		},

		tabs: {
			title: 'Was braucht ihr?',
			sub: 'Schalt aus, was euer Haushalt nicht nutzt. Ändern kannst du das später unter Einstellungen → Bereiche.'
		},

		invite: {
			title: 'Lade deine Mitbewohner:innen ein',
			titleLead: 'Lade deine',
			titleRest: 'Mitbewohner:innen ein',
			sub: 'Ihr teilt dann alles, was ihr hier eintragt.',
			backToMembers: 'Zurück zu den Mitgliedern',
			backToTabs: 'Zurück zur Auswahl der Bereiche',
			code: 'Einladungscode',
			copy: 'Kopieren',
			copied: 'Kopiert',
			share: 'Einladung teilen',
			shareText: (household: string) => `Komm zu ${household} auf Haushaltsheld`,
			revoked:
				'Dieser Haushalt hat gerade keinen aktiven Einladungscode. Die Besitzer:in kann unter Einstellungen → Mitglieder einen neuen anlegen.',
			members: 'Mitglieder',
			waiting: 'Warten, dass jemand dazukommt…',
			done: 'Fertig'
		},

		join: {
			title: 'Haushalt beitreten',
			profileTitle: 'Richte dein Profil ein',
			differentCode: 'Anderen Code eingeben',
			code: 'Einladungscode',
			submit: 'Beitreten',
			badCode: 'Zu diesem Code gibt es keinen Haushalt. Frag nach, wer dich eingeladen hat.',
			tooManyTries: 'Zu viele Versuche. Warte ein paar Minuten und versuch es dann nochmal.',
			full: (max: number) =>
				`Dieser Haushalt ist voll: Er hat schon ${max} Mitglieder, eins pro Farbe. Frag, wer dich eingeladen hat, ob jemand Platz machen kann.`
		},

		landing: {
			invited: 'Du bist eingeladen',
			notFound: 'Einladung nicht gefunden',
			copy: 'Ihr teilt dann alles in diesem Haushalt. Melde dich an, um beizutreten.',
			gone: 'Dieser Einladungslink gilt nicht mehr. Der Code wurde vielleicht ersetzt oder zurückgezogen. Frag nach einem neuen.',
			limitedTitle: 'Zu viele Versuche',
			limited: 'Warte ein paar Minuten und öffne den Link dann nochmal.',
			accept: 'Einladung annehmen',
			goToSignIn: 'Zur Anmeldung',
			invitedBy: 'lädt dich ein zu',
			invitedTo: 'Du wurdest eingeladen zu'
		}
	},

	/* ── The two one-time offers on Home [8b] ──────────────────────────────── */
	enablePush: {
		row: 'Auf diesem Gerät aktivieren',
		toggle: 'Benachrichtigungen auf diesem Gerät aktivieren',
		unavailable: 'Nicht verfügbar',
		unsupported:
			'Dieser Browser kann keine Benachrichtigungen zeigen. Auf dem iPhone: leg Haushaltsheld zuerst auf den Home-Bildschirm.',
		unconfigured: 'Push ist auf dem Server noch nicht eingerichtet.',
		denied:
			'Benachrichtigungen sind für Haushaltsheld blockiert. Schalte sie in den Website-Einstellungen des Browsers wieder ein.',
		perDevice: 'Jedes Handy und jeder Laptop muss einzeln eingeschaltet werden.',
		subscribed:
			'Aufgaben-Erinnerungen und Einkaufs-Updates kommen hier an, auch wenn die App zu ist.',
		failed: 'Da ist etwas schiefgegangen.'
	},

	pushStep: {
		heading: 'Bescheid bekommen?',
		sub: 'Such dir aus, was ankommt. Ändern kannst du es in den Einstellungen.',
		turnOn: 'Benachrichtigungen einschalten',
		turningOn: 'Wird eingeschaltet…',
		failed: 'Das hat nicht geklappt. Versuch es nochmal, oder später in den Einstellungen.',
		cardDetail: 'Benachrichtigungen einschalten.',
		choose: 'Auswählen',
		notNow: 'Jetzt nicht'
	},

	install: {
		title: 'Zum Home-Bildschirm hinzufügen',
		detail: 'Installiere Haushaltsheld für Vollbild mit einem Tipp.',
		add: 'Hinzufügen',
		opening: 'Wird geöffnet…',
		notNow: 'Jetzt nicht',

		row: 'App installieren',
		heading: 'App installieren',
		sub: 'Haushaltsheld bekommt dann ein eigenes Symbol und öffnet sich im Vollbild, wie jede andere App.',
		later: 'Später',
		laterNote: 'Das geht auch später unter Einstellungen → Dieses Gerät.',
		doneHeading: 'Alles bereit',
		doneSub: 'Haushaltsheld ist gleich bei deinen anderen Apps. Öffne es ab jetzt von dort.',
		moveIn: 'Einziehen',
		ios: {
			share: 'Tipp auf „Teilen“. In Safari steckt es manchmal hinter der Taste •••.',
			choose: 'Scroll nach unten und wähl „Zum Home-Bildschirm“.',
			confirm: 'Tipp auf „Hinzufügen“.',
			note: 'In der App meldest du dich noch einmal an. Auf iPhone und iPad gibt es Benachrichtigungen nur in der installierten App.'
		},
		menu: {
			open: 'Öffne das Menü deines Browsers.',
			choose: 'Wähl „App installieren“ oder „Zum Startbildschirm hinzufügen“.',
			note: 'Nichts davon im Menü? Dann ist die App schon installiert, oder dieser Browser kann sie nicht installieren. Haushaltsheld funktioniert auch im Browser.'
		}
	},

	/* ── Keine Verbindung ──────────────────────────────────────────────────── */
	offline: {
		bar: 'Offline',
		barAsOf: (time: string, date: CalendarDate, today: CalendarDate) => {
			const days = daysBetween(today, date);
			if (days === 0) return `Offline, Stand ${time}`;
			if (days === -1) return `Offline, Stand gestern, ${time}`;
			return `Offline, Stand ${formatDayStamp(date, L, needsYear(date, today))}, ${time}`;
		},
		refused: {
			change: 'Offline nicht möglich',
			screen: 'Offline nicht verfügbar'
		}
	},

	/* ── Geburtstage (→ SPEC §15) ──────────────────────────────────────────── */
	birthday: {
		when: (date: CalendarDate, today: CalendarDate): string => {
			const days = daysBetween(today, date);
			return days <= 0 ? 'Heute' : days === 1 ? 'Morgen' : `In ${days} Tagen`;
		},
		/** Als Satz statt mit Genitiv: "Lukas’ Geburtstag" bliebe dem Code überlassen. */
		title: (names: string[], shared: boolean) =>
			`${list(names)} ${names.length === 1 ? 'hat' : 'haben'} ${shared ? 'auch ' : ''}Geburtstag`,
		/** "Samstag, 19. Dezember". */
		date: (date: CalendarDate) => birthdayDate(date),
		shared: 'Am selben Tag wie du'
	},

	/* ── Geschäfte zu [Home, Einkaufen] ────────────────────────────────────── */
	holiday: {
		names: (keys: HolidayKey[]) => list(keys.map((key) => HOLIDAYS[key])),

		closed: (closureDate: CalendarDate, closedDays: number) =>
			closedDays === 1
				? `Am ${formatWeekdayLong(closureDate, L)} sind die Geschäfte zu`
				: `Die Geschäfte sind ${closedDays} Tage zu`,

		/** "Nationalfeiertag · letzter Einkaufstag ist Samstag". */
		detail: (holidays: string, lastOpenDay: CalendarDate, today: CalendarDate) =>
			`${holidays} · letzter Einkaufstag ist ${shoppingDay(lastOpenDay, today)}`,

		lastCall: 'Letzte Gelegenheit zum Einkaufen',
		lastCallDetail: (holidays: string, closedDays: number) =>
			closedDays === 1
				? `${holidays} · morgen geschlossen`
				: `${holidays} · ab morgen ${closedDays} Tage geschlossen`,

		remindTomorrow: 'Morgen erinnern',
		dismiss: 'Alles klar'
	},

	/* ── Notifications ─────────────────────────────────────────────────────── */
	push: {
		shoppingAdd: (member: string, count: number) =>
			count === 1
				? `🛒 ${member} hat 1 Sache auf die Liste gesetzt`
				: `🛒 ${member} hat ${count} Sachen auf die Liste gesetzt`,
		shoppingToppedUp: (member: string, count: number) =>
			count === 1
				? `🛒 ${member} braucht mehr von 1 Sache auf der Liste`
				: `🛒 ${member} braucht mehr von ${count} Sachen auf der Liste`,

		taskDue: (emoji: string, task: string, assigned: boolean) =>
			`${emoji} ${task} ist heute fällig: ${assigned ? 'du bist dran' : 'kann jemand übernehmen'}`,
		taskOverdue: (emoji: string, task: string, assigned: boolean) =>
			`${emoji} ${task} ist überfällig: ${assigned ? 'du bist dran' : 'kann jemand übernehmen'}`,

		shopsClosed: (holidays: string, closedDays: number) =>
			closedDays === 1
				? `🛍️ ${holidays}: die Geschäfte haben zu`
				: `🛍️ ${holidays}: die Geschäfte haben ${closedDays} Tage zu`,
		shopsClosedBody: (lastOpenDay: CalendarDate, today: CalendarDate) =>
			`Letzter Einkaufstag ist ${shoppingDay(lastOpenDay, today)}.`,

		birthday: (names: string[], shared: boolean, date: CalendarDate, today: CalendarDate) =>
			`🎂 ${list(names)} ${names.length === 1 ? 'hat' : 'haben'} ${
				daysBetween(today, date) === 1 ? 'morgen' : `am ${formatWeekdayLong(date, L)}`
			} ${shared ? 'auch ' : ''}Geburtstag`,
		birthdayBody: (date: CalendarDate, lastCall: boolean) =>
			lastCall
				? 'Bis dahin haben die Geschäfte zu. Besorg heute, was du brauchst.'
				: birthdayDate(date),

		memberJoined: (who: string, household: string) => `👋 ${who} ist jetzt bei ${household} dabei`,
		testTitle: '🔔 Benachrichtigungen sind an',
		testBody: 'So sieht ein Hinweis von Haushaltsheld aus.',

		timerDone: (label: string) => `⏲️ ${label} ist fertig`,

		expenseAdded: (who: string, what: string, amount: string, share: string) =>
			`🧾 ${who} hat ${what} eingetragen · ${amount} · dein Anteil ${share}`,
		expenseChanged: (who: string, what: string, share: string) =>
			`🧾 ${who} hat ${what} geändert · dein Anteil ist jetzt ${share}`,
		paidYou: (who: string, amount: string) => `💸 ${who} hat dir ${amount} gezahlt`,
		expenseRepeated: (what: string, share: string) =>
			`🔁 ${what} wurde eingetragen · dein Anteil ${share}`,
		reminder: (who: string, amount: string) => `👋 Erinnerung von ${who} · du schuldest ${amount}`
	},

	/* ── Refusals ──────────────────────────────────────────────────────────── */
	/* ── KI-Anbieter (→ plan 20) ───────────────────────────────────────────── */
	ai: {
		providers: {
			gemini: { name: 'Google Gemini', short: 'Gemini', hint: 'Mit Gratis-Kontingent' },
			openai: { name: 'ChatGPT (OpenAI)', short: 'OpenAI', hint: 'Kostenpflichtig, pro Nutzung' },
			anthropic: {
				name: 'Claude (Anthropic)',
				short: 'Claude',
				hint: 'Kostenpflichtig, pro Nutzung'
			},
			openrouter: {
				name: 'OpenRouter',
				short: 'OpenRouter',
				hint: 'Mit Gratis-Modellen · ein Schlüssel, viele Anbieter'
			}
		},

		error: {
			noKey: 'Richte zuerst die KI-Funktionen in den Einstellungen ein.',
			badKey: (provider: string) =>
				`${provider} hat den Schlüssel abgelehnt. Prüf ihn in den Einstellungen.`,
			rateLimited: (provider: string) =>
				`${provider} ist gerade am Limit. Kurz warten und nochmal versuchen, oder in den Einstellungen einen Ersatz hinzufügen.`,
			quota: (provider: string) =>
				`Bei ${provider} ist das Kontingent oder Guthaben aufgebraucht. Später nochmal versuchen, oder in den Einstellungen einen Ersatz hinzufügen.`,
			modelUnavailable: (provider: string) =>
				`${provider} bietet dieses Modell (nicht mehr) an. Wähl in den Einstellungen ein anderes.`,
			modelUnsupported: (provider: string) =>
				`Dieses ${provider}-Modell kann das nicht. Vielleicht liest es keine Fotos. Wähl in den Einstellungen ein anderes.`,
			unavailable: (provider: string) =>
				`${provider} antwortet gerade nicht. Versuch es gleich nochmal.`,
			timeout: (provider: string) =>
				`${provider} hat zu lange für die Antwort gebraucht. Versuch es nochmal.`,
			badOutput: (provider: string) =>
				`${provider} hat geantwortet, aber nicht in einer Form, mit der die App etwas anfangen kann. Nochmal versuchen, oder ein anderes Modell.`,
			failed: (provider: string) =>
				provider
					? `${provider} hat diesmal nicht geklappt. Versuch es nochmal.`
					: 'Die KI hat diesmal nicht geklappt. Versuch es nochmal.',
			backupFailed: (provider: string) => `Der Ersatz (${provider}) hat auch nicht geklappt.`
		}
	},

	errorPage: {
		missingTitle: 'Diese Seite gibt es nicht',
		missingCopy: 'Vielleicht wurde sie gelöscht, oder der Link stimmt nicht.',
		brokenTitle: 'Da ist etwas schiefgegangen',
		brokenCopy: 'Das lag nicht an dir. Versuch es gleich noch einmal.',
		retry: 'Noch einmal versuchen'
	},

	errors: {
		keepUnder: (max: number) => `Höchstens ${max} Zeichen.`,
		unreadable: 'So lässt sich das nicht speichern. Schau es dir noch einmal an.',
		numberBetween: (min: number, max: number, whole: boolean) =>
			`Gib eine ${whole ? 'ganze ' : ''}Zahl von ${min} bis ${max} ein.`,
		dateBetween: (from: string, to: string) => `Wähle ein Datum vom ${from} bis zum ${to}.`,
		limitReached: (max: number) =>
			`Die Grenze von ${max} ist erreicht. Es wurde nichts gespeichert.`,

		notSignedIn: 'Nicht angemeldet',
		notInHousehold: 'In keinem Haushalt',
		notFound: 'Nicht gefunden',
		bodyTooLarge: 'Das ist zu groß zum Senden.',
		busy: 'Gerade wird viel hochgeladen. Versuch es gleich noch einmal.',
		expectedJson: 'JSON erwartet',
		noTopic: 'Kein Thema angegeben',
		unknownTopic: (topics: string) => `Unbekanntes Thema: ${topics}`,

		householdMissing: 'Der Haushalts-Datensatz fehlt. Bitte wende dich an den Support.',

		tasks: {
			name: 'Gib der Aufgabe einen Namen.',
			gone: 'Die Aufgabe ist schon erledigt.',
			snoozeDate: 'Wähle ein Datum zum Verschieben.',
			notANotification: 'Das ist keine Benachrichtigungs-Einstellung.'
		},

		shopping: {
			itemName: 'Gib dem Eintrag einen Namen.',
			storeName: 'Gib der Liste einen Namen.'
		},

		units: {
			invalid: (max: number) => `Ein Wort aus Buchstaben, höchstens ${max} Zeichen.`,
			known: () => 'Die steht schon auf der Liste.'
		},

		recipes: {
			name: 'Gib dem Rezept einen Namen.',
			sourceUrl:
				'Der Link sieht nicht richtig aus. Füg die ganze Adresse ein, mit https:// am Anfang.',
			gone: 'Das Rezept gibt es nicht mehr.',
			gonePickAnother:
				'Das Rezept gibt es nicht mehr. Wähl ein anderes oder schreib, was ihr kocht.',
			mealDay: 'Wähle einen Tag für dieses Essen.',
			mealChoice: 'Wähl ein Rezept oder schreib, was ihr kocht.',
			mealGone: 'Dieses Essen steht nicht mehr im Plan.',
			timerLength: 'Das ist keine Zeitangabe.',
			timerLimit: (max: number) => `${max} Timer gleichzeitig sind das Maximum.`
		},

		photo: {
			notSaved: 'Das Foto konnte nicht gespeichert werden.',
			tooLarge: (megabytes: number) => `Das Foto ist zu groß. Nimm eines unter ${megabytes} MB.`,
			notAnImage: 'Diese Datei ist kein Bild.',
			unreadable: 'Das Bild ließ sich nicht lesen. Versuch es mit JPEG oder PNG.',
			storeFailed: 'Das Foto konnte nicht abgelegt werden.',
			diskFailed: 'Das Foto konnte nicht abgelegt werden. Die Festplatte hat abgelehnt.'
		},

		household: {
			'color-taken': 'Die Farbe hat schon jemand im Haus.',
			'not-owner': 'Das kann nur die Besitzer:in.',
			'not-member': 'Du bist nicht mehr Mitglied dieses Haushalts.',
			'transfer-first': 'Mach zuerst jemand anderen zur Besitzer:in. Ein Haushalt braucht eine.',
			'remove-self': 'Zum Selbst-Gehen nutze „Haushalt verlassen“ in den Einstellungen.',
			'stale-roster':
				'Du bist jetzt die einzige Person hier. Gehen würde den Haushalt löschen. Lade neu und bestätige nochmal.',
			'last-tab': 'Außer Start bleibt mindestens ein Tab an.'
		},

		displayName: 'Sag uns, wie wir dich nennen sollen.',
		pickColour: 'Wähl eine der Farben.',
		birthday: 'Wähl einen Tag und einen Monat, die zusammenpassen, oder keins von beiden.',
		householdName: 'Gib deinem Zuhause einen Namen.',
		colourTakenJoin: 'Die Farbe hat schon jemand im Haushalt. Nimm eine andere.',
		ownerOnlyMembers: 'Nur die Besitzer:in kann Mitglieder verwalten.',
		alreadyLeft: 'Die Person hat den Haushalt schon verlassen.'
	},

	legal: {
		imprint: 'Impressum',
		privacy: 'Datenschutz',
		links: 'Rechtliches'
	},

	admin: {
		row: 'Admin',
		entered: 'Admin-Modus an',
		leave: 'Admin-Modus verlassen',
		title: 'Admin',
		subtitle: 'Alle Haushalte auf diesem Server',
		back: 'Zurück zu den Einstellungen',
		active7: 'Aktiv in 7 Tagen',
		active30: 'Aktiv in 30 Tagen',
		totals: {
			households: 'Haushalte',
			users: 'Konten',
			members: 'Mitglieder',
			pushDevices: 'Geräte mit Push'
		},
		signups: 'Neu pro Woche',
		thisWeek: 'Diese Woche',
		weekLabel: (start: string, households: number, users: number) =>
			`Woche ab ${start}: ${households} ${households === 1 ? 'Haushalt' : 'Haushalte'}, ${users} ${users === 1 ? 'Konto' : 'Konten'}`,
		list: 'Haushalte',
		members: (count: number) => (count === 1 ? '1 Mitglied' : `${count} Mitglieder`),
		since: (date: string) => `seit ${date}`,
		lastActive: (day: string) => `Zuletzt aktiv: ${day}`,
		neverActive: 'Nie aktiv'
	},

	/* ── The raccoon album (→ plan 35, SPEC §6) ───────────────────────────── */
	album: {
		title: 'Waschbär-Album',
		subtitle: 'Jeder Waschbär, den du auf Home getroffen hast.',
		back: 'Zurück zu den Einstellungen',
		backHome: 'Zurück zu Home',
		count: (found: number, total: number) => `${found} von ${total}`,
		found: (found: number, total: number) => `${found} von ${total} gefunden`,
		missing: (left: number, rare: number, legendary: number) => {
			if (left <= 0) return 'Du hast alle Waschbären getroffen!';
			const parts = [
				rare > 0 ? `${rare} ${rare === 1 ? 'seltener' : 'seltene'}` : null,
				legendary > 0 ? `${legendary} ${legendary === 1 ? 'legendärer' : 'legendäre'}` : null
			].filter((part) => part !== null);
			return `Noch zu finden: ${parts.length > 0 ? parts.join(' · ') : left}`;
		},
		progress: (found: number, total: number) => `${found} von ${total} Waschbären gefunden`,
		filters: {
			label: 'Anzeigen',
			all: 'Alle'
		},
		tiers: { 1: 'Häufig', 2: 'Selten', 3: 'Legendär' } as Record<1 | 2 | 3, string>,
		stars: (stars: number) => (stars === 1 ? '1 Stern' : `${stars} Sterne`),
		number: (number: string) => `Nr. ${number}`,
		newBadge: 'Neu',
		quoted: (text: string) => `„${text}“`,
		empty: 'Hier sind keine Waschbären.',
		tile: (number: string, name: string | null, isNew = false, revealed = false) =>
			!name
				? `Nr. ${number}, noch nicht getroffen`
				: `Nr. ${number}, ${name}${revealed ? ', noch nicht getroffen' : isNew ? ', neu' : ''}`,
		window: {
			allYear: 'Ganzjährig',
			easter: 'Ostern',
			fasching: 'Faschingsdienstag',
			birthday: 'Dein Geburtstag',
			surprise: 'Überraschungsbesuch'
		},
		/** „Mo – Fr“, „Am Wochenende“, „Freitags“, „Morgens“, „Mo – Fr, morgens“. */
		rule: (
			days: readonly Weekday[] | null,
			slots: readonly (DaySlot | 'night' | 'midnight')[] | null
		) => {
			const SLOTS = {
				morning: 'morgens',
				afternoon: 'nachmittags',
				evening: 'abends',
				night: 'nachts',
				midnight: 'nach Mitternacht'
			};
			const when = slots ? list(slots.map((slot) => SLOTS[slot])) : null;
			const on = days
				? formatWeekdays(days, L, {
						weekend: 'am Wochenende',
						every: (day) => `${day.toLocaleLowerCase('de')}s`
					})
				: null;
			const text = on && when ? `${on}, ${when}` : (on ?? when ?? '');
			return text.charAt(0).toLocaleUpperCase(INTL_LOCALE[L]) + text.slice(1);
		},
		stats: {
			cosiness: 'Gemütlichkeit',
			mischief: 'Schabernack',
			snacks: 'Snacklaune',
			helpfulness: 'Hilfsbereitschaft'
		},
		statValue: (name: string, value: number) => `${name}: ${value} von 5`,
		firstMet: (date: string) =>
			[{ text: 'Zuerst getroffen am ' }, { text: date, strong: true }] as RichText,
		seen: (times: number) =>
			[{ text: 'Gesehen: ' }, { text: `${times}×`, strong: true }] as RichText,
		locked: {
			name: '? ? ? ? ?',
			title: 'Noch nicht getroffen',
			hint: 'Schau öfter auf Home vorbei'
		},
		adminNote:
			'Admin-Modus: Alle Waschbären sind zu sehen, getroffen oder nicht. Dein Stand bleibt dein eigener.',
		revealed: 'Noch nicht getroffen · im Admin-Modus sichtbar',
		previous: (number: string) => `Voriger Waschbär ${number}`,
		next: (number: string) => `Nächster Waschbär ${number}`,
		close: 'Schließen',
		home: {
			rarity: {
				1: 'Neuer Waschbär!',
				2: 'Seltener Waschbär!',
				3: 'Legendärer Waschbär!'
			} as Record<1 | 2 | 3, string>,
			several: 'Neue Waschbären!',
			inAlbum: (count: number) => `${count} in deinem Album`,
			newCount: (count: number) => `${count} neu`,
			names: (names: string[], found: number, total: number) => {
				const [first, second] = names;
				const who =
					names.length === 2
						? `${first} und ${second}`
						: `${first}, ${second} und ${names.length === 3 ? '1 weiterer' : `${names.length - 2} weitere`}`;
				return `${who} · ${found} von ${total}`;
			}
		}
	},

	/** Von Lukas geprüft am 2026-11-07 (→ plan 35, DECISIONS #254). Wortspiele erlaubt. */
	raccoons: {
		'welcome-a': {
			name: 'Begrüßungskomitee',
			fact: 'Hat dich schon kommen sehen. Freut sich trotzdem, als wär’s eine Überraschung.'
		},
		'welcome-b': {
			name: 'Optimist',
			fact: 'Was du dir heute vorgenommen hast, wirst du auch erreichen. Wahrscheinlich.'
		},
		reading: {
			name: 'Bücherwurm',
			fact: 'Hat jedes Rezept im Kochbuch zweimal gelesen.'
		},
		call: {
			name: 'In der Warteschleife',
			fact: 'Wollte vor drei Jahren sein Abo kündigen. Sein Anruf ist ihnen weiterhin wichtig.'
		},
		phone: {
			name: 'Doomscrolling',
			fact: 'Bringt den Dopamin-Kick für zwischendurch.'
		},
		music: {
			name: 'Stiller Zuhörer',
			fact: 'Hört alles, nur nicht sein Umfeld.'
		},
		singing: {
			name: 'Küchen-Karaoke-Star',
			fact: 'Singt unter der Dusche, in der Küche und eigentlich auch an allen anderen Orten.'
		},
		camera: {
			name: 'Hobbyfotograf',
			fact: 'Füllt die Speicherkarte in der Regel schon am ersten Urlaubstag.'
		},
		painting: {
			name: 'Künstlerin',
			fact: 'Hat die Obstschale so oft gemalt, dass das Obst schon posiert.'
		},
		writing: {
			name: 'Listenschreiber',
			fact: 'Schreibt die Einkaufsliste noch mit der Hand. Wegen dem Gefühl.'
		},
		cards: {
			name: 'Pokerface',
			fact: 'Sagt, er kann nicht Karten spielen. Gewinnt aber jeden Spieleabend.'
		},
		arcade: {
			name: 'Rekordhalterin',
			fact: 'Hält den Rekord auf jedem Automaten, und den für „nur noch eine Runde“.'
		},
		sports: {
			name: 'Sportfanatiker',
			fact: 'Drei Workouts pro Tag sind Pflicht!'
		},
		watering: {
			name: 'Pflanzenflüsterer',
			fact: 'Sein Mitbewohner musste gehen, um mehr Platz für Pflanzen zu schaffen.'
		},
		sleeping: {
			name: 'Nachtschicht',
			fact: 'Verschläft regelmäßig seinen Auftritt.'
		},
		'reminder-upcoming': {
			name: 'Freundliche Erinnerung',
			fact: 'Läutet einmal, ganz höflich. Und dann nochmal, genauso höflich. Lass ihn nur nicht dreimal läuten.'
		},
		'reminder-overdue': {
			name: 'Letzte Erinnerung',
			fact: 'War noch nie im Leben zu spät und hätte das gern schriftlich. Nimm dir ein Beispiel!'
		},
		snow: {
			name: 'Schneeballschlacht',
			fact: 'Trifft garantiert immer ins Weiße.'
		},
		snowflake: {
			name: 'Erster Schnee',
			fact: 'Hat 2.000 Schneeflocken mit der Zunge gefangen. Keine hat gleich geschmeckt.'
		},
		snowman: {
			name: 'Schneemann',
			fact: 'Gibt dem Schneemann immer eine eigene Karotte. Die zweite hebt er sich auf, man weiß ja nie.'
		},
		skiing: {
			name: 'Abfahrt',
			fact: 'Der Berg ruft. Und die Hütte auch.'
		},
		skates: {
			name: 'Eisläuferin',
			fact: 'Kann eine perfekte Pirouette. Am Bremsen arbeitet sie noch.'
		},
		cold: {
			name: 'Heißer Kakao',
			fact: 'Es gibt nur einen richtigen Weg, um die Pfoten warm zu halten.'
		},
		flower: {
			name: 'Duftnase',
			fact: 'Manche würden sie verträumt nennen. Sie nennt es fokussiert aufs Wesentliche.'
		},
		tennis: {
			name: 'Tennis-Ass',
			fact: 'Ruft bei jedem Ball „Out“, auch bei seinen eigenen.'
		},
		garden: {
			name: 'Gärtnerin',
			fact: 'Der einzige Waschbär mit grünem Daumen.'
		},
		butterfly: {
			name: 'Schmetterlingsjägerin',
			fact: 'Ist sich sicher, dass ihr Netz ein Loch haben muss.'
		},
		fishing: {
			name: 'Angler',
			fact: 'Wartet seit Dienstag auf einen Fisch am Haken. Welcher Dienstag, weiß niemand mehr so genau.'
		},
		sweets: {
			name: 'Naschkatze',
			fact: 'Hat in jeder Tasche eine Notfall-Schokolade. Erlebt viele Notfälle.'
		},
		trash: {
			name: 'Mistkübel-Inspektor',
			fact: 'Leitet die Qualitätskontrolle.'
		},
		beach: {
			name: 'Strandprofi',
			fact: 'Legt um sieben in der Früh ihr Handtuch hin. Seitdem hat sie sich nicht bewegt.'
		},
		'water-pistol': {
			name: 'Wasser marsch!',
			fact: 'Schwört, dass er sie nur zum Blumengießen anfüllt.'
		},
		lemonade: {
			name: 'Frisch gepresst',
			fact: 'Hat schon als kleines Kind vom eigenen Limonadenstand geträumt.'
		},
		coffee: {
			name: 'Erst mal Kaffee',
			fact: 'Ist kein Morgenwaschbär. Ansprechbar erst ab der dritten Tasse Kaffee.'
		},
		laptop: {
			name: 'Homeoffice',
			fact: 'War das ganze Meeting lang stummgeschaltet. Bemerkt hat es noch niemand.'
		},
		friday: {
			name: 'Feierabend',
			fact: 'Hoch die Hände, Wochenende!'
		},
		midnight: {
			name: 'Mitternachtssnack',
			fact: 'Du hast nichts gesehen!'
		},
		woken: {
			name: 'Aufgeweckt',
			fact: 'Hat gerade so schön geträumt. Danke für nichts.'
		},
		thief: {
			name: 'Robin Hood',
			fact: 'Bestiehlt nicht nur die Reichen.'
		},
		unicorn: {
			name: 'Einhorn',
			fact: 'Taucht auf, wenn du am wenigsten damit rechnest.'
		},
		paintball: {
			name: 'Paintball',
			fact: 'Sieht seinen Körper als Leinwand.'
		},
		travel: {
			name: 'Entdeckerin',
			fact: 'Warum Google Maps verwenden, wenn man sich auch verlaufen kann?'
		},
		babysitting: {
			name: 'Babysitterin',
			fact: 'Bringt jedes Baby zum Schlafen, nur sich selbst nicht.'
		},
		bubbles: {
			name: 'Seifenblasen-Profi',
			fact: 'Man ist nie zu alt für Seifenblasen.'
		},
		chess: {
			name: 'Großmeister',
			fact: 'Schachmatt!'
		},
		feast: {
			name: 'Vielfraß',
			fact: 'Nimmt „All you can eat“ immer wörtlich.'
		},
		wizard: {
			name: 'Kleiner Zauberer',
			fact: 'Stattet auch manchmal Muggeln einen Besuch ab.'
		},
		handyman: {
			name: 'Heimwerker',
			fact: 'Hat das Regal repariert. Drei Schrauben sind übrig geblieben.'
		},
		'secret-agent': {
			name: 'Geheimagent',
			fact: 'Ist auf geheimer Mission. Die Mission ist der Kühlschrank.'
		},
		meditating: {
			name: 'Ruhepol',
			fact: 'Andere nennen es faul. Er nennt es Achtsamkeit.'
		},
		candle: {
			name: 'Kerzenschein',
			fact: 'Wollte es für die Gäste gemütlich machen. Jetzt ist auch die Feuerwehr da.'
		},
		'red-panda': {
			name: 'Roter Panda',
			fact: 'Bestimmt kein Waschbär.'
		},
		safari: {
			name: 'Safari',
			fact: 'Hat im Garten schon drei Löwen gesichtet. Der Nachbar meint nur, sie soll seine Katzen in Ruhe lassen.'
		},
		'face-mask': {
			name: 'Wellnesstag',
			fact: 'Man gönnt sich ja sonst nichts.'
		},
		puppies: {
			name: 'Welpensitter',
			fact: 'Gibt die Welpen auch ganz bestimmt wieder zurück.'
		},
		wine: {
			name: 'Sommelier',
			fact: 'Ein Achterl ist immer noch gegangen.'
		},
		snooze: {
			name: 'Schlummertaste',
			fact: 'Sieht 07:00 eher als Vorschlag.'
		},
		socks: {
			name: 'Socken-Detektivin',
			fact: 'Noch keinen Fall gelöst. Hauptverdächtig bleibt die Waschmaschine.'
		},
		fruit: {
			name: 'Vitaminbombe',
			fact: 'Nimmt „Iss jeden Tag den Regenbogen“ sehr genau.'
		},
		juggling: {
			name: 'Jongleur',
			fact: 'Hält drei Bälle in der Luft. An guten Tagen vier. Vasen hat er keine mehr.'
		},
		bath: {
			name: 'Badenixe',
			fact: 'Je mehr Schaum, desto besser.'
		},
		mushrooms: {
			name: 'Schwammerlsucher',
			fact: 'Kennt jedes Schwammerl im Wald. Das rote mit den Punkten kommt wieder zurück, versprochen.'
		},
		tea: {
			name: 'Teatime',
			fact: 'Die Teekanne macht den Tee? Hier wohl eher ein leidenschaftlicher Waschbär.'
		},
		knitting: {
			name: 'Warm eingepackt',
			fact: 'Hält den Weltrekord für den längsten gestrickten Schal.'
		},
		valentines: {
			name: 'Valentinstag',
			fact: 'Love is all you need.'
		},
		fasching: {
			name: 'Fasching',
			fact: 'Geht jedes Jahr als Pirat. Sucht noch immer den Schatz vom letzten Jahr.'
		},
		easter: {
			name: 'Ostern',
			fact: 'Versteckt die Eier so gut, dass sie sie selbst nicht mehr finden kann.'
		},
		halloween: {
			name: 'Halloween',
			fact: 'Schnitzt den gruseligsten Kürbis der Gasse und fürchtet sich dann selber ein bisschen.'
		},
		christmas: {
			name: 'Weihnachten',
			fact: 'Bäckt 34 Sorten Weihnachtskekse und kostet natürlich von jedem Blech. Gründlich.'
		},
		'new-year': {
			name: 'Silvester',
			fact: 'Fängt um elf mit dem Countdown an, damit ja nichts schiefgeht.'
		},
		birthday: {
			name: 'Geburtstag',
			fact: 'Kommt nur einmal im Jahr, und nur für dich. Hat Kuchen mit.'
		}
	},

	/* ── The holiday pause (→ SPEC §5.5), in [4c] and [6a] ─────────────────── */
	away: {
		title: 'Verreist?',
		detail: [
			{ text: 'Pausiere ' },
			{ text: 'alle deine Aufgaben', strong: true },
			{
				text: ', solange du im Urlaub bist. Nichts gilt als überfällig und es kommen keine Erinnerungen.'
			}
		] as RichText,
		toggle: 'Verreist',
		backOn: 'Zurück am',
		shiftHint:
			'Aufgaben, die in der Zeit fällig werden, verschieben sich auf die Tage nach deiner Rückkehr.',
		pauseUntil: (date: string) => `Aufgaben pausieren bis ${date}`,
		updateUntil: (date: string) => `Pause ändern auf ${date}`
	}
};

/** Was der Service Worker selbst sagt (→ `en.ts`). */
export const workerCopy: typeof workerCopyEn = {
	push: 'Zu Hause braucht dich etwas.',
	pageTitle: 'Offline · Haushaltsheld',
	title: 'Du bist offline',
	copy: 'Diese Seite ist nicht auf deinem Handy gespeichert. Sobald du wieder online bist, ist sie da.',
	retry: 'Nochmal versuchen',
	home: 'Zur Startseite'
};
