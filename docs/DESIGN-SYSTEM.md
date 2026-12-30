# Design System

Source: [`design/Hearth.dc.html`](../design/Hearth.dc.html) — **open it in a browser and look
at it before building any screen.** Every token below was extracted from it and lives as a CSS
custom property in [`src/app.css`](../src/app.css). Components must use `var(--…)` — a raw hex
in a component is a bug.

Feel: soft paper background, white cards with hairline dividers, one sage green for actions,
terracotta for people & points, generous radii, Fraunces for anything display, quiet
uppercase micro-labels. Nothing shouts; even "overdue" is a calm tinted card.

## Light & dark

Every colour token is written **`light-dark(<light>, <dark>)`** — one line carrying both
answers, so a name can't be declared in one theme and forgotten in the other
(→ [DECISIONS #120](DECISIONS.md)). The switch is `color-scheme` alone: `light dark` on `:root`
follows the device, and `:root[data-theme='light'|'dark']` pins it, stamped server-side from the
`theme` cookie so the first paint is already right (→ [SPEC §10](SPEC.md)).

**Adding a token means adding both values.** A bare hex in `:root` is a token that silently
stays light at night — the same class of bug as a raw hex in a component.

Dark is not an inversion. Three rules decide a value:

- **Stay warm.** Every grey has more red in it than blue. Cool blue-greys read as "someone
  forgot", even on cream.
- **Depth is elevation.** A surface that comes forward gets _lighter_. Hence the toast, which
  inverts in light mode, instead lifts above `--card` and takes a hairline in dark mode.
- **Brand hues lift, content hues don't.** `--sage` goes `#47745a → #74a585` because the light
  green is barely 3:1 on a near-black — and `--on-sage` flips dark to follow. Member colours are
  household _content_ and never move, which is why `--on-member` exists as a theme-independent
  token rather than borrowing `--on-sage`.

**Contrast is part of the token** (WCAG AA, → [DECISIONS #398](DECISIONS.md)): words 4.5:1, icons
and the edges of controls 3:1, in both themes. These values are darker than the design files,
and `app.css` wins. The light greys are close together because nothing paler passes on the
paper, so rank text by size and weight. A member's colour as a word is
`color-mix(in srgb, <colour> 55%, var(--ink))`.

## Tokens (names → see `src/app.css` for values)

| Group      | Tokens                                                                                                                                                              | Used for                                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces   | `--bg` `--card` `--sunken` `--sunken-2` `--field` `--tabbar-bg/-border/-pill/-active`                                                                               | screen bg / cards / inset chips & wells / segmented track / inputs in sheets / the frosted tab bar, its hairline, pill and active label                                                                                                                                                                                                                                          |
| Text       | `--ink` `--text-2…5` `--text-disabled` `--icon-soft`                                                                                                                | 6-step ramp; `--text-5` for uppercase labels; `--text-disabled` for placeholders & struck items; `--icon-soft` for quiet icons, never words                                                                                                                                                                                                                                      |
| Sage       | `--sage` `--sage-tint` `--sage-row` `--sage-deep` `--on-sage`                                                                                                       | primary buttons, active tab, checked circles, selected chips, highlight rows                                                                                                                                                                                                                                                                                                     |
| Terracotta | `--terracotta` `--terracotta-tint` `--terracotta-deep`                                                                                                              | points (`+10`), second member, "due today" meta                                                                                                                                                                                                                                                                                                                                  |
| Money      | `--owed` `--owed-tint` `--owe`                                                                                                                                      | the expenses balance [9a]: sage = you are owed, terracotta = you owe — deepened for text in light, lifted in dark, each on a tint of itself                                                                                                                                                                                                                                      |
| Danger     | `--danger` `--danger-tint` `--danger-border` `--danger-deep` `--danger-soft`                                                                                        | overdue, destructive actions, badges; `-soft` = subtitle copy on a danger tint                                                                                                                                                                                                                                                                                                   |
| Heart      | `--heart`                                                                                                                                                           | a favourite recipe's heart (→ plan 40): warmer than `--danger`, so a loved recipe never reads as an error                                                                                                                                                                                                                                                                        |
| Info       | `--info-tint` `--info-border` `--info-soft`                                                                                                                         | the holiday banner [4a]; its title uses `--sage-deep`                                                                                                                                                                                                                                                                                                                            |
| Accents    | `--gold` `--gold-tint` `--gold-deep` `--on-gold`                                                                                                                    | crown / 1st place, and what an import asks about; `-deep` = text on the tint                                                                                                                                                                                                                                                                                                     |
| Members    | `--member-sage/-terracotta/-blue/-amber/-plum/-teal/-indigo/-rose` `--on-member`                                                                                    | avatar palette (onboarding colour picker) and the initial _on_ a member colour; all theme-independent                                                                                                                                                                                                                                                                            |
| Lines      | `--border` `--border-soft` `--divider` `--divider-sheet` `--border-dashed` `--control-border` `--focus-ring` `--track`                                              | input outlines / tab hairline / row dividers / dashed empties / a control that is off (tick, switch, radio) / the keyboard's ring / progress track                                                                                                                                                                                                                               |
| Cook mode  | `--cook-bg` `--cook-text(-2)` `--cook-muted` `--cook-faint` `--cook-placeholder` `--cook-sheet` `--cook-amber` `--cook-sage` `--cook-sage-text` `--cook-surface`    | the app's darkest screen in **both** themes (it goes deeper still in dark); `-surface` = the 10% white its chips and buttons fill with                                                                                                                                                                                                                                           |
| Toast      | `--toast` `--toast-text` `--toast-muted` `--toast-accent` `--toast-dot` `--toast-border` `--toast-press`                                                            | the undo bar [03]: inverted in light, _elevated_ above `--card` + hairline in dark — never bright at night                                                                                                                                                                                                                                                                       |
| Album      | `--season-any/-winter/-spring/-summer/-autumn` (+ `-ink` each) `--holo-1…5` `--holo` `--holo-ink` `--new-badge` `--on-new-badge` `--silhouette` `--silhouette-back` | the raccoon album's frames (plan 35): the season picks the hue, the theme only the shade; several seasons blend first → last; spring is pink so it can't pass for sage; `--silhouette` fills an unmet raccoon's outline (a mask, since `light-dark()` can't carry an opacity), `--silhouette-back` the same on Home's deck, lighter at night because a shadow would vanish on it |
| Buttons    | `--btn-dark` `--btn-dark-text` `--btn-dark-border`                                                                                                                  | `Button variant="dark"`, and the recipe view's "Cook" [7a] — a swatch of the screen it opens, so it stays dark in both themes rather than inverting                                                                                                                                                                                                                              |
| Type       | `--font-display` (Fraunces) `--font-body` (Figtree)                                                                                                                 | see scale below                                                                                                                                                                                                                                                                                                                                                                  |
| Radii      | `--r-input 14` `--r-button 16` `--r-block 16` `--r-card 20` `--r-card-lg 22` `--r-deck 11` `--r-sheet 28` `--r-chip 999`                                            | `--r-block` = grouped block: quick-add [03], sheet menus [7c], add-a-store [7g]                                                                                                                                                                                                                                                                                                  |
| Shadows    | `--shadow-card/-card-stacked/-button/-fab/-sheet/-modal/-knob/-tabbar/-toast`                                                                                       | `-knob` is the toggle's white knob; on dark all go black and carry further (a paper-tinted shadow vanishes on a dark canvas), and `-toast` is the one whose geometry changes too                                                                                                                                                                                                 |
| Overlays   | `--scrim`                                                                                                                                                           | behind sheets & modals                                                                                                                                                                                                                                                                                                                                                           |
| Layout     | `--page-pad 22px` `--tabbar-h 84px` `--timer-dock-h 0px` `--timer-dock-open-h 58px`                                                                                 | the shell swaps the dock height in while a timer is up; `.app-shell` and `FAB` both read it                                                                                                                                                                                                                                                                                      |

One token is set by components rather than `:root`: **`--input-surface`**. TextField is white on
the paper background and `--field` inside a white sheet [3a], so BottomSheet and CenterModal set
it on their panel and every field inside adapts (→ [DECISIONS #37](DECISIONS.md)). Member-tinted
surfaces (feed check circles, selected member chips) are `color-mix`ed from the member's colour
because only sage and terracotta have tint tokens (→ [#35](DECISIONS.md)).

## Type scale

Every `font-size` in the app is **`var(--fs-N)`**, a step from `src/app.css`: `N` is its size in
px at the phone's default text setting, and the value is built on `rem`, so it follows the
reader's own setting — Android's font size through `<meta name="text-scale">`, iOS Dynamic Type
through `-apple-system-body` (→ [DECISIONS #201](DECISIONS.md)). A bare `font-size: 13px`
anywhere in `src/` ignores the reader and fails `npm test` with its `path:line`.

The steps: **12 · 13 · 14 · 15 · 16 · 17 · 18 · 20 · 22 · 24 · 28 · 30 · 32 · 36 · 42 · 48 · 56**.
Each grows up to twice itself, but no step grows past 48px unless it starts there (the cook
timer, 56, stays put). From 16 up a step never renders under 16px, which is also why a field
you type into uses one of those: under 16px iOS zooms the page when the field takes focus
(`tests/conventions/input-size.test.ts`, [DECISIONS #200](DECISIONS.md)). The mockups were
drawn smaller than the app renders — **a design px × 1.1 maps to the step at or just above
it**, titles and display numbers to the nearest one (the design's 14px row → `--fs-16`, its
11px micro-label → `--fs-13`, its 30px page title → `--fs-32`).

- **Type grows inside the layout.** Unitless line-heights and `em` letter-spacing follow the
  text; paddings and icon sizes stay px on purpose. So a layout has to survive 200%: let a row
  wrap (the trailing part drops under, `margin-left: auto` keeps it right) instead of setting
  `nowrap` on words that matter, size a column that holds a word in `em`, and never fix the
  height of a box with text in it. Headings break a word wider than their line (`overflow-wrap:
anywhere` in app.css). `tests/visual/text-size.spec.ts` opens every screen at 200%, in English
  and German.
- **A box that can't grow** — a 16px badge, the tab bar, a four-way segmented control, the
  week strip's seven columns — stops its text lower: `min(var(--fs-N), <px>)`, the cap never
  under the step's own default. Native tab bars and segmented controls don't follow the
  system size either. Use it for a box, not to dodge a wrap.

| Style             | Font            | Step / weight                                       | Example                   |
| ----------------- | --------------- | --------------------------------------------------- | ------------------------- |
| Page title        | Fraunces 600    | `--fs-32`                                           | "Shopping", "Tasks"       |
| Greeting          | Fraunces 600    | `--fs-30` / 1.05                                    | "Good morning, Lukas"     |
| Sheet title       | Fraunces 600    | `--fs-24`                                           | "Add item", "New task"    |
| Card/recipe title | Fraunces 600    | `--fs-20`–`22`                                      | dinner card, recipe cards |
| Display numbers   | Fraunces 600    | `--fs-28` (stats) · `42` (invite code) · `56` timer |                           |
| Body              | Figtree 500–600 | `--fs-17`                                           | list rows                 |
| Meta              | Figtree 400–600 | `--fs-14`–`15`, `--text-4`                          | "Weekly · due today"      |
| Micro-label       | Figtree 700     | `--fs-13`, uppercase, ls .1–.12em, `--text-5`       | "GROCERY", "INVITE CODE"  |
| Cook step         | Fraunces 600    | `--fs-36` / 1.22                                    | step text                 |

## Recurring components (build once in `lib/components/ui`, reuse everywhere)

All of `ui/` is listed here. Feature components (`cooking/`, `shopping/`, `expenses/` …) are named
only where they settle a design question another screen could meet; the rest explain themselves in
their own header comment. What has one home and must not be written out again, and the home it has,
is in `tests/conventions/shared-parts.test.ts` (→ DECISIONS #384).

Built so far — plan 01: **Button · TextField · Avatar · ColorPicker** + `shell/Screen` (the
480px page shell for onboarding/login). Plan 02: **Card · AvatarStack · CheckCircle · Chip ·
SegmentedControl · Toggle · ProgressBar · Banner · EmptyState · FAB · BottomSheet ·
CenterModal**, plus `shell/TabBar` · `shell/PageHeader` and the bespoke icons in
`components/icons/`. Plan 03: **Select · Stepper** + `shell/SubHeader`. Plan 04: **DateField**. Plan 31: **CodeInput**. The recipe fixes of 2026-12-08: **ActionBar**.
Plan 05: **RowGroup**, `Banner` gained an acting/dismissable form, plus the feature component
**`components/EnablePush`** (the push permission state machine, in a Settings row; Home's card is
**`PushPrompt`**, and **`settings/SwitchRow`** is the label, line and switch that `PrefRow` and the
onboarding step share, → SPEC §1.5b). Plan 07: **SearchField**, and `RowGroup` gained the `surface="sunken"`
variant the in-sheet menus [7c] are built from. Plan 09 added no primitives of its own — the
completed feed is the feature component **`components/tasks/HistoryRow`**, composed from RowGroup ·
CheckCircle — but `RowGroup` also gained `list`. Plan 10: `BottomSheet` gained `lead` +
`subtitle`, `StepHeader`'s `step` became optional, and **`components/AwayControl`** joined
`EnablePush` at the top of `components/` (the holiday pause, shared by [4c] and [6a]). Plan 08
added no `ui/` primitive but gave **`BottomSheet` and `Stepper` a `tone="dark"`** for the
cook-mode sheets [7b], and the cook screen's own parts are feature components in
`components/cooking/` — **`CookStepText`** (the amber ingredient underlines), **`CookTimerRing`**
[7h], **`CookTimerBar`** (the compact chip on other steps), **`CookAllIngredients`** (the step's
Ingredients tab, which replaced the `IngredientsPeekSheet` [7b], → DECISIONS #346) and
**`SetTimerSheet`** — driven by the `CookTimer` state machine in `lib/cook-timer.svelte.ts` — and
**`TimerWarningSheet`**, which says when a started timer rings (→ DECISIONS #360).
Extend these rather than forking a variant; look at them side by side at **`/dev/kit`** (dev-only
gallery, → [DECISIONS #39](DECISIONS.md)) and add to it when you add a component. `BottomSheet` gained `action` (a header control in place of the ×, All activity's "Clear all" [9f]).

**`shell/OfflineBar`** is the one line on top of every screen while there is no connection
("Offline, as of 14:32"), `--sunken-2` on a page and `--cook-surface` in cook mode, in the flow so
it covers nothing. **`shell/OfflineNotice`** is the undo toast's pill without a button, saying why
a tap was refused. Offline every button that would change something is faded to 0.45 by one rule in
`app.css`, the FAB greyed instead because it floats over the list (→ DECISIONS #368, SPEC §8).

Work after the twelve plans added three more feature components in `components/cooking/`, none of
them `ui/` primitives, so `/dev/kit` is unchanged. **`TimerDock`** — no props; it reads the
`cookTimers` singleton and renders one row however many are running, fixed above the tab bar at
`z-index: 11` with the tab bar's own `left: 50%` / `max-width: 480px` framing,
sage while running and terracotta with a separate dismiss button once it rings
(→ [DECISIONS #104](DECISIONS.md)). **`CookTimerBar`** grew a `recipeId` prop and split into a
wrapper holding a jump control (a `<button>` for this recipe, an `<a>` for another) plus its own
44px × — a button inside a button is invalid, and which timers get a bar is now the page's call
rather than the component's. **`IngredientSheet`** — a tap on an ingredient of the recipe
form or the import's review opens it; it carries no `name` on any field and is mounted outside the
`<form>`, because the form posts its own hidden fields (→ [DECISIONS #100](DECISIONS.md)). The store shape it all rests
on — one singleton, N dumb readers — is what any future state that outlives a single screen
should copy.

Plan 29 lifted the undo bar's shell into **`ui/UndoToast`** (message as `RichText`, its own form
action and fields, an optional icon), so shopping's tick and an expense's delete raise the same
toast (plan 35 gave `ui/CenterModal` a `bare` panel for content that is its own surface, the
raccoon card; `components/album/` holds `AlbumProgress`, `AlbumTile`, `RaccoonCard`,
`RaccoonCardModal` and `Silhouette`); `shopping/UndoBar` is now a thin wrapper. The expenses screens added
`components/expenses/` — `BalanceCard`, `ExpenseRow`, `CategoryIcon`, `AmountField` (the hero
amount, in the display face), `DateRow`, `ExpenseSheet`, `SplitSheet`, `SettleSheet`,
`ExpenseSettingsSheet` — plus `icons/ReceiptIcon` for the fifth tab, drawn in
`design/Expenses.dc.html`. Every amount uses `font-variant-numeric: tabular-nums`, so columns of
money line up. Plan 30 added `RepeatRow` (the Repeats row, a native select over the row like
`DateRow`'s date input; `DateRow` gained `upcoming` for a series' "Next one"), `SeriesSheet`
[9h-stop], `series.ts` (how a series' rule is said) and `icons/RepeatIcon`, the two-arrow mark on
a repeating row, in the detail's pill and in the ••• menu.

**`ui/SwipeViews`** (DECISIONS #208) is the one way a screen pages under a sideways swipe: wrap
the area under a navigating `SegmentedControl`, hand it the switch's own `options` and `value`,
and it follows the neighbouring option's link (`lib/swipe.ts` holds the gesture and `neighbour`).
`fill` stretches it down to the tab bar for a page shorter than the screen (Tasks' two views);
Cooking leaves it off because its library below doesn't page. It draws nothing.

Shopping later gained three more feature components in `components/shopping/`, again no `ui/`
primitives. **`UndoBar`** — "**Tomatoes** checked off · Undo" for five seconds after a tick
(→ [DECISIONS #107](DECISIONS.md)), drawn by `ToastShell`, posting `?/toggle`. It is **the app's one inverted surface** — a toast
must not read as a row, and in an all-cream UI only inverted ink does that; the `--toast*` tokens
are `--ink` warmed with cook mode's off-white text and a sage lifted to clear AA on the dark.
**`ListCard`** (plan 36, [L1] [L5] [L7], → [DECISIONS #264](DECISIONS.md)) replaced the store
groups and `BoughtSection`: one `--card` per list at `--r-card`, a header button that folds it
(a 38px `--sage-tint` icon well, the name at `--fs-18`/600, a chevron, the open count, or a ✓
in `--sage-deep` when all is done), and a 34px `--sunken` corner link that opens the list (its
`::after` grows the target to 44). Its foot is "✓ {n} bought" at `--fs-15`/600 `--text-4`,
unfolding the struck rows, which are the ordinary `ShoppingRow`. An add to a folded or hidden
card flashes it once with a 2px `--sage` ring. **`ListIcon`** draws a list's icon from the
fixed twelve lucide glyphs; **`ListSheet`** is New list / Edit list (name, a 6×2 grid of icon
radios: `--field`, picked `--sage-tint` with an inset 2px `--sage` ring). The add field
(`QuickAdd`) leads with the target list's 32px icon well, a button with a caret that opens the
list menu (`--card`, `--shadow-modal`, 50px rows); on an opened list the well is plain.
**`SuggestionList`** — the names an add field offers under
itself [03] [3a]: a `role="listbox"` of `role="option"` **buttons** (a real tap target and a real
click event; out of the tab order, since the field keeps focus and drives them through
`aria-activedescendant`), absolutely positioned so it floats instead of shoving the page down, on
`--card` with a `--border-soft` hairline and `--shadow-card`. The behaviour behind both fields —
what to offer, what the keyboard is on, when the list is up — is `lib/item-suggest.svelte.ts`,
a closure rather than a class because everything in it derives from the caller's two values.
In a sheet, `shopping/SuggestField` is a TextField with all of it wired up.

The recipe editor was rebuilt by plan 46 to `design/sketches/recipe-rebuild.html` (E1–E3b),
again without a `ui/` primitive: its parts are feature components in `components/cooking/`
(→ DECISIONS #327). Ingredient rows sit in a `--card` block at `--r-card` with a `DragGrip`
(as on a list) and a foot add field with a 24px
`--sage-tint` plus; part headings are Fraunces `--fs-20` with a 44px ✎. A step is a card whose
two **action rows** (label left, value right, chevron, ≥ 48px, `--divider` between) say what they
hold; its ⋯ opens a `--shadow-modal` menu of 48px rows. **`UnitPanel`** is a grid of 46px
`--sunken` tiles (four across for the units, three for the counting words), picked `--sage` /
`--on-sage`, a household's own word outlined with `--border-dashed`. **`StepLinkSheet`** shows
the step at `--fs-20`, a linked word underlined 2.5px in `--gold`, a suggestion dotted, a linked
amount in `--gold-deep` (new, light and dark), its switch a `--gold-tint` pill (struck out on
`--sunken` when it stays as written). "Add part" and "Add step" are 48px dashed
`--border-dashed` buttons.

- **Button** — primary (sage bg, white 700 16px, `--r-button`, `--shadow-button`), secondary
  (white, 1.5px `--border`), danger (only in confirm dialogs), dark (`--ink` bg — "Start cook
  mode"). Full-width by default; renders an `<a>` when given `href`.
- **RoundButton** — one icon in a 38px circle on the card surface (`--card`,
  `--shadow-card`, `--text-4`), pressed at 0.97 (off under reduced motion); an `<a>` when given
  `href`, and an `aria-label` always. Expenses' ••• menu and Home's gear to Settings (→
  DECISIONS #266); the parent positions it. An invisible 3px rim makes the tap area 44px
  without moving anything, so keep 3px clear of other controls (→ DECISIONS #281).
- **TextField** — uppercase micro-label + white field, `--r-input`, sage border on focus,
  `error` prop for the message a failed form action sends back.
- **FormError** — why a form was refused: `--fs-15` in `--danger-deep`, `role="alert"`, nothing at
  all without a `message`. `id` ties it to a field's `aria-describedby`, `margin` is the caller's
  gap, `box` puts it on `--danger-tint`. The state behind it (busy, the sentence, the field it is
  about) is `sheetSubmit` in `lib/form-submit.svelte.ts`, which every plain sheet form uses.
- **RichText** — a sentence from the catalog with its strong words in `<strong>` (`parts`). Inline
  text and nothing else: the caller styles `:global(strong)`.
- **ToastShell** — the inverted pill above the tab bar and the timer dock, 480px column, `rise`:
  UndoToast, LiveNotice and OfflineNotice are this with their own icon, button and timing.
  A `RichText` message stays on one line, a string may wrap; `overSheets` puts it on top of an open
  sheet.
- **`.sr-only`, `.micro-label`** (classes in `app.css`) — text for a screen reader alone, and the
  uppercase label over a field or group. A place adds only its margins. The labels spaced 0.12em,
  or in another colour, are still their own.
- **CodeInput** — a one-time code as a row of boxes, one digit each, with TextField's micro-label
  (the sign-in code [5a]). One real input laid invisibly over the boxes, so iOS code autofill,
  pasting "123 456" and screen readers all see one field; digits only; `oncomplete` fires on the
  last digit; `invalid` outlines every box (→ DECISIONS #184).
- **ColorPicker** — the member palette (`$lib/member-colors`) as a radio group: 38px dots, six
  to a row, spread so the row ends where the fields above end (gaps capped at 16px on wider
  phones), the rest below from the left (→ DECISIONS #300); `taken` colours (each
  with its wearer's initial) render as that member's 38px Avatar and can't be picked, rather than a
  faded dot that reads as "broken" (→ DECISIONS #301).
  Pair it with a 52px Avatar preview [5c].
- **RowGroup** — the white block a settings-style list sits in: `--r-card`, `--shadow-card`, a
  `--divider` hairline between every direct child, corners clipped. Settings' sections [6a] and
  the members list [6b] are that shape, their rows `settings/SettingsRow` (leads somewhere, or
  states a fact) and `settings/SettingsAction` (does something); `surface="sunken"` is the same block _inside_ a white
  sheet — `--field`, `--r-block`, no shadow — which is what the ••• menus [7c] and the day
  picker are. Padding stays on the row, as with Card; a row that is a component draws its own
  internal dividers. `list` renders a `<ul>` instead of the `<div>` — for the groups whose rows
  really are a list (the history feed [8a], plan 10's members [6b]); its rows must then be
  `<li>`s, since an `<li>` outside a list element is invalid markup and the browser exposes it
  as a listitem belonging to nothing.
- **SearchField** — the rounded field the recipe library [7e] and the plan sheet [3d] open
  with: magnifier, a real `type="search"`, and our own × (WebKit's is invisible on a tint and
  Firefox has none). Same surface rule as TextField — white on paper, sunken in a sheet.
- **Card** — white surface only: `--shadow-card` + `radius="lg"` (22, dashboard cards) or
  `"md"` (20, list & tile cards); renders an `<a>` with `href`, and sets `--input-surface` so
  fields inside it sink. Padding belongs to the caller, because it varies card by card;
  internal rows split by `--divider` (13–14px vertical, 15–16px horizontal).
- **BottomSheet** — `bind:open`, `title`, optional `eyebrow` (uppercase, above), `subtitle`
  (under the title), a `lead` snippet (an avatar beside it, [6c]) and a `footer` snippet — a bar
  pinned to the panel's bottom edge while the content scrolls (the recipe filter sheet's live
  "Show 6 recipes", → plan 40); white, top radius
  `--r-sheet`, drag handle (38×5 pill `--border`), `--shadow-sheet`, `--scrim`. Native
  `<dialog>`: focus trap and Escape included, closes on scrim tap. Content is only mounted
  while open, so each opening starts from a clean form. While open it is sized to the
  `visualViewport`, so the panel rides above a phone's on-screen keyboard and scrolls in
  what is left (→ [DECISIONS #204](DECISIONS.md)). The handle and title row drag: down past a
  third of the panel (or a flick) closes, a short drag or an upward pull (stretches ≤28px)
  springs back with an overshoot; the body never starts a drag (→ [DECISIONS #205](DECISIONS.md)).
- **CenterModal** — completion celebration & confirms; same mechanics, `--r-sheet`,
  `--shadow-modal`, `dismissible={false}` for confirms.
- **ConfirmModal** — "really?" before anything that can't be taken back: `title`, `copy`, an `icon`
  snippet in a 60px round well, the button, and a quiet way back. `tone="calm"` (sage) for a question
  that destroys nothing. The button posts `action` with `fields`, or calls `onconfirm`, or leads to
  `href`; `error` says why it was refused under the question, which stays up. Every confirm in the
  app is this one but the tab switch in Features, drawn larger (64px) and without red.
- BottomSheet and CenterModal take `onclose`, heard once the dialog is closed, whichever way. A sheet the page mounts
  only while it is open needs nothing else; `bind:open` is for closing it from the inside, after
  a save, or for one that stays mounted. How a dialog opens, closes, answers Escape and locks the
  page behind it is **`ui/dialog.svelte.ts`**, once for both.
- **Avatar** — circle, member colour bg, white initial, sizes 20/26/32/36/44/52; `ring` +
  `ringColor` for the cut-out ring (`--bg` on screen, `--card` on a card); "empty" variant
  dashed `--border-dashed`, optionally wrapping an icon (the + on "waiting to join" [5d]);
  `guest` variant for a guest in Expenses: a disc tinted with their colour over `--card`, the
  letter and a 1.5px ring in it [G1] (→ SPEC §11.15). `AvatarStack` passes `guest` through.
  `hat` puts a `PartyHat` on it, for a birthday (→ SPEC §15); `AvatarStack` has `hats` for everyone.
- **AvatarStack** — overlapping avatars; overlap and ring width derive from `size`
  (36 → −12px/2.5px, 26 → −9px/2px), so pass the size and nothing else. `max` caps the discs
  drawn, the last one becoming a sunken "+N" (the standings strip passes 5). Always decorative;
  where the stack is the only place those people are named, screen readers must still hear
  who's in the household: Home's header wraps the stack in a `role="img"` named "Household:
  {names}" from the catalog (→ DECISIONS #266).
- **Chip** — pill `--r-chip`, 1.5px border; selected = sage bg/white. Pass a member `color` and
  selection switches to that member's tint + hairline + darkened label. Stores, effort,
  assignees, snooze presets. Extra attributes are forwarded, and `class` is merged rather than
  replacing the base class. Give it an `href` and it renders a **link** drawn as a chip — the
  recipe library's filter row (→ plan 40), where each chip is the address of the next list;
  `selected` then only paints it.
- **SegmentedControl** — `--sunken-2` track r13, active segment white r10 + `--shadow-card`;
  `bind:value` over `{value,label}` options. Give the options an `href` and it becomes real
  navigation instead (`<nav>` + `<a aria-current="page">`) — that's the Tasks tab's To do /
  History switch (→ [DECISIONS #53](DECISIONS.md)). Without one it is a group of buttons, one of
  them `aria-pressed` (→ [DECISIONS #391](DECISIONS.md)).
  `tone="dark"` is cook mode's "Step | Ingredients" switch: `--cook-surface` track r14,
  `--cook-sheet` active segment, 44px tall. An option's `count` adds a round badge after its
  label (amber on the active segment in the dark tone) (→ [DECISIONS #346](DECISIONS.md)).
- **Select** — TextField's shape around a real `<select>`: micro-label, `--input-surface`
  field, decorative chevron, optional `hint` line ("pcs · g · kg · ml · L …" [3a]). The hint is
  `aria-describedby`-linked to the `<select>`, so it is announced with the field rather than
  being a line only sighted users get.
- **DateField** — the same shape around a real `<input type="date">`: calendar icon, the value,
  and a `caption` reading it back in words ("Tomorrow · Jul 17" [3b]). The browser's picker
  button is stretched invisibly across the row, so tapping anywhere opens the picker — which is
  what the chevron in [3b] and [4c] promises.
- **Stepper** — − n + in a sunken well [3a]. The number is a real `<input type="number">`, so
  it posts with the form and takes a typed value; `clearable` makes the low end "nothing at
  all" (`null`, rendered as "—"), which is what an optional quantity needs.
- **CheckCircle** — 22–24px ring 2px `--border-dashed`; `checked` = accent fill + white ✓.
  `tinted` is the feed variant [8b]: member-coloured wash + coloured ✓, no ring. Purely
  visual — the row around it owns the button semantics.
- **Toggle** — 44×26, sage on / `--border-dashed` off, white knob. A visually hidden real
  checkbox, so it keyboards and submits inside a form action. The track is `pointer-events:
none` — the knob's `transform` otherwise paints it over the input and swallows the tap
  (→ [DECISIONS #51](DECISIONS.md)).
- **DragGrip** — what a row in a `dragHandleZone` is dragged by: six dots in `--text-5`, 44px wide
  and as tall as the row, all of it live. A list's items, a recipe's ingredients, the tab order.
  Children become part of the grip, for a row with nothing on it to tap. The row in hand lies on `--card` at `--r-block` with
  `--shadow-modal` (`app.css`). The only place
  `use:dragHandle` may stand, and never a `<button>` (→ [DECISIONS #370](DECISIONS.md)).
- **MoveArrows** — up and down, 44px each, off at the ends: sorting without dragging, in Manage
  lists and the tab order. `onmove` for plain buttons, else they submit the form around them.
  When the pressed one goes off at the end, the other takes the focus.
- **MoveRow** — those arrows in a row's sheet, `--field` at `--r-block`: "Place in the list", "3 of
  8", up, down. For a list whose rows have room for a grip only (→ [DECISIONS #392](DECISIONS.md)).
- **`.clips`** (`app.css`) — on every block with `overflow: hidden` that has something to focus at
  its edge: draws the rings inside, where they aren't cut off
  (→ [DECISIONS #389](DECISIONS.md), `tests/conventions/focus-ring.test.ts`).
- **`popMenu`** (`lib/pop-menu.ts`) — the action of a ••• menu: closes on a tap outside, on Escape
  (back to its button) and when Tab leaves it. Plain buttons and links inside, no `role="menu"`.
- **EmptyState** — 88px icon well (`--sunken`, r26), Fraunces 21px title, `--text-4` copy,
  free-form `action` snippet ([7f] pairs starters with a button).
- **ActionBar** — a screen's primary action at the bottom of the column (DECISIONS #351):
  sticky, so it rides at the end of the page's flow and never covers the last row, lifted
  above the tab bar and the timer dock (`--tabbar-h` + `--timer-dock-h` + the safe area), the
  page fading out under it (`--bg` gradient). Holds a full-width `Button`. Used by the recipe
  editor and the import review; no screen keeps its primary action top right.
- **FAB** — 54px sage circle, `--shadow-fab`, above the tab bar and pinned to the 480px
  column's right edge, not the viewport's.
- **TabBar** — Home plus the tabs it is given (`tabs`, → SPEC §14; icons in `shell/tab-icons.ts`,
  shared with Settings' Features and Tab order sheets), spaced evenly below four; fixed, 84px,
  `--tabbar-bg` + `backdrop-filter: blur(18px)`, top hairline `--tabbar-border`. An idle tab is its
  23px outline icon in `--text-5`; the active one fills it in sage, shows its label (`--fs-15`/600,
  `--tabbar-active`) and wears a `--tabbar-pill` that slides from tab to tab.
  Badge: `--danger` pill, `--fs-12`/700, 1.5px `--card` ring. Bottom-centred on the shell, so it
  lines up with the column on a desktop window.
- **PageHeader** — the title line a tab opens with: Fraunces `--fs-32` + a baseline-aligned `meta`
  caption ("2 of 9 done") and/or an `actions` snippet, grouped together on the right. With a
  `mascot` (Shopping, Cooking, Tasks + History, Expenses) the tab's raccoon stands 88px tall left
  of the title; the caption moves under the title (one line, ellipsis) and title, caption and
  actions are bottom-aligned on the raccoon's feet.
- **SubHeader** — one level down [7g] [6b]: back chevron, Fraunces `--fs-22` title, `--fs-14` subtitle.
- **Banner** — tinted card: `danger` (overdue [4e]) or `info` (holiday [4a]); icon tile, title,
  detail, optional action pill. With `href` the whole card is the link; with `onclick` the pill
  is a real button (`disabled` greys it mid-flight) and with `ondismiss` a trailing × appears —
  either of those keeps the card itself inert, since a button inside a button is invalid
  (→ [DECISIONS #57](DECISIONS.md)). **`choices`** is the fourth shape, for a banner that _asks_
  rather than points: named answers on a row of their own under the text, because a second
  answer that reads "Remind me tomorrow" was never going to fit a 60px pill (the shop-closure
  notice, → [DECISIONS #131](DECISIONS.md), [SPEC §3.6](SPEC.md)). One shape per banner — pick
  the pill or the row, not both.
- **ProgressBar** — 9px track `--track`, fill sage or its `color`: a checklist, the album, sorting recipes.
- **Copy comes from `$lib/i18n`, never from a literal** — including the labels the kit supplies
  itself (BottomSheet's ×, SearchField's placeholder, Stepper's ± , ColorPicker's palette
  names). A component that takes a label as a prop keeps taking it; the _default_ is a catalog
  lookup, so nothing here is bilingual by accident. German is ~15–30% longer than English:
  rows wrap rather than truncate, and nothing in the kit assumes a label's width. Copy has no
  em dashes: a full stop, comma or colon, and a short "-" only where nothing else reads right
  (convention test in `i18n.test.ts`, → [DECISIONS #204](DECISIONS.md))
  (→ [DECISIONS #93](DECISIONS.md), [SPEC §9](SPEC.md)).
- **CookTimerRing** — 220px, 10px stroke, `--cook-sage` on `--cook-surface`, `--cook-amber` once it rings.

**No new primitive for the feedback sheet** (plan 16): `components/settings/FeedbackSheet`
composes `BottomSheet` · `SegmentedControl` · `Button` around a locally styled `<textarea>`,
borrowing `TextField`'s field/label/error shape so a sheet holding both doesn't read as two
design systems. There is no `ui/TextArea` — the app's other textareas are local for the same
reason — so `/dev/kit` and this inventory are unchanged. Note `SegmentedControl` posts nothing of
its own: a form that needs its value needs a hidden input alongside it.

## Said aloud

What a screen reader needs beyond the pixels (→ [DECISIONS #393](DECISIONS.md), SPEC §8).

- **It happened → `announce()`** (`lib/announce.svelte.ts`), in words from the catalog's `said`.
  `announceWhen` is for a line that appears, `announceChange` for one that was there and changes.
  `sheetSubmit` won't compile without `said`: the sentence, or `null` when something else says it.
  The words end up in `ui/LiveRegion`; the root layout has one and so has every open `BottomSheet`
  and `CenterModal`, because a modal dialog silences the page behind it. No `role="status"` or
  `aria-live` anywhere else (`tests/conventions/announce.test.ts`).
- **It was refused → `FormError`**, or `role="alert"` on the line. When it is about one field, the
  field has `aria-invalid` and `aria-describedby` with the error's id.
- **A name starts with what is on the screen.** Leave a row's content to speak and add the rest in
  an `.sr-only` span ("Edit"). An `aria-label` replaces everything inside it, and somebody who
  says "tap Milk" to their phone is no longer understood when Milk isn't in it.
- **A colour that means something is also a word**: the turn behind a chore's stripe, the
  ingredient a word in a step is linked to.
- **A switch says the line under it**: `Toggle` takes that line's id as `describedby`.
- **`shell/ErrorPage`** is what both `+error.svelte` show, on the page's own ground: the raccoon's
  head at 96px, the title as `h1` at `--fs-24`, one line in `--text-3`, the buttons
  (→ [DECISIONS #394](DECISIONS.md)). `src/error.html` is the last resort: no tokens, no files,
  both languages.

## Icons

`@lucide/svelte`, defaults matched to the design: `size 23` in the tab bar (else 16–20),
`stroke-width 1.9`, round caps/joins.

Seven shapes are drawn in the design files rather than by Lucide and live as components in
`src/lib/components/icons/` — **HomeIcon · BasketIcon · ChefHatIcon · ChecklistIcon ·
ReceiptIcon** (the tab bar, reused on the screens; `filled` is the active tab's), **CrownIcon**
(1st place, filled) and **RepeatIcon** (a recurring expense). They take `size` and
`strokeWidth` and inherit `currentColor` (→ [DECISIONS #40](DECISIONS.md)).

Static art lives in `src/lib/assets/`: `google-g.svg`, Google's own mark for the sign-in button,
and `mascot/` — the raccoon, generated by `npm run icons` from the masters in `artwork/raccoon/`
(never edited by hand; → DECISIONS #211, #215): `shopping` · `cooking` · `tasks` · `expenses`
beside each tab's title, `head` on the login and join screens, Home's `welcome-a`/`-b`
(greeting), `reminder-upcoming`/`-overdue` (on the next-chore card; → DECISIONS #213) and the
day-dependent `birthday` · `christmas` · `new-year` · `easter` · `halloween` · `valentines` ·
`sleeping` (picked by `lib/utils/raccoon.ts`; → DECISIONS #216) and the everyday `beach` ·
`garden` · `fishing` · `snow` · `cold` · `tea` · `reading` · `sports` it
draws per member by season and time of day (→ DECISIONS #219, #220, #232; the list is
`artwork/raccoon/mascots.json`, new ones come in through `/raccoons`), and Settings' `settings` (on the
profile card) and `move-out` (on the sign-out / leave group; → DECISIONS #217). All of these are
upper bodies cut flat at the waist, made to sit on a card's top edge: the raccoon is positioned
absolutely 2px below its box's bottom, and the card after it is lifted (`position: relative;
z-index: 1`) so the cut never shows. Home's rotating raccoon is placed by its **body**, not
its picture's edge (`MASCOTS[name].body`, → DECISIONS #224), so every pose sits in the same spot. A master that comes rounded at the bottom is cut
straight before `npm run icons`; `tests/conventions/mascot-perch.test.ts` refuses a perched pose
that isn't (→ DECISIONS #218). Show one with
**`ui/Mascot`** — `<Mascot name="tasks" height={88} class="art" />` — never a bare `<img>`: it
sets `alt=""`, both dimensions (the width from the file's aspect ratio, so nothing shifts while
it loads) and async decoding; place it with `:global(.art)` under a selector of your own. The
art has its own colours, like the member palette, and is the same in both themes.

## Motion & feel

- Sheets slide up 200–250ms ease-out; scrim fades. Svelte `transition:` is fine.
- Checking items/tasks: instant optimistic UI, subtle scale on the check circle.
- Completion modal pops (scale .95→1). No confetti — the design celebrates with words.
- Respect `prefers-reduced-motion`.

## Layout rules

- One column, `--page-pad` horizontal padding, max-width 480px centered (`.app-shell`).
- Scroll area leaves `--tabbar-h` + `--timer-dock-h` bottom padding (+ safe-area-inset-bottom);
  the shell sets the dock term to `--timer-dock-open-h` while a timer is running, and the FAB
  reads the same pair so it never sits on the dock.
- Cook mode hides the tab bar entirely and uses the dark tokens.
- Touch targets ≥ 44px; the whole list row is tappable, the check circle is its own target.
