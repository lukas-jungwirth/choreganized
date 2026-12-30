# Data Model

Schema source of truth: [`src/lib/server/db/schema.ts`](../src/lib/server/db/schema.ts)
(Drizzle, SQLite). Migrations in `src/lib/server/db/migrations/` (`npm run db:generate` after
schema changes). This doc explains the _shape_ and the _lifecycle algorithms_ that operate on it.

```
user ─┬─ session / account / verification        (Better Auth)
      ├─ push_subscriptions                      (per device)
      └─ members ─┬─→ households
                  │      ├─ stores ──→ shopping_items / shopping_suggestions
                  │      ├─ pantry_staples           (what it doesn't need to buy)
                  │      ├─ recipes ──→ recipe_ingredients / recipe_steps / recipe_tags
                  │      │                     └─ recipe_step_ingredients ─┘
                  │      ├─ household_units          (its own words to count in)
                  │      ├─ meals (→ recipes, one row per dish, several per date × slot)
                  │      ├─ tasks ──→ task_completions (snapshots)
                  │      ├─ cook_timers
                  │      ├─ ai_connections          (primary + backup provider keys)
                  │      ├─ feedback                (mirrored to a GitHub issue)
                  │      └─ ledger_people ─→ expenses ──→ expense_shares
                  │           │  (one per membership,  └─→ expense_recurrences (series it came from)
                  │           │   outlives it)                └─ expense_recurrence_shares
                  │           └─ (payer and people of a series)
                  ├─ holiday_notices             (per member × shop closure)
                  ├─ birthday_notices            (per member × housemate's birthday)
                  └─ raccoon_sightings           (per member × Home raccoon, the album)
```

## Core principles

1. **Everything is household-scoped.** All app tables carry `householdId`; every query filters
   by it (enforced via the `requireMember` guard — see ARCHITECTURE.md). SQLite has no RLS; the
   service layer is the boundary.
2. **Identity vs. profile.** `user` is the Better Auth identity (Google or an email code).
   `members` is the household profile (display name of up to 20 characters, colour, role,
   notification prefs, away state). UI always shows member data, never user data. v1 enforces one household per
   user (`members_user_unique` index) — drop that index to unlock multi-household later;
   nothing else assumes it.
3. **Calendar dates are TEXT `YYYY-MM-DD`** in the household's timezone (`households.timezone`,
   captured at creation). "Due Thursday" is a calendar concept: comparing/adding days happens on
   date strings (lexicographic compare works), _never_ through UTC Date conversions. Instants
   (completions, checks, timers, reminders) are integer ms timestamps.
4. **History survives deletion.** `task_completions` snapshots `taskName` + `memberName` and
   references tasks/members with `ON DELETE SET NULL`. Deleting a task, removing a member or a
   member leaving never rewrites history or the leaderboard ("points stay with the house").
   Same idea: `meals.title` snapshots the recipe name so deleting a recipe keeps the plan
   readable.

## Table notes

### `households`

- `inviteCode`: the single active invite (`NULL` = revoked). Generated from a non-ambiguous
  alphabet (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, 6 chars, `crypto.getRandomValues`). Displayed
  with a dash (`7K4-P2`), stored/compared without, case-insensitive (store uppercase).
  Replaced, unless `NULL`, in the transaction of every departure (→ [DECISIONS #381](DECISIONS.md)).
- `timezone`: IANA name; drives "today", reminder mornings, and the leaderboard month.
- `aiInstructions` (migration 0015, → plan 22): the household's standing instructions for every
  AI import, ≤ 300 chars, whitespace collapsed and control/bidi characters stripped on write
  (`$lib/ai.ts` `cleanInstructions`); `NULL` = none. Owner-only, like the connections.
- `tabsOff` (JSON, migration 0034, → SPEC §14, [DECISIONS #361](DECISIONS.md)): the tabs the
  household does without, as what is **off**, default `[]`. Owner-only, never all four
  (`services/tabs.ts` `setTab`). Ask `isTabOff(householdId, tab)`.
- ~~`recipeWording`~~ (migration 0016, → plan 24) was **dropped by migration 0030** (plan 44,
  DECISIONS #317). Recipes imported with it keep their names.

### `ai_connections` (→ plan 20, SPEC §6)

- At most two rows per household, `UNIQUE(householdId, slot)`: `slot = 'primary'` is what every
  AI feature calls; `'backup'` gets the same request when the primary fails
  (→ `server/ai/run.ts`). No row means AI features are off. Removing the primary promotes the
  backup; saving a "backup" with no primary stores it as the primary.
- `provider`: `'gemini' | 'openai' | 'anthropic' | 'openrouter'` (→ `$lib/ai.ts`). `model` is the
  provider's own id, picked from its live list or typed — never a value the app ships.
- `apiKey`: **plaintext**, for #112's reason (a key that could decrypt it would live in the same
  single-tenant container). Server-only: Settings loads provider, model and a masked hint.
- `vision`: whether the model reads images, as its listing said when it was picked; `NULL` =
  unknown (a typed id), which photo import still tries. `false` is skipped for photos.
- Replaced plan 13's `households.gemini_api_key` in migration `0013`, which copies a non-blank
  key into a `primary` Gemini row on `gemini-flash-latest` before dropping the column — with a
  plain `DROP COLUMN`, never drizzle's table rebuild, whose `DROP TABLE households` would cascade
  inside the migrator's transaction.

### `members`

- `role`: `'owner' | 'member'`. Exactly one owner per household (app-enforced; "Make owner"
  transfers).
- `awayUntil`: holiday pause end date (inclusive). Away = `today(household) <= awayUntil`.
  Affects: overdue rendering, due/overdue reminders (checked at send time; an away member's
  nudge stays unclaimed), Home banner.
- `awaySince`: the household-local day the current pause began, stamped by `setAway` when the
  pause goes from off to on and kept while the return date changes; NULL whenever `awayUntil`
  is. **The return shift** (`settleReturns` / `returnHome` in `services/away.ts`,
  → [DECISIONS #293](DECISIONS.md), SPEC §5.5): on the first day home R (`awayUntil + 1`, or
  today when the pause is ended early) the member's own tasks with
  `awaySince <= dueDate < R` get `dueDate = R + min(dueDate − awaySince, 7)` and both reminder
  flags reset, then both columns clear, in one transaction. Anyone tasks, undated tasks, tasks
  overdue before `awaySince` and tasks due from R on don't move. A natural return has no
  event, so `settleReturns(householdId, today)` runs at the start of the morning reminder sweep
  and of the `(app)` layout load (pages reach it through `parent()`); it is idempotent (the clear wins once). A
  pause from before the column (`awaySince` NULL) moves nothing and is only cleared.
- `birthday`: optional `MM-DD` — day and month, never a year, so no age is kept. Set in the
  profile sheet; read by Home's raccoon (`lib/utils/raccoon.ts`) and by the housemates' reminder
  (`services/birthdays.ts`, → SPEC §15). `listMembers` doesn't select it: housemates receive a
  name and a day once the reminder is due, never the column.
- `tabOrder` (JSON, migration 0034, → SPEC §14): the member's own order of all four tabs,
  switched-off ones included; `NULL` = never arranged. Read it through `lib/utils/tabs.ts`, which
  fills in a tab the list doesn't know.
- Notification prefs live here (not on `user`) because they're household-app concerns.
  `notifyShopClosures` (→ `holiday_notices`, SPEC §3.6) defaults **on**, unlike
  `notifyShoppingUpdates` beside it: it fires around a dozen times a year rather than a dozen
  times a week. `notifyBirthdays` (→ `birthday_notices`, SPEC §15) defaults on for the same reason.
- `locale`: `'en' | 'de' | NULL`. **NULL is a setting, not an absence** — it is Settings'
  "System" option, meaning "follow whatever device I'm on", which is what lets
  `hooks.server.ts` fall through to the `locale` cookie and then `Accept-Language`. On the
  membership rather than in the cookie alone so a phone and a laptop agree, and so the cron
  sweep can address a notification in its recipient's language
  (→ [DECISIONS #94](DECISIONS.md), [SPEC §9](SPEC.md)).

### `stores` / `shopping_items` / `shopping_suggestions` / `pantry_staples`

- **A store is a list** (plan 36). The UI and the catalog say "list"; the table and the
  `store_id` columns keep their names, because a rename buys nothing the household can see and
  drizzle's rename path is the one that has bitten before (0013) (→
  [DECISIONS #264](DECISIONS.md)).
- Store order (`sortOrder`, contiguous ints) = the order the overview shows the lists in, and
  the first **shopping** list is where the add field and a recipe's pour-in land
  (`defaultStoreId`). `storeId NULL` → virtual "Other" group, rendered after the shopping lists
  and before the checklists, and a target the add field's menu offers (an empty `storeId` in
  the form; a missing one means "wherever the field would go"). Deleting a shopping list sets its items' `storeId` to NULL;
  deleting a checklist deletes its items in the same transaction (plan 36 step 2).
- `shopping_items.sortOrder` is the walking order within one list, and only ever compared
  there. Every way a row **joins** a list writes `max + 1` of that list (`nextItemSortOrder`):
  a new item, a bought one the add field puts back, and one the sheet moves over from another
  list. Dragging renumbers the open rows 0…n−1 (every row, on a checklist), so a shopping
  list's bought rows may repeat an open row's number; nothing sorts the two together until
  the list is turned into a checklist, where `createdAt` breaks the tie
  (→ [DECISIONS #279](DECISIONS.md)).
- `shopping_items.addedByMemberId` is who asked for the row **last**: the add field putting a
  bought row back rewrites it, an untick by hand does not. `createdAt` stays the first add.
- `stores.icon` (TEXT NULL, migration 0023): a key from the fixed set of twelve in
  `utils/lists.ts` `LIST_ICONS`; NULL, or a key a later build no longer knows, draws the basket.
  A new household's three lists get basket, droplet and hammer.
- `stores.kind` (TEXT NOT NULL DEFAULT 'buy', migration 0023): 'buy' is a shopping list,
  'checklist' a list whose ticks stay until "Start over" (plan 36 step 2, no migration of its
  own). The rows read the same columns either way: a bought row **is** a ticked row, so changing
  the kind (`setStoreKind`) touches only this column. A checklist's rows are not shopping, and
  `notOnChecklist()` (services/shopping.ts) is the one SQL condition that keeps them out of the
  nightly sweep, Home's "{n} on shopping list" and the rows a recipe's pour-in matches against.
  Checklist adds write no `shopping_suggestions` row and send no "added" push. Start over
  (`resetList`) sets `checkedAt` and `checkedByMemberId` to NULL on every row of the list in one
  transaction and hands back what it cleared, so its undo (`undoReset`) can write the same
  ticks back.
- `checkedAt NULL` = open; set = bought (struck through, and under "{n} bought" at the foot of
  its own list's card — → [DECISIONS #105](DECISIONS.md)), or ticked in place on a checklist,
  where `checkedByMemberId` draws the ticker's avatar. Cleanup cron deletes items with
  `checkedAt < now - 12h` (nightly at 03:30 household-local; exact age not critical), never a
  checklist's.
- `shopping_suggestions` is the household's **vocabulary**, one row per distinct name, and the
  reason it is a table rather than a `SELECT DISTINCT` over `shopping_items` is that line above:
  the items are swept up, the words shouldn't be. `nameKey` (trimmed + lowercased,
  `utils/shopping.ts` `suggestionKey`) is unique per household and the upsert's conflict target;
  `name` keeps the spelling last used, which is what gets offered back. Written on every add,
  rename and recipe pour-in; read most-recent-first, capped, and filtered in the browser
  (→ [DECISIONS #106](DECISIONS.md)). `storeId` (migration 0023, → `stores.id` ON DELETE SET
  NULL, added to the generated `ALTER TABLE` by hand as in 0019) is the list the name went to
  **last**, rewritten by every add, edit and pour-in; the add field moves its icon there when a
  known name is typed (plan 36 [L3]). NULL is **no memory**: the list was deleted, or the name
  last went to "Other", which the add field offers as a choice but does not remember
  (→ [DECISIONS #275](DECISIONS.md)); the field then starts on the first shopping list.
- `pantry_staples` is the same shape as `shopping_suggestions` doing the opposite job: the names
  this household **doesn't** need to buy. Nobody fills in a pantry inventory, so it is learned
  from the ingredient picker (§4.8) — `skipCount` goes up each time a name is offered and left
  off, and from the second time on it opens unticked; ticking it deletes the row. `pinned`
  (migration 0036) is a name entered in Settings → Always at home: unticked whatever its
  `skipCount`, and never deleted by ticking it (→ [DECISIONS #371](DECISIONS.md)). Same
  `nameKey` (trimmed + lowercased), same unique index per household
  (→ [DECISIONS #123](DECISIONS.md)).
- `quantity REAL` + `unit TEXT` both optional — "Tomatoes ×6", "Oat milk 2 L", or bare names.
  The unit is stored **canonically** (`pcs`, `tbsp`) and labelled per language on the way out
  ("Stk.", "EL"), so switching language re-labels the list rather than rewriting it
  (→ [DECISIONS #97](DECISIONS.md)). A unit somebody typed that isn't in the table is kept and
  shown exactly as typed.

### `recipes` / `recipe_ingredients` / `recipe_steps` / `recipe_step_ingredients` / `recipe_tags`

- Ingredients are structured (name, quantity?, unit?). The editor posts them **as fields**
  (plan 46: a number field and a unit picked from one list); the import, the seed and the
  editor's add field still read a typed line ("400 g pasta") with the shared reader
  (`src/lib/utils/ingredients.ts` on `src/lib/utils/amounts.ts`, plans 07 and 42); on no
  match, everything is the name. `unit` holds one of the eight canonical units (`g`, `kg`,
  `ml`, `L`, `pcs`, `pack`, `tbsp`, `tsp`), **a counting word the reader knows**, or **one of
  the household's own words** (→ [DECISIONS #313, #321, #324](DECISIONS.md)). A save from the
  editor stores a counting word in its one form, the singular ("Zehe"); rows written before
  keep the form their line had ("Zehen"). Either is _shown_ in the number that fits the amount
  ("1 Zehe", "2 Zehen", `countingForm`), never translated, and compared by its key
  (`measureKey`). A household word is stored as the household added it; a word since removed
  from the household's list stays on the rows that use it.
- **`name` is what you buy; `note` is the rest** (migration 0029, → plan 43, DECISIONS #314):
  `recipe_ingredients.note` (nullable, ≤ 120 characters) holds "in Scheiben geschnitten",
  "zum Würzen", "oder veganes Hack". The shopping list, the cupboard, the diet guess and the
  tag pre-fill read `name` only.
- **Parts** (migration 0029, → DECISIONS #312): `recipe_ingredients.section` and
  `recipe_steps.section` (nullable, ≤ 40 characters) hold the part's name as written
  ("Bolognese", "Béchamel"). Consecutive rows with the same value form one part; NULL rows have
  no heading. No table of their own: a part has no data besides its name and its place, and
  the two lists may name the same part differently ("Ragu Bolognese:" / "Ragu:").
- Steps are plain text, ordered by `sortOrder`. A step **may carry its own timer**
  (`timer_seconds` + an optional `timer_label`, migration 0014, → plan 21, DECISIONS #147) —
  one per step, set in the form or by an import. `NULL` (every step written before it, and the
  default) means cook mode **derives the timer at render time** from a duration regex over the
  text, English or German (→ DECISIONS #14). Writes clamp to what a cook-mode timer can run
  (5 s – 12 h, whole seconds) and drop anything else rather than refuse the step.
- **What a step uses is derived _until somebody says otherwise_** (→ DECISIONS #127).
  `recipe_steps.ingredients_set` (migration 0010, `DEFAULT false` — every row written before it
  existed keeps reading its own text) flips a step from the matcher
  (`src/lib/utils/step-highlight.ts`) to the rows in `recipe_step_ingredients`. The flag is what
  makes "this step uses nothing" sayable: an empty list on its own is indistinguishable from a
  step nobody has looked at.
- `recipe_step_ingredients` is `(stepId, ingredientId, quantity?, phrase?, amountPhrase?,
sortOrder)` with `UNIQUE(step_id, ingredient_id, phrase)` (migration 0029, → plan 43; it was
  `(step_id, ingredient_id)` before): a step may name one ingredient by two phrases ("Karotte
  schälen … zu den Möhren"). SQLite lets two NULL phrases past the index, so `writeChildren`
  dedupes on (ingredient, phrase) itself. `phrase` is the words of the step text that name the
  ingredient, exactly as written ("Zwiebelwürfel"; NULL: used without being named, nothing is
  underlined); `amount_phrase` is the amount the text gives it ("1 - 2 EL"; the run a different
  count rewrites, → `src/lib/utils/step-links.ts`). Pins written before 0029 carry neither, and
  a step whose pins carry no words is drawn exactly as before, by the matcher (→ DECISIONS
  #320). `quantity` is a **share of
  the ingredient row**, in that row's own unit (1 of the 3 tbsp of olive oil here, 2 at the end);
  NULL means all of it, which is what a plain tick stores. Written in recipe-as-written terms, so
  `?serves=` scales a share with exactly the same arithmetic as the ingredient above it
  (→ DECISIONS #124).
- **The children are replaced, not diffed**, on every save (`writeChildren`), so the pins are
  rewritten in the same transaction and their ids are minted in that function rather than left
  to the column default — a pin has to name the row it was saved beside. The form therefore
  posts a step's pins as **indices into the posted ingredient lines**, not ids: the ids it was
  opened on no longer exist by the time the save writes. Blank lines drop out and shift those
  indices, which is why `writeChildren` keeps a posted-index → new-id map.
- **Tags, diet, heart** (migration 0028, → plan 40, DECISIONS #302–#303). `recipe_tags` is
  `(recipe_id, tag)`, the pair the primary key, cascading with the recipe; `tag` is a key from
  the fixed list in `src/lib/utils/recipe-tags.ts` (`meal:dinner`, `kind:soup`,
  `free:gluten`), and the service drops a key that isn't on it rather than refusing the save.
  Tags are **replaced with the other children** on every save that sends them
  (`RecipeInput.tags`; a caller that sends none — an older importer — leaves them be).
  `recipes.diet` is one of `meat | fish | vegetarian | vegan` or NULL for "not set", a column
  rather than a tag because a recipe has one and "vegetarian includes vegan" is a rule on that
  value. `recipes.favourite` (boolean, default false) is the heart, one per household.
  Duplicate copies tags and diet, not the heart.
- **The link to the original** (migration 0032, → DECISIONS #353). `recipes.source_url` is the
  page a link import fetched (where its redirects ended) or a link typed in the editor, NULL
  for none. Only an absolute http(s) URL up to 2000 characters is ever stored
  (`readSourceUrl` in `src/lib/utils/recipes.ts`, run by the form reader, which refuses
  anything else, and again by the service, which stores anything else as NULL), so the recipe
  view can put it in an `href` as it is. Like tags, a save that sends no `sourceUrl`
  (`RecipeInput.sourceUrl` absent: a page from before the field) leaves it be; an empty field
  clears it. Duplicate and a tidy keep it.
- **"Last planned"** (the library's "Not cooked lately") isn't stored: `listRecipes` with a
  `today` reads `max(meals.date)` per recipe over this household's days up to and including
  today. Meals are never pruned, so that history is whole.
- `imagePath` is relative to `UPLOADS_DIR` and is a UUID filename, not a derivable one:
  replacing a photo writes a new file and deletes the old, so a stored URL never changes
  content and can be cached immutably (→ DECISIONS #63). Files are served through
  `/api/uploads/[...path]`, which only answers when the path is a recipe's `imagePath` **in
  the caller's household** — the lookup is the authorisation (→ #64).

### `household_units` (→ plan 44, DECISIONS #321)

- The words a household counts in besides the eight units and the counting words the shared
  reader knows (`utils/amounts.ts`): "Ring", "Kugel". Added on purpose, never by a guess (the
  import's "New unit: Ring. Add it?" of plan 45, the editor's unit panel of plan 46);
  `services/units.ts` lists, adds and removes them, `householdId` first.
- `word` as the person wrote it; `wordKey` its lowercase, `UNIQUE(householdId, wordKey)`, so
  "Ring" and "RING" are one word. A word that is already a unit or a counting word is refused.
- `addedBy` (member, `SET NULL` when they leave) and `addedAt`.
- Read as the reader's `known` set (`parseIngredient(line, known)`): every recipe save of that
  household reads "2 Ringe Fleischwurst" as 2 · Ringe · Fleischwurst; another household's save
  reads it as before. The AI import lists the words in its prompt and its gate accepts them.

### `meals`

- A row is one **dish**: `slot` is `breakfast | lunch | dinner | snack` (`$lib/utils/meals`,
  → DECISIONS #126), and a slot holds as many dishes as are planned on it — a salad and a main
  for dinner (→ DECISIONS #358). Index `(householdId, date)`; the `UNIQUE(householdId, date,
slot)` that made a slot hold one meal was dropped in migration 0033. Dishes of one slot list
  in planned order (`createdAt`, then `id`). The column was added in migration 0009 with
  `DEFAULT 'dinner'`, which is what every row written while the day held one meal was.
- `planMeal` with a `mealId` rewrites that row in place (slot and date too, so changing the slot
  moves it); without one — or when that id is gone or another household's — it inserts. Nothing
  already planned is ever replaced. Removing is by meal id, not by day or slot.
- Either `recipeId` (library meal) or `title` ("cook something not saved"); when both exist,
  `title` is the display fallback after recipe deletion. App ensures at least one is set:
  planning a recipe writes its name into `title` as the snapshot, and `deleteRecipe` refreshes
  that snapshot inside the same transaction as the delete, so a recipe renamed since it was
  planned still leaves the plan reading right. A row that somehow has neither is skipped by
  `listMeals` rather than rendered blank.

### `tasks` — the task row IS the current occurrence

There is no occurrences table. `dueDate` is the _current_ due date; per-occurrence state
(`dueReminderSentAt`, `overdueReminderSentAt`) lives on the row and is reset whenever the
occurrence changes (done, skip, snooze, edit of due date, the return shift after a holiday).

- `recurUnit 'none'` = one-off (optionally undated). Otherwise every `recurInterval` ×
  `recurUnit` (Weekly = 1×week, Every 2 weeks = 2×week, Monthly = 1×month).
- `assigneeMemberId NULL` = **Anyone**. `rotate` only meaningful with an assignee.
- `scheduleAnchor` / `scheduleBy` (plan 39): **Keep to the schedule**. NULL anchor = the next
  date counts from the completion day (step 2 below). Set, the task's dates are the anchor and
  every `recurInterval` weeks or months from it; a month keeps the anchor's day (`'day'`,
  clamped) or its weekday in the same week of the month (`'weekday'`, the month's last seven
  days = "the last"). Only on week/month recurrences, `scheduleBy` only on months; the service
  clears both otherwise. Saving the sheet sets the anchor to the due date **unless** the date
  wasn't touched and an anchor exists. Snooze and the holiday return move `dueDate` only.
- Overdue = `dueDate < today(household)` and assignee not away. Days overdue = date diff.

**Completion algorithm** (single transaction; service `completeTask`):

1. Insert `task_completions` (snapshot name, points, action `'done'`, member = the credited
   **doer** — the tapper, or the assignee when the task was someone else's and marked done on
   their behalf via the "who did it?" choice → SPEC §5.4, DECISIONS #116).
2. If recurring: `dueDate = addInterval(today, recurInterval, recurUnit)` (date-fns `addWeeks`/
   `addMonths`/`addDays` on the calendar date — _today-based_, not dueDate-based, so an overdue
   weekly task completed today is next due in a week, matching [4d] "Next due Aug 14").
   With a `scheduleAnchor`, `utils/dates.ts` `nextOnSchedule` instead: the first schedule
   date strictly after the latest of today, `dueDate` and the anchor.
   The anchor never changes here, so Undo has nothing of the schedule to restore.
   If `rotate`: assignee ← the member after **the doer** in `joinedAt` order (wrapping, skipping
   departed) — so doing a housemate's turn hands the next one back to them. Reset both reminder
   flags to NULL.
3. If one-off: delete the task row (history row remains).
4. Return prior state `{dueDate, assigneeMemberId, flags}` + `completionId` for **Undo**, which
   reverts exactly that (delete completion; for one-offs re-insert the task row from the
   returned snapshot).

**Done together** (service `setCompletionDoers`, → SPEC §5.4, DECISIONS #277): the celebration's
row of faces replaces who a completion is credited to. In one transaction it undoes the
completion from the snapshot and logs it again for the new doers, keeping the group id, the
`completedAt` and the next due date, so it is the same completion told again. One row per doer,
each with `splitPoints(task.points, doers)` (even split, rounded to nearest, at least 1 when the
task is worth something). Rotation: one doer → from the doer, as in step 2; several → from the
assignee. An empty or foreign list of doers changes nothing.

**Skip** = same as done with `action 'skipped'`, `points 0`, credited to the tapper, not shown
in the history feed. Its rotation advances from the **assignee** (a skip is nobody's doing), not
from whoever tapped.

### `task_completions`

- `groupId` — one finishing of one task. Every row a completion writes carries it: a task done
  alone is a group of one, a task done together is one row per doer with the same `groupId`,
  each holding that doer's share. The `completionId` the browser holds for Undo is this id.
  NULL on rows written before shared completions existed; those are their own group, keyed
  by `id` (readers use `coalesce(groupId, id)`). Because shares are ordinary rows,
  `SUM(points) GROUP BY memberId` needs no change; anything that counts _completions_ or
  lists them (the feed, Home's activity, "{n} done this week") groups by it.
  **Changing the doers** (`setCompletionDoers`, the celebration's faces) replaces the group's
  rows in one transaction: same `groupId`, `completedAt`, `taskId` and `taskName`, new
  members, each with their share of the price in the snapshot the browser carries. That
  snapshot is checked against the rows first (same task or `taskId` NULL, and its points must
  split into the shares that were logged), the group is found by `groupId` only, and it must
  be less than a day old (`DOERS_WINDOW_MS`). On `tasks` it writes `assigneeMemberId` and
  nothing else, and only while the task is where this completion left it: same assignee and
  `rotate` as the completion produced, and no later completion row for the task
  (→ DECISIONS #280).

- Leaderboard month: `completedAt` within the current household-local calendar month and
  `action = 'done'`; `SUM(points) GROUP BY memberId`. Month boundaries computed from
  `households.timezone` — no reset job, always derived.

### `holiday_notices`

The two things the calendar can't know about a shop closure (→ [SPEC §3.6](SPEC.md)). The
closure itself has **no row and never will**: which days Austrian shops shut is computed from
the year (`lib/utils/holidays.ts`), identical in every household, so storing it would be a copy
that can go stale. What is stored is one row per **member × closure**, created only once
somebody has been notified or has answered:

- `closureDate` — the run's first shut day, the notice's identity. Answers name it, so a tab
  left open over a weekend can't dismiss whatever notice is current now.
- `pushedAt` — the idempotency flag, playing exactly the role `tasks.dueReminderSentAt` plays
  for a task: claimed before the send, so a restart mid-morning or two overlapping ticks cost a
  notification rather than repeat one. Claimed **conditionally** (`pushedAt IS NULL AND
hiddenUntil IS NULL`) in the same statement that inserts it, which is what makes a dismissal
  at seven in the morning cancel that morning's push.
- `hiddenUntil` — a household-local date, and **both** of the banner's answers: "remind me
  tomorrow" writes tomorrow, "Got it" writes `closureDate` itself, which no day in the window
  can reach because the window ends the day before the shops shut. One column, because "for
  good" and "for now" differ only in how long (→ [DECISIONS #131](DECISIONS.md)).

Per member, not per household: one person tapping dismiss must not silence the housemate who is
actually doing the shopping. Rows for closures already under way are unreadable by definition
and are deleted by the morning sweep, so the table stays at a couple of dozen rows a year.

### `birthday_notices` (→ [SPEC §15](SPEC.md))

Who has been told about whose birthday: one row per **reader × birthday person × day**
(`memberId`, `celebrantId`, `birthdayDate`, unique together), inserted before the push goes out, so
the row is the idempotency flag. Keyed by the person and not only by the day, because members can
share a birthday and one of them may add theirs after the morning's push. The card on Home has no
row: it is worked out from `members.birthday` and the calendar. Rows for days that have passed are
deleted by the next sweep that has something to announce.

### `raccoon_sightings` (→ plan 35, SPEC §6)

The raccoon album: one row per **member × raccoon** they have met on Home (unique on
`(memberId, raccoon)`), written by Home's `load` once it has worked out the pose
(→ `services/raccoons.ts`, [DECISIONS #231](DECISIONS.md)). The list of raccoons has no table:
it is the code's (`HOME_RACCOONS`, the album numbers and stats in `mascots.json`), so a row only
records the meeting.

- `raccoon` — the mascot name. Only album raccoons are accepted; a section raccoon is refused.
- `firstSeenOn` — household-local `YYYY-MM-DD`, the card's "First met".
- `seenCount` / `lastSlot` — sightings count Home's **slots**, not page loads. `lastSlot` is
  `YYYY-MM-DD#0|1|2` (morning, afternoon, evening) or `#n` for the night, dated by the evening it
  began (`utils/raccoon` `homeSlot`); a sighting in the slot already recorded changes nothing.
- `noticedAt` — when the album first showed it to them; null is the tile's "New" badge. The
  album's load reads the rows, then stamps them.

Per member, with `householdId` for scoping like every table. Both FKs cascade: leaving the
household (or the household going) takes the album with it.

### `push_subscriptions`

- One row per browser/device (`endpoint` unique, upsert on re-subscribe). Send failures with
  status 404/410 delete the row (pruning), and so does an address that is no push service's (→ #383). A user may have several (phone + laptop), at most 20;
  one more drops the oldest. `endpoint` is an address the server calls, so only those of the
  known push services are taken (`server/push-services.ts`, → [DECISIONS #383](DECISIONS.md)).
- The row follows the person signed in on the device: signing out deletes it, and the first
  app start of somebody else moves it to them by the upsert (→ [DECISIONS #382](DECISIONS.md)).
- `locale`: the language _this device_ was reading in when it subscribed. A push goes to a
  device, so this is what makes "follow the system language" true for notifications and not
  just for pages; an explicit `members.locale` outranks it, and `deliver` encodes one payload
  per language actually in play (→ [DECISIONS #98](DECISIONS.md)).

### `cook_timers`

- Server-side alarm for locked-phone delivery: `endsAt` (+`label`, `recipeId`, `stepIndex` for
  the notification deep link `/cooking/recipes/{id}/cook?step={i}`). `notifiedAt` = the alert
  went out, and idempotency; `canceledAt` = somebody stopped it, before or after it rang (pause
  v1 = cancel + recreate on resume with shifted `endsAt`). A row with `notifiedAt` and no
  `canceledAt` is a rung timer still on screen, counting past zero, listed for 3 hours
  (→ [DECISIONS #251](DECISIONS.md)). Precision: in-process `setTimeout` scheduled at creation + the minute cron as
  catch-up after restarts (→ ARCHITECTURE.md).
- Deleted with the membership: whoever leaves a household keeps no timer in it.
- Up to `TIMERS_MAX` (3) live rows per `(household_id, user_id)`, counted inside `startTimer`'s
  transaction; a start may name **one** row it replaces, cancelled in the same transaction
  (that is what "+1:00" and resume are). Nothing at the SQL level enforces the cap, because a
  count is not a key (→ [DECISIONS #102](DECISIONS.md)).
- `cook_timers_person_idx (household_id, user_id, ends_at)` — `cook_timers_ends_idx` is sized
  for the sweep's range scan; this is the different access pattern the app-wide dock added,
  "what is this person watching?", asked once per document load.

### `feedback`

- **The row is the receipt; the issue is a copy of it** (→ [DECISIONS #136](DECISIONS.md)). One
  synchronous insert is all the member's tap depends on; `issueNumber` is the flag that says the
  copy exists, and a NULL one _is_ the sweep's queue. So GitHub being down, or a token nobody has
  configured yet, costs a sync and never a report.
- `body` is household content — stored exactly as typed, never translated (→ SPEC §9). Beside it
  is the diagnostic envelope captured at submit time, because "which version was that on?" is
  unanswerable an hour later: `locale`, `theme` (NULL = follow the device), `appVersion`,
  `userAgent`. `memberName` is a snapshot for the same reason `task_completions.memberName` is —
  the member reference is ON DELETE SET NULL and a report outlives the membership.
- **Retry is a column, not arithmetic.** `nextAttemptAt` is an instant (like a timer's `endsAt`),
  so the queue is one indexed range scan; `attempts` drives a 5 min → 6 h doubling backoff, and a
  row parks at 8. `claim` books the next slot _before_ the API call, so the fire-and-forget send
  and a cron tick landing together cost one attempt rather than two issues.
- **A permanent refusal parks immediately** — a bad token, an invisible repository, a label that
  doesn't exist. All three are fixed by changing configuration and redeploying, so the first
  sweep of a new process un-parks everything and tries once more. `lastError` stores the error
  _code_ only: a response body can quote the request that produced it, token and all.
- The issue body carries `<!-- choreganized:{id} -->`, which a retry searches for before writing
  a second issue. Best effort — GitHub's search index lags — so a duplicate is still possible,
  and the marker is what makes two of them recognisable as one report.
- `feedback_pending_idx (issue_number, next_attempt_at)` is the sweep's range scan; a row that
  succeeds drops out of it. `feedback_household_idx (household_id, created_at)` is the read.

### `ledger_people` / `expenses` / `expense_shares` (→ plan 29, SPEC §11)

- **Money is an integer of the currency's minor unit** (`amountMinor`, `shareMinor`), never a
  float (→ [DECISIONS #169](DECISIONS.md)). The household has one currency
  (`households.currency`, default `EUR`), which the owner can change only while the household
  has no expense rows at all — deleted ones included (→ #170).
- **`ledger_people` is "anyone who can pay or share"** (→ #168). One row is written in the same
  transaction as every membership (`services/household.ts` `insertMember`; migration `0017`
  backfilled the existing ones), and **outlives it**: leaving or removal writes the member's
  name and colour into the row and sets `memberId` NULL, so a balance a former member still owes
  stays readable. While the membership lasts, the `members` row is the truth for name and colour
  (`listPeople` joins it). `userId` (plain text, not a foreign key) remembers the user behind the
  membership, so someone who leaves and joins again gets the same person back, debts included
  (→ #174). A person is never deleted except with the household, so the references to it
  cascade rather than restrict (a RESTRICT would make deleting a household fail).
- **Guests** (→ plan 38, SPEC §11.15, DECISIONS #282) are `kind = 'guest'` rows that never had a
  member: `memberId` and `userId` NULL, `name` and `color` the truth rather than a snapshot,
  `defaultWeight` always NULL. `includeInNew` is the guest's "Include in new expenses" switch.
  `removedAt` marks a guest removed once settled: they leave the pickers and stay named in
  history, and no write but an edit of a row that already names them may name them again.
  `shareToken` (unique, NULL) is the guest's read-only link, `/g/<token>`: 32 random bytes as
  base64url, made when the guest's sheet first opens (`guestShareToken`), replaced by "Make a new
  link" (`renewGuestShareToken`), cleared on removal and whenever a member is removed. No load
  carries it: the sheet asks for the one it shows (→ DECISIONS #381). Stored readable, not hashed, so the link can be
  shown again (→ DECISIONS #288); `guestPage(token)` looks it up by the unique index alone. **Former members and guests are both `memberId IS NULL`**: read `kind` (and `removedAt`)
  to tell them apart. The service (`services/expense-guests.ts` `addGuest` · `renameGuest` ·
  `setGuestIncludeInNew` · `removeGuest`) checks the name, the cap of 10 and the balance inside
  the transaction.
- **An expense and a payment are the same row** (→ #167): `kind = 'payment'` is paid by the
  sender, has no description or category, and one share — the recipient's, the whole amount.
  So the balance is one formula over every row: `Σ amountMinor where paidById = p − Σ shareMinor
where personId = p`. Always derived on read, never stored; there is no reset.
- **`Σ shareMinor = amountMinor` for every expense.** The service splits on the server from what
  was typed (`expense_shares.input`: cents for `amounts`, a percentage ×100 for `percent`, a count
  for `shares`, NULL for `equal`) with `utils/money` `splitAmount` — largest remainder, ties to
  the earlier person — and writes the shares in the transaction that writes the expense.
- **Delete is soft.** `deletedAt` is set by Delete and cleared by its undo bar; every read
  filters it out; the 03:30 cleanup (`cron.ts`) removes rows deleted more than a day ago.
- **The default split** is `households.splitDefaultMode` (`equal` = everyone) plus each person's
  `ledger_people.defaultWeight` for `percent` / `shares`. A member who joins later has none, so a
  percentage default never silently includes them (→ SPEC §11.5). Leaving clears the leaver's
  weight — and every weight, with the mode back to `equal`, when the default was `percent`
  (→ DECISIONS #203).
- `expenses_household_date_idx (household_id, date)` serves the ledger read, which loads a
  household's rows whole (→ #172); `expense_shares_person_idx` serves the person lookups.

### `expense_recurrences` / `expense_recurrence_shares` (→ plan 30, SPEC §11.9)

- **A series is a template and a date.** `expense_recurrences` holds what each occurrence copies
  (description, category, `amountMinor`, payer, `splitMode`) plus `unit` (`week` · `month` ·
  `year`) and `interval` (every N units, 1–99, default 1 — quarterly is 3 months; → #189),
  `anchorDay` (1–31 for months and years, NULL for weeks) and `nextDate`, the
  household-local date the next occurrence is due. `expense_recurrence_shares` keeps only what was
  typed per person (`input`, as in `expense_shares`); the shares are split again from it, at the
  template's amount, for every occurrence, in roster order (→ #169, #175).
- **`nextDate` is the sweep's only memory** (→ #175). From 06:00 household-local, every minute,
  `materializeDue` logs each due occurrence as an ordinary expense dated `nextDate`, with
  `expenses.recurrenceId` pointing back, and moves `nextDate` on with `utils/dates` `addRepeat`
  in the same transaction — guarded by `nextDate` still reading what was read. Catch-up after
  downtime is the loop; running twice logs nothing twice. `expense_recurrences_due_idx
(household_id, next_date)` makes the every-minute "anything due?" one index probe.
- **The anchor stops drift**: a month clamps to its last day without forgetting the 31st.
  Editing the series keeps the anchor unless the next date, the unit or the interval changes.
  `addRepeat(date, unit, anchorDay, interval)` steps N months as one jump from the anchor, so
  every-N-months clamps exactly as monthly does.
- **Stopping sets `stoppedAt`**; the row stays and so do its occurrences. Leaving or removal
  stops every running series the member's ledger person pays or shares in, in the departure's
  own transaction (`services/household.ts` `departMember`, → #180).
  `expenses.recurrenceId` is `ON DELETE SET NULL` (added by hand to migration 0019, → #175), so
  even deleting a series would leave the expenses it logged.
- `members.notifyExpenses` (default on) silences the expense notices for one member (→ #176).

### `user` / `session` / `account` / `verification` (Better Auth)

Hand-written to Better Auth's core schema (the drizzle adapter maps on property names) and
verified field by field against 1.6.23's generated reference; 1.7 changed nothing in it (→ #374).
All timestamps are `timestamp_ms`, `verification.created_at/updated_at` are NOT NULL and
`identifier` is indexed (migration 0001). `verification` also holds the OAuth state during the Google round-trip, so
it's live from the first sign-in. Since plan 31 it also holds the email sign-in codes
(identifier `sign-in-otp-<email>`, value the **hashed** code plus its attempt count, 10-minute
expiry → DECISIONS #178). No table of its own. On the test environment it also holds the AI keys
between "Start over" and the next household (identifier `test-tools-ai:<userId>`, 30 days, plain
like `ai_connections` → DECISIONS #365). After a Better Auth upgrade, re-run the diff:
`npx @better-auth/cli generate` cannot read `auth.ts` (SvelteKit's `$app`/`$env` modules don't
resolve outside Vite) — point it at a throwaway config with the same options minus those
imports, and compare its output to `schema.ts`.

## Reminder time-sweep (cron, every minute)

For each household, on its own clock (→ `lib/server/cron.ts`). The flags make every send happen
once, and a restart or a redeploy can't lose one:

```
localNow, localToday = now in household.timezone
if localNow >= today 06:00:
  recurring expenses: series whose nextDate has come → log each occurrence, move nextDate on
if localNow >= today 08:00:
  settleReturns: holidays that ended before localToday move their tasks first (→ members)
  due today:   tasks where dueDate == localToday and dueReminderSentAt IS NULL  → push, set flag
  overdue:     tasks where dueDate <  localToday and overdueReminderSentAt IS NULL → push, set flag
(skip away assignees; Anyone → all members; respect per-member toggles)
  shop closure: a run of shut days starting within 3 days (→ utils/holidays.ts) → one push per
                member, claimed in holiday_notices (skip away members, unclaimed; skip anyone
                who has hidden it, and anyone with notifyShopClosures off — claimed)
  birthdays:   each coming birthday whose reminder day (→ utils/birthday.ts) has been reached →
                one push per reader and day, claimed per person in birthday_notices (never the
                birthday person; away members too; notifyBirthdays off — claimed, not sent)
timers: cook_timers where endsAt <= now and notifiedAt/canceledAt IS NULL → push, set notifiedAt
feedback: rows with issue_number IS NULL and next_attempt_at <= now → create the issue, store
          the number (household-blind: "GitHub was down" is not a time of day)
cleanup (03:30 local): shopping items checked more than 12 h ago, expenses deleted more than a day ago
once a day, on the server's clock: the database backup (03:00), and photos no recipe has that are
          older than a day (04:00)
```

The "lookback" is implicit in the `IS NULL` flags + the `>= 08:00` condition: whether the tick
runs at 08:00 or 13:45 (after downtime), the nudge fires exactly once. The overdue nudge query
naturally fires the morning _after_ the due date (first tick past 08:00 with `dueDate <
today`).

The flag is claimed (conditionally, `WHERE … IS NULL`) _before_ the send, and only when at
least one person the nudge is for is home: an away member leaves it NULL, so their nudge is
still waiting the morning they're back, while a member who switched the toggle off spends it
(→ [DECISIONS #60](DECISIONS.md), `lib/server/services/reminders.ts`).
