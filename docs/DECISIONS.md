# Decisions

Running log of product/tech decisions, including deliberate deviations from the design file.
Agents: when you make a judgment call that isn't in SPEC/ARCHITECTURE, **append it here**
(next number, one short block). When you deviate from a plan, note it in the plan file too.

## Resolved

1. **Auth is Google-only in v1** — design [5a] shows email+password and an Apple button; the
   stack decision (Better Auth, Google OAuth only, email later) wins. Login renders a single
   Google button; Settings has no Password row. Revisit when adding email or passkeys.
   _Revisited by plan 31 (→ #178): the design's email field now takes an address and signs in
   with a code sent to it. Still no password and no Apple button._
2. **Effort presets are the canonical points**: 5 / 10 / 20 / 40 (Small/Medium/Large/Very
   large) per [3b] and the brief. The stray +15/+25 values in some mockups are design
   artifacts. `points` is stored as an int, so custom values are possible later without
   migration.
3. **No Tailwind.** Vanilla CSS + design tokens + scoped styles (the design is bespoke; tokens
   map 1:1). Prevents two styling systems drifting.
4. **Drizzle ORM over raw SQL/Prisma** — TS schema, real migrations, negligible runtime,
   first-class better-sqlite3 support. Answers the brief's "some ORM if valuable?" → yes.
5. **The task row is the occurrence** (no occurrences table): recurring tasks keep one row;
   completing advances `dueDate` and logs an immutable `task_completions` snapshot. Simplest
   model that supports the whole design (incl. undo, rotation, reminders). Trade-off: no
   future-occurrence preview — not in the design anyway.
6. **Next due is computed from completion day**, not the missed due date ([4d] shows "Next due
   Aug 14" for a monthly task completed Jul 14 → today-based). Overdue tasks don't pile up
   phantom occurrences.
7. **One household per user (v1)** — enforced by a unique index on `members.userId` only;
   schema otherwise supports multi-household. Leaving/removal → back to onboarding.
8. **Timezone lives on the household** (captured from the creator's browser, default
   Europe/Vienna). All calendar dates are household-local TEXT `YYYY-MM-DD`; reminders fire at
   08:00 household-local. Weeks start Monday. ~~UI English (i18n later).~~ **Superseded by
   #93**: the UI ships in English and German. Timezone and language stayed separate axes —
   a Vienna household reading in English gets Vienna's midnight and English month names.
   (`INTL_LOCALE` is a single constant per language; de-AT, → #93.)
9. **Leaderboard month is derived** from completion timestamps in the household timezone — no
   monthly reset job, history keeps all months.
10. **Any member can invite** (view/share the active code); only the **owner** can revoke/
    regenerate the code, change roles, remove members, rename the household. (Design labels the
    members screen "owner view" but only scopes roles/removal to owner in copy; for a
    two-person household, member-invite is friendlier.)
11. **Single owner, "Make owner" transfers** the role (the design offers no multi-owner UI
    like demote). Owner must transfer before leaving; the last member leaving deletes the
    household (confirm dialog).
12. **Removed/left members**: membership row deleted; their completions keep name snapshots
    ("points stay with the house"); their assigned tasks become **Anyone**.
13. **Checked shopping items auto-clear** ~12 h after checking (nightly cleanup cron). Keeps
    the "2 of 9 done" trip context without a manual clear chore.
14. **Cook-mode timers & ingredient highlights are parsed, not authored** — durations via regex
    from step text ("8 min", "8:00", "8–10 minutes" → first value), ingredient underlines via
    case-insensitive name matching. Recipe form stays plain text ([3c] has no timer fields).
    Manual "Set timer" stepper covers unparsed steps. _(Half-superseded by #127: the reading is
    still what a step does by default, but it can now be overruled per step. Timers followed in
    #147: a step may carry its own named timer, and the text is the fallback.)_
15. **Timer push precision**: in-process `setTimeout` at creation (second-precision) + minute
    cron as restart-safe catch-up; the row in `cook_timers` is the source of truth.
16. **One meal slot per day** (dinner) — `UNIQUE(householdId, date)` per the design's week
    list. Lunch/breakfast would be a schema extension (add a `slot` column) later.
17. **Sheets are components, not routes** (except recipe form + cook mode, which are
    deep-linkable routes). Keeps URLs clean and the tab shell stable.
18. **Recipe images**: uploaded to `UPLOADS_DIR` volume, resized to ≤1200px WebP via `sharp`
    (added in plan 07), served through an authed endpoint that checks household membership.
    Not `static/` — uploads must not be world-readable or lost on redeploy.
19. **adapter-node + one container + SQLite volume** — no separate DB image (answers the
    brief's Dockerfile question). Backups via nightly `.backup`/Litestream, plan 11.
20. **Load + form actions only** (no experimental remote functions, no client fetch layer);
    JSON endpoints only for push subscribe, timers, uploads. Progressive enhancement via
    `use:enhance`.
21. **"Anyone" tasks nudge everyone** (due/overdue reminders go to all members with the
    relevant toggle on; assigned tasks nudge only the assignee).
22. **Popular starters** ([7f]) prefill: bins Weekly Small·5, bedsheets Monthly Medium·10,
    bathroom Every-2-weeks Large·20 — assignee Anyone, first due today, editable after.
23. **Auth tables follow Better Auth's generated schema exactly** (plan 00): all timestamps are
    `timestamp_ms` like the rest of the schema — not seconds as originally written — plus
    NOT NULL `verification.created_at/updated_at` and an index on `identifier` (migration 0001).
    Drizzle's timestamp _mode_ is invisible to migrations, so a mismatch there would have been
    silent; the diff procedure is in [DATA-MODEL.md](DATA-MODEL.md).
24. **The login button keeps Google's own styling** (white, 1.5px border, colour mark) rather
    than the sage primary — that's what Google's branding requires and it's exactly the social
    button in [5a], scaled to the primary button's size since it's now the only action. The
    design's "New here? Create an account" footer becomes "New here? Signing in with Google
    creates your account", because Google-only sign-in has no separate sign-up (→ #1).
25. **The dev seed is idempotent, never destructive**: every seeded row carries a deterministic
    `seed:{householdId}:{kind}:{name}` id and is inserted `ON CONFLICT DO NOTHING`, so
    `npm run db:seed` can run any number of times, adds demo data to a household you already
    created, and never overwrites something you changed in the app. Extend it the same way.
26. **Joining is two steps on one route, not a live lookup.** `/onboarding/join` posts the code
    to a form action and, on success, redirects to `?code=XXXXXX` — the resolved code lives in
    the URL, so a refresh keeps its place and the invite preview arrives with the page. The
    alternative (validating as you type) would need a public JSON endpoint, which the
    load-and-form-actions rule reserves for push/timers/uploads (→ #20).
27. **Invite links hand off through a short-lived `invite_code` cookie.** `/j/{code}` is public
    and only shows the preview; accepting parks the code in an httpOnly, SameSite=Lax, one-hour
    cookie and sends you to sign-in, because Google's redirect can't carry our state. After
    auth, `/` reads the cookie and resumes at the join screen; joining (or creating a household
    instead) clears it.
28. **One CTA on the invite screen, labelled "Move in"** — [5d] offers "Go to Choreganized" and
    "I'll invite them later", but both navigate to Home, so the second is a decoy; the invite
    screen also stays reachable from Settings → Members, so nothing is lost by skipping it.
    "Move in" continues the "Set up your home" metaphor (since #366 the button of the install step). When plan 10 links here from Settings
    the label should read "Done" — you already live there.
29. **"Share invite" only renders where Web Share exists.** `navigator.share` opens the OS share
    sheet (WhatsApp, Signal, AirDrop) on phones — genuinely different from copying a link. Most
    desktop browsers don't implement it, and the old clipboard fallback made the button a second
    Copy. It's now feature-detected after mount and hidden when unavailable.
30. **The member palette exists twice on purpose** — as `--member-*` tokens in `app.css` and as
    hex values in `src/lib/member-colors.ts`. Colours are written to `members.color` and read
    back to paint avatars, so they're data as well as styling; the JS module is the one place
    that says so, and the two must be changed together.
31. **`lib/utils/dates.ts` landed in plan 02, not 04.** Home needs household-local "today" for
    tonight's dinner and the due count, plus the month boundary for the standings strip — so
    the file exists now, holding only what Home uses. `Intl` only, no `@date-fns/tz`. Plan 04
    extends it with recurrence math rather than starting a second date module.
    `zonedStartOfDay` is the subtle one: it applies **every** offset in play around that
    midnight and keeps the earliest result that really lands on the date. A naive "guess, then
    refine once" loses an hour wherever the clock springs forward _at_ midnight (Santiago,
    Havana, Asunción) — which silently moved the leaderboard's month boundary. Checked
    exhaustively against `Intl` for all 418 IANA zones × 2023–2027; keep that property if you
    touch it. Formatters are memoized per (kind, timezone) — constructing one costs far more
    than using it, and the activity feed formats per row.
32. **`services/tasks.ts` starts in plan 02 with one function.** "What's overdue for me" is
    read by the tab badge on every `(app)` page, not just by Home, so it's a task-domain
    primitive; `home.ts` composes the dashboard and owns the queries only it needs. Plan 04
    extends `tasks.ts`.
33. **While you're away, nothing is overdue _for you_** — "Anyone" tasks included. The holiday
    pause promises not to bug you, so the banner and the badge both go quiet; other members
    still see those unassigned tasks as overdue. The household-wide "tasks due today" tile
    likewise skips tasks assigned to a member who is away.
34. **Seven values moved from the mockups into `app.css`** rather than being hardcoded in
    components: `--tabbar-bg`, `--scrim`, `--danger-soft` (banner subtitle), `--info-tint`
    /`-border`/`-soft` (holiday banner [4a]) and `--shadow-knob`. The tokens-only rule means
    app.css is where a design value lives, even a one-off one.
35. **Member-coloured surfaces are mixed, not tokenised.** The design tints only sage
    (`--sage-tint-2`) and terracotta (`--terracotta-tint`), but a member can also be blue,
    amber or plum. Feed check circles and selected member chips use
    `color-mix(in srgb, <member colour> …%, var(--card))`, which lands within a shade of both
    drawn tints and covers the three that were never drawn.
36. **Sheets and modals are native `<dialog>` + `showModal()`** — focus trap, Escape, inert
    background and top-layer stacking, none of it hand-rolled. Three things are ours, and all
    three exist because a confirm gets raised **from inside** a sheet (SPEC §5.3 "Delete
    task"), which is the composition that breaks the naive version:
    - **Escape is handled by hand**, because the Chromium shell this was verified in never
      delivers the `close` event and a sheet that vanished while `open` stayed `true` could
      never be reopened. Only the _innermost_ dialog answers, decided by
      `event.target.closest('dialog') === dialog` — `stopPropagation` does **not** work here,
      Svelte delegates `keydown` and the outer handler runs anyway (verified in the browser).
    - **The body-scroll lock is ref-counted** in `lib/scroll-lock.ts`. Two dialogs each
      snapshotting `document.body.style.overflow` left the page permanently unscrollable
      depending on teardown order.
    - **Scrim dismissal requires the press to start on the scrim too.** Testing only the click
      target also fires when a drag begins in the panel and ends outside it — selecting text
      in a field — which threw away the form.
37. **Inputs adapt to the surface they sit on** via `--input-surface`: white on the paper
    background, `--field` on any white surface — sheets [3a], modals and `Card` all set it, so
    no screen has to remember which variant to ask for. Add it to any new white container you
    build, or the field inside it will be white on white.
38. **One global `:focus-visible` ring** (2px sage) — keyboard focus had no styling at all.
    Components that already show focus their own way (TextField's sage border) override it
    with a plain `:focus` rule, which outranks it.
39. **`/dev/kit` is a dev-only component gallery** (404 in production). Plan 02 builds the kit
    that 03/04/05/07/10 run in parallel on, so most of it has no screen yet; the gallery is
    where those components get checked against `design/Hearth.dc.html` instead of shipping
    unseen. Extend it when you extend `lib/components/ui`.
40. **The four tab icons and the crown are bespoke SVGs** in `lib/components/icons/` — Lucide's
    house has a door and its pot a different lid, and these five are the shapes the app wears
    in its chrome and its stat tiles. Everything else stays `@lucide/svelte`.
41. **The quick-add field adds; a second affordance opens the sheet.** SPEC §3.1 and plan 03
    disagreed — the plan reads "+ opens sheet [3a]", SPEC "typing + Enter (or the + button)
    adds instantly … the field's expand affordance opens the full sheet". SPEC wins (it is
    named behaviour ground truth, and making the obvious tap target cost an extra screen would
    tax every single add). The design draws no expand affordance, so the field gained a quiet
    sliders button between the text and the sage +; it carries whatever has been typed into
    [3a], which is the prefill the plan asked for. The page clears the field once the sheet has
    actually added, so the same words can't go on the list twice.
42. **Quantity semantics: "no quantity" is a real state, and `×1` is not written.** The stepper
    opens at 1 as drawn, but steps below 1 to empty ("—") rather than stopping — an item that
    never had a quantity (everything quick-added) must be editable without acquiring one.
    `formatQuantity` prints nothing for one piece, because "Tomatoes ×1" says no more than
    "Tomatoes"; every other unit prints ("1 L" is information). A quantity-less item also
    drops its unit, so the column never carries a measure of nothing.
43. **Units are a free-text column with six offered.** [3a] picks from pcs · g · kg · ml · L ·
    pack, but plan 07 pours recipe ingredients onto the list and a recipe says "tbsp". The
    service accepts any short string; the sheet adds the item's own unit to the dropdown when
    it isn't one of the six, so opening the sheet on "2 tbsp curry paste" can't silently
    rewrite it. Anything over 12 characters is a paste accident and gets trimmed away.
44. **Stores reorder with arrow buttons, not drag.** [7g] says "drag to reorder" and plan 03
    explicitly left the choice open. Arrows work on touch, with a keyboard, and without
    JavaScript (each is a submit button in a tiny form) — pointer-drag reordering manages none
    of those without a lot of code, and the list is three or four rows long. The helper copy
    changed to match. `moveStore` swaps two adjacent rows through the shared `writeOrder`
    helper; a full drag-to-reorder can build on `writeOrder` the same way when it lands.
    Renaming is likewise an always-live text field that saves on blur (Enter blurs, Escape puts
    the old name back) rather than a tap-to-edit mode: one state instead of two, and it renames
    without JavaScript. Delete asks first — a store's items fall back to "Other", which the
    confirm says out loud.
45. **The nightly cleanup gates on "at or after 03:30, once per household-local day"** rather
    than on the minute matching. The registry ticks every minute and each job asks each
    household what time it is there (a timezone is data; it can't live in a cron expression).
    Exact-minute matching would lose a household's cleanup to a missed tick, a restart, or a
    zone that springs its clock straight past 03:30. The "already ran today" ledger is a Map in
    memory, not a column, because losing it is harmless: the job only ever deletes items
    checked more than 12 h ago, so an early or late run removes exactly the rows 03:30 would
    have. Every job is wrapped so one household's bad data can't stop the sweep, and
    `noOverlap` keeps a slow job from racing itself.
46. **Checked rows go quiet, `Other` is always offered, and the sheet mounts per opening.**
    Three small readings of the design worth writing down: [03] draws a checked row with the
    quantity folded into the struck name and _no_ adder avatar (bought is bought), so the row
    does that; the item sheet always offers an "Other" chip even though [3a] draws only real
    stores, because store-less items are a real state of the list; and the page renders
    `ShoppingItemSheet` only while it is open, so its `$state` initialisers are the form reset
    (BottomSheet's own children are already mounted per opening, but the component around them
    is not).

47. **"Paused" is a section, and it means _away and already due_.** SPEC §5.5 says an away
    member's tasks "render dimmed/paused instead of overdue" without saying where they go; a
    paused task left in **Overdue** would make the section header lie, and one dropped into
    **Today** would be a different lie. So the to-do list has a fifth section, **Paused**, sat
    after Upcoming because de-emphasis is the entire point of the holiday pause, and the row's
    meta reads "Monthly · paused until Jul 29" rather than counting days it isn't behind.
    `TaskListItem.paused` carries the "and already due" half, so the section and the treatment
    the row wears are one question asked once — an away member's task due next week is simply
    upcoming, because nothing is being suppressed yet. Undated one-offs are never paused for the
    same reason. The sixth section, **No date**, is the undated one-offs SPEC §5.1 asks for.
48. **Undo's snapshot round-trips through the browser.** Reverting a completion needs the due
    date, assignee and reminder flags the task had a moment ago — none of which are derivable
    afterwards, and for a one-off the row is gone entirely. `completeTask` returns a full
    `TaskSnapshot` with the celebration payload; [4d]'s Undo posts it back as one JSON field.
    The alternative, parking snapshots in a server-side `Map`, loses every pending undo to a
    redeploy and needs a TTL nobody will ever tune. Nothing in the snapshot is a capability the
    same member doesn't already have through the edit sheet, and `undoCompletion` still scopes
    the completion id and every member id in it to their household. A one-off can only ever
    carry the one completion being undone, so re-inserting the row under its original id costs
    no history links.
49. **"Skip this time" is hidden on one-offs.** "This time" presupposes a next time; a one-off
    you don't intend to do is deleted, which is a row away in the same sheet. The service still
    handles the case uniformly (skip is completion with `points 0` and `action 'skipped'`), so
    only the affordance is conditional.
50. **The due meta counts days, then names the day, then gives the date.** [4a] draws both
    "in 2 days" and "Sat" without saying where one becomes the other, so: today/tomorrow by
    name, 2–3 days counted, 4–6 days as a weekday, a week or more as "Jul 14" — and with the
    year attached once it isn't this one. `formatDateLabel` is the same scale for a value you're
    _choosing_ ("Tomorrow · Jul 17" [3b]), where the date has to stay visible.
51. **The Toggle's knob was eating the tap.** `input:checked + .track .knob` has a `transform`,
    which promotes the knob into the positioned-element painting step — above the invisible
    `<input>` stretched over the switch. Once a toggle was **on**, a tap in its centre (where a
    thumb lands) hit the knob and did nothing: it could be switched on but never off. Found by
    walking [4c]'s holiday pause. `pointer-events: none` on the track makes the input the only
    hit target in both states. It shipped in plan 02 and would have hit every notification
    preference in plan 10.
52. **Escape listens on the window, not on the dialog** (amends #36). A form action that
    re-renders its own submit button drops focus to `<body>`, so a keystroke aimed at a sheet
    that is still on screen never reaches its `keydown` handler — [4c]'s holiday pause is
    exactly that shape, since it posts and stays open. Both dialogs now listen on the window and
    ask `ownsEscape`: the innermost dialog answers, and when the keystroke came from outside
    every dialog, "innermost" is the last open `<dialog>` in document order — the same thing for
    the one nesting we build, since a confirm is rendered inside its sheet.
53. **Two shared components grew rather than being forked.** `SegmentedControl` takes an `href`
    per option and becomes real navigation (`<nav>` + `<a aria-current>`), which is what the
    To do / History switch is — `bind:value` with a `goto` in an effect would have been a
    router pretending to be a control. New: **`DateField`**, TextField's shape around a real
    `<input type="date">` — it posts with the form action and opens the platform picker, and
    the browser's own picker button is stretched invisibly across the row so the whole field
    opens it, which is what the chevron in [3b] promises. The friendly reading ("Tomorrow ·
    Jul 17") sits beside the value rather than replacing it.
54. **A new task defaults to Anyone · every week · due today · Medium.** [3b] draws an example
    (Elisabeth, every 2 weeks, tomorrow), not a default. Anyone asks nothing of you and matches
    the starters; "every week" is what this app is for; **today** rather than the mockup's
    tomorrow because the starters are due today (#22) and one screen shouldn't disagree with
    the other about what "add a chore" means.
55. **Notification copy lives in the title, not the body.** [4e] and [7h·2] draw one content
    line under a "Choreganized"/"Choreganized · Timer" header, which reads as though the app
    name were our `title`. It isn't: Android and Chrome print the app/origin themselves above
    whatever we pass, so a title of "Choreganized" would only buy a duplicated line and push
    the message into the smaller, first-truncated slot. SPEC's strings ("🛒 {member} added {n}
    items to the list", "☑️ {task} is due today — your turn") are therefore the `title`, and
    `body` is optional supporting text — the structure the mockups draw, with the sentence that
    matters in bold.
56. **The service worker precaches assets and never pages.** ARCHITECTURE's "network-first for
    navigations with an offline fallback notice" is implemented as: hashed build assets +
    `static/` cache-first, navigations straight to the network, and a self-contained "You're
    offline" page when that fails. Caching rendered pages would be the other reading, and it
    buys a household staring at yesterday's shopping list believing it — plus one member's data
    sitting on the device after they sign out. There are no offline mutations in v1 (SPEC §8),
    so there is nothing an offline page could usefully do anyway. _(Pages are kept since #368,
    which answers both objections. The rest stands.)_
    Two follow-ons: the worker does **not** `skipWaiting()` (an open tab is still lazy-loading
    the previous build's chunks; the new worker takes over when the last tab closes, which is
    also when its `activate` deletes the old cache — verified), and the offline page is the one
    place outside `app.css` with literal colour values, because it is served precisely when
    nothing else can be fetched.
57. **Settings stands up in plan 05 with only its Notifications section, reached from Home's
    avatar stack.** Enabling push is a permanent per-device decision, so it needs a permanent
    home; [6a] opens with a back chevron, so something has to lead there, and the household's
    faces are the obvious door. Plan 10 owns the screen and may move the entry point.
    The one-time Home prompt is `EnablePush variant="prompt"`, which renders **nothing** unless
    push is genuinely available and unanswered on this device, and remembers a dismissal in
    `localStorage`. It's drawn with `Banner`, which gained two props for it: `onclick` (the
    action pill becomes a real button) and `ondismiss` (a trailing ×). With either set the card
    itself stops being the target — nesting a dismiss button inside a card-sized one is invalid
    HTML — so `href` remains the "whole card is the link" case.
58. **Push sends default to a 12 h TTL, and the shopping ledger counts attempts, not
    deliveries.** web-push defaults to four weeks; everything this app sends is about _now_, so
    a phone that was off all weekend must not wake to Friday's nudges (the test notification
    drops to 60 s). The 15-minute shopping coalescing window is stamped when a notification is
    _set off_, before the send resolves — keeping it synchronous is what makes "one per member
    per 15 min" a guarantee rather than a race, and the alternative (stamp only on successful
    delivery) would let a burst of adds all slip through together. The cost is an edge case
    nobody will meet: turning the preference on within 15 minutes of a housemate's add delays
    the first notification.
59. **Notification and app icons are placeholders drawn from the logo mark** (`icon-192`,
    `icon-512`, `badge-72` in `static/icons/`) — full-bleed sage, since Chrome circle-crops a
    notification icon and Android masks an app icon, and a house-only monochrome badge because
    sparkles are noise at 24 dp. Plan 11 ships the real set; until then a notification is drawn
    with our mark rather than the browser's default globe.
60. **A holiday defers a nudge; a switched-off toggle spends it.** The reminder sweep claims a
    task's flag whenever at least one person the nudge is for is home — whatever their
    notification preferences — and doesn't claim it at all while everyone it is for is away.
    The two skips look identical from outside and aren't: the holiday pause exists so that a
    task isn't somebody's problem yet (SPEC §5.5), so the nudge is still waiting for them the
    morning they're back, which the overdue sweep then delivers — the gentlest possible
    "welcome home", and the alternative (marking it sent while they were on a beach) is a
    reminder nobody ever receives. A member who switched the nudge off has already answered, so
    the occurrence is closed: re-asking every minute for the rest of the day would be a
    question that never settles. Reassigning keeps the flags, which is plan 04's call and still
    the right one — the occurrence hasn't changed, so the new assignee hears about it in the
    next morning's overdue nudge rather than in a second push the same day.
    Both flags are claimed with a conditional `UPDATE … WHERE flag IS NULL` _before_ anything
    is sent, so a crash mid-sweep costs a notification rather than repeating one, and a second
    sweep (a slow tick overlapping the next, two processes mid-redeploy) sees `changes === 0`
    and stays quiet.
61. **The overdue nudge wears the chore's own emoji, and an "Anyone" task doesn't claim it's
    your turn.** [4e] draws "🛏️ Bedsheets are overdue — it's your turn", so the overdue line
    picks its emoji from the task name (a dozen keyword patterns, ⏰ when none match) while the
    due line keeps SPEC's ☑️ — on a lock screen the picture lands before the sentence does. For
    an unassigned task the copy borrows the words the overdue card already uses [4a]: "☑️ Take
    out the bins is due today — anyone can pick this up", because "your turn" is a lie about a
    chore nobody has been handed, and SPEC only pins the wording for the assigned case. Both
    live in `services/reminders.ts` rather than `utils/tasks.ts`: it is the one piece of task
    copy the browser never renders, and a keyword table is not worth shipping to a phone.
62. **`sharp@0.35.3` is the only new dependency plan 07 adds**, and nothing is stored as
    uploaded: every photo is re-encoded to a ≤1200px WebP (`quality 80`, `.rotate()` first so
    EXIF-rotated phone photos land upright). A 12 MP JPEG is ~4 MB; the same picture at the
    size a 390px screen shows is under 100 KB — and re-encoding drops the EXIF, including
    where the picture was taken, which is not something a shared household app should keep.
    Verified in the app: a 2000×1400 JPEG became 1200×840 / 8 KB, a 1600² PNG 1200² / 7.5 KB.
63. **A stored photo's filename is a UUID, and replacing one writes a new file.** Same-path
    replacement would leave every phone that had loaded the old photo showing it, so the URL
    would have to be uncacheable; a fresh name per write makes `Cache-Control: private,
immutable` honest. The name carries nothing about the recipe on purpose — a file that can
    be written _before_ its row exists is one no failed insert can half-reference, which is
    why the new/edit actions validate and store the image first and only then touch the
    database (and delete the file again if the row turns out not to be theirs).
64. **The uploads endpoint's gate is a database lookup, not a path check.**
    `/api/uploads/[...path]` answers only if the requested path is some recipe's `imagePath`
    **in the caller's household** — so the filesystem layout is never part of the security
    argument, and a guessed name is unreadable even to a signed-in member of another
    household. Verified: own photo 200, another household's file 404, unknown name 404, no
    session 303 → /login.
65. **`hasIngredients` is a second query, not an `exists (…)` column** (→
    `services/recipes.ts`). Drizzle only qualifies column names when a statement has a join,
    so a hand-written correlated subquery beside a plain `select` compiles to
    `where "recipe_id" = "id"` — both resolved against the _inner_ table, silently always
    false. It shipped that way for an hour and the plan sheet's shopping toggle never
    appeared; the lesson is that a subquery mixing `sql` with Drizzle column references needs
    its generated SQL read at least once.
66. **The week's rows gained a ••• that the design doesn't draw.** [04] shows only the cook's
    avatar, and SPEC §4.1 asks for "long-press/•••" to change or remove a planned meal — a
    long-press is not something a browser hears reliably, and the row itself is already the
    way to the recipe. So a planned row is: tap = the recipe (or the prefilled sheet for a
    free-text meal), ••• = the plan sheet, where **Remove meal** lives.
67. **Reordering ingredients and steps uses arrows, like the store list** (→ #36). [3c] draws
    a drag grip; the grip is gone rather than promising a gesture that isn't there. The rows
    also take Enter as "next ingredient", which is how a list of them actually gets typed.
68. **The shopping toggle in [3d] is our pill `Toggle`, not the design's check-square**, and
    it only appears when the selected recipe _has_ ingredients (SPEC §4.2). Every other
    on/off preference in the app is that pill; a second on/off vocabulary for one sheet would
    cost more than the fidelity is worth. It posts inside the form, so no JavaScript is
    involved in reading it. The cook picker beside it went the other way: [3d] draws bare 28px
    initial circles, but SPEC §4.2 asks for "member chips" and the app already picks a member
    with `Chip` + `Avatar` [3b] — a fourth way to choose a housemate wasn't worth the pixels.
69. **Search is server-side in the library and client-side in the sheet.** `/cooking/recipes`
    is the one cooking screen whose list can really grow, and `?q=` makes a search something
    you can reload, share and go back to (a real GET form, submitted on a 220 ms debounce, so
    it also works without JavaScript). The plan sheet can't navigate, so it filters the
    summaries the page already loaded — instant, and the household's whole library is a few
    kilobytes.
70. **"Share" becomes "Copy recipe" where the Web Share API is missing** (extends #29 rather
    than hiding the row): on a phone it opens the OS share sheet, on a desktop it puts the
    recipe on the clipboard and says so. Either way v1 shares plain text — a public link
    would need a tokenized public route, and nothing in this app is public.
71. **Cook mode's route ships in plan 07 as an honest placeholder.** [7a]'s "Start cook mode"
    had to lead somewhere, so `/cooking/recipes/[id]/cook` exists with the guard, the recipe
    lookup and the dark surface plan 08 will need — and a screen that says what's coming
    rather than half a cook mode. Its two chip surfaces are the one new token, `--cook-surface`
    (the 10% white the dark screens fill buttons and chips with, drawn all over [7b]/[7h]).
    The button's icon is Lucide's `chef-hat`; the mockup's glyph there is a music note, which
    reads as anything but cooking.

72. **`BODY_SIZE_LIMIT=20M` is now required env, because adapter-node's default is 512K.**
    The built server answers **413 before the form action runs** for any body over that, and a
    recipe photo straight off a phone is several megabytes — so uploads would have been broken
    in production while working perfectly in development, which applies no limit at all. Found
    by review, then reproduced against `node build/index.js`: 900 KB multipart → 413 at 512K,
    and at 20M the same request reaches `processImage` and comes back with our own sentence.
    Set in the Dockerfile and `.env.example`, and deliberately _above_ the app's own 15 MB gate
    so an oversized photo gets our wording rather than a framework error page. The general
    lesson is in ARCHITECTURE.md: the dev server is not a proxy for the deployed one, and
    anything that only the built server enforces has to be tested against the built server.
73. **A recipe id travels with the recipe's name, and planning is atomic per table, not across
    them.** The plan sheet posts `title` alongside `recipeId`, so a recipe a housemate deletes
    while the sheet is open still lands as the free-text meal it was named after; before that,
    `readPlanForm` dropped the title whenever an id was present, `planMeal` had nothing to
    write, and it wrote nothing — reporting success and closing the sheet on a meal that did
    not exist. `planMeal` now says whether it planned anything and the action 409s when it
    didn't.
    The shopping add stays a **second** transaction, which is a deliberate deviation from
    ARCHITECTURE's "anything touching more than one table … is a service function using a
    transaction" (which names this very case). `services/shopping.ts` `addIngredients` opens
    its own transaction and fires its own notification, and one Drizzle transaction cannot
    start inside another; more to the point, if the shopping insert fails the better outcome is
    a planned dinner without its ingredients, not a lost dinner. Rolling both back would undo
    the thing the person actually asked for.
74. **"Added by Elisabeth", not the design's "Added by E".** [7a] and SPEC §4.5 both write the
    initial, and it fits the meta row more tidily — but initials collide (Lukas and Lisa are
    both "L") and the recipe view is the one place the app says who added a thing, so an
    ambiguous credit is worse than a wrapped line. The row is `flex-wrap`, so a long name wraps
    rather than pushing the page sideways at 390px.

75. **The podium ranks by competition, arranges outwards from the winner, and hands a tie's
    crown to the earlier `joinedAt`.** 240 / 240 / 160 ranks 1 · 1 · 3: tied housemates get
    identical heights, identical numerals and both wear their own colour, because the alternative
    (breaking the tie for the layout) would draw a leader who isn't one. Exactly one crown
    survives that, and it goes to whoever has lived here longest — the same tiebreak rotation
    and the avatar stack already use — rather than none: the crown is the card's focal point and
    a podium that loses it whenever two people draw looks broken rather than even-handed. Home's
    strip still says "You're tied this month" [8b], which is the honest sentence and doesn't
    contradict the ornament. Columns are placed by putting 1st in the middle and alternating
    outwards (2 · 1 · 3, then 4 · 2 · 1 · 3 · 5), except at two members, where there is no middle
    and the winner takes the left — a leaderboard rather than a podium. The markup stays in
    _rank_ order and CSS `order` does the arranging, so a screen reader hears the standings
    rather than the choreography. A month nobody has scored in yet (the 1st, [8a]'s "empty but
    valid") drops the crown and the numerals and levels the plinths: a rank of 1 for everyone at
    zero would be a claim about a month that hasn't happened.
76. **The history feed pages by month, and the window lives in the URL.** "Load more" hands
    back a _month_ (`?from=2026-06-01`) rather than the next _n_ rows: a month is a landmark you
    can picture before you tap, and SPEC §5.8 already offers the choice. In the URL rather than
    in client state so the view survives a refresh, a share and the back button and works with
    no JavaScript — the button is a plain `<a>` (`data-sveltekit-noscroll`, so the page doesn't
    jump back to the podium). The button names the next month that _actually holds something_,
    found with one `max(completedAt)` query below the window, so a household that went quiet
    over the summer doesn't need three taps to reach one June evening. The podium is always the
    current month regardless of how far the feed has been paged back — "This month" is the
    scoreboard, not a cursor.

77. **Role checks live in the service, inside the transaction.** Plan 10's plan said "all with
    role checks in the service (never trust the client)", and the shape that keeps that true is
    `requireOwner(tx, householdId, actorMemberId)` as the first statement of the same
    transaction that writes — not a check in the form action, which the next action to be
    written can forget. Every owner-only path goes through it (rename, transfer, remove, revoke,
    regenerate), and `updateProfile`/`setNotificationPref` need no check at all because they
    only ever take the id `requireMember` just handed the action. The refusals leave as
    `HouseholdError` codes (`not-owner`, `not-member`, `transfer-first`, `remove-self`) and the
    actions map them to 403/404/409 with copy; a member posting `?/makeOwner` by hand gets the
    403 and an unchanged roster. Regenerating the invite code became owner-only too, which #10
    implied and the service didn't enforce — any member may pass the live code around, only the
    owner decides which code is live.
78. **The holiday pause is one component in two surfaces.** SPEC §6 says Settings offers "the
    same control as 5.5", and the cheapest way to make that a fact rather than a resemblance is
    `components/AwayControl.svelte` — the block plan 04 wrote inside `SnoozeSheet`, lifted out
    with a `surface` prop (`sheet` keeps its sunken well [4c]; `row` goes flat inside Settings'
    white group [6a]). It posts to `?/away` relative to whatever page renders it, and both
    pages' actions call the same `setAway`, so there is one answer to "am I away?" and no way
    for the two screens to drift. It sits beside `EnablePush` at the top of `components/` for
    the same reason: shared by a tab and by Settings, owned by neither.
79. **Leaving asks one of three questions.** [6d] draws the member case only, and the other two
    can't borrow its copy. The **last member** takes the household with them — nothing would be
    left to belong to it — so the confirm says "leaving deletes {household} for good … this
    can't be undone" and the button reads "Delete household & leave"; promising that "your
    points stay with the household" there would be a lie about a household that is about to
    stop existing. An **owner with housemates** is refused outright (→ #11): the modal has no
    destructive button at all, just "Hand over the house first" and a link to Members, because
    an error message after the fact is a worse answer than not offering the action. The service
    enforces the same order — `?/leave` posted by hand as the owner answers 409 — and checks
    "am I the last one" _before_ "am I the owner", so the last member out is never told to
    transfer to nobody.
    **The confirm posts which sentence it showed** (`mode`), and `leaveHousehold` only deletes a
    household when that sentence was the destructive one. The roster it decided from is loaded
    data: a page left open while the last housemate leaves would show "your points stay with the
    household" over a button that now deletes everything. The mismatch is refused with "you're
    the only one here now — reload and confirm again" rather than silently doing the worse thing.
    The other direction needs no guard: over-warning and then merely leaving costs nobody
    anything.
80. **Three shared components grew rather than being forked** (again — cf. #53). `BottomSheet`
    took a `lead` snippet and a `subtitle`, which is [6c]'s header: a 52px avatar beside the
    name, with "Member · joined Jul 4 · 210 pts" under it. `StepHeader`'s `step` became
    optional, so the invite screen reached from Settings → Members shows a bare back chevron
    instead of claiming to be "Step 2 of 2" of an onboarding you finished weeks ago (its CTA
    reads **Done** there, → #28). And `utils/household.ts` now holds the two name limits that
    onboarding had declared twice and Settings would have declared a third time. The one number
    that changed meaning: [6c]'s flat "210 pts" is rendered as "{n} pts this month", because
    every point total in this app is the current month's (→ #9) and a bare "210 pts" beside a
    join date reads like a lifetime score.
81. **Settings stays behind the Home avatar stack** (amends #57, which let plan 10 move it).
    The plan suggested "a small gear/avatar affordance — add it", but [8b] draws exactly one
    thing beside the greeting and it is the household's faces; a gear next to them would be a
    second door to the same room and a shape the design never uses. The stack's `aria-label`
    already says "Settings · Household: {names}", so the affordance is announced even though it
    looks like decoration.

82. **A cook timer is sent as seconds, and comes back as time remaining** — never as an
    instant. The plan sketched `POST /api/timers {label, endsAt, …}`, but `endsAt` from the
    client is the wrong clock: the server's is the one the `setTimeout` and the push are
    scheduled against, and a phone forty seconds out of sync would book its alarm forty seconds
    off. So the body carries `seconds`, the server computes `endsAt`, and `CookTimerView`
    answers with `remainingMs` — which the page turns back into an instant in _its_ clock, so
    the countdown on screen is right even when the two disagree.
83. **The open page claims the alert two seconds before zero** (→ SPEC §4.6 "the open page also
    alerts locally"). The page's countdown and the server's alarm fire at the same instant, so
    "whoever gets there first" is a coin toss between a buzz from the app and a notification
    from the OS. A visible page therefore claims `notifiedAt` — the same flag the server would
    have spent — a little early, and rings itself at zero. A **hidden** page never claims: it
    has probably been throttled to a tick a minute, and the push is the entire point of [7h·2].
    Losing the claim (`{owned: false}`) means the push already went out, so the page shows the
    timer as rung but stays quiet rather than alerting twice.
84. **The timer's _length_ lives in the client, its _deadline_ on the server.** Pause and
    "+1:00" are cancel-and-recreate (→ #15), so a resumed row only knows it was created for
    5:39 — the 8:00 you actually set is gone from the database. `totalSeconds` therefore lives
    in `CookTimer`, which is what keeps the ring reading "how much of what I set is left" across
    a "+1:00" instead of snapping back to full. The trade is visible in one place: a page
    reloaded mid-timer reads the length back as `endsAt - createdAt` and so says "5:39" where it
    said "9:00" before. Honest about the row it found, and cheaper than a column.
85. **The timer state machine is a runes class** (`lib/cook-timer.svelte.ts` — the repo's first
    `.svelte.ts`). Three parts of cook mode read the same timer: the big ring on the step that
    started it, the compact bar on every other step, and the chip row that offers to start one.
    Putting it in the page would have made the page own an interval, three fetches and a
    lifecycle; putting it in the ring would have made the other two ask the ring. This is the
    documented Svelte 5 shape for exactly that, and it keeps all three components dumb.
86. **The ring is pinned; the step text is what scrolls.** [7h] positions the ring absolutely at
    `top: 340px`, which works for the mockup's two-line step and puts Pause below the fold on a
    five-line one — the seeded "Sauté the mushrooms in butter until golden, 8 minutes, season
    well." is five lines at 33px on a 390px screen. So cook mode is a column: header and
    progress, then a scrolling step, then the ring, then the pinned Prev/Next. A countdown you
    have to scroll to pause is not a kitchen timer. The scrolling half fades at its bottom edge
    rather than slicing a chip in half, and while the ring is up the "This step uses…" line
    stands down — [7h] clears that whole area, and the peek sheet says the same thing better.
87. **"Set a timer" is a button in the header, not an overflow menu.** The plan put the manual
    minute stepper "in header overflow"; an overflow menu holding one item is two taps and a
    modal to reach what a second round button reaches in one, on the screen in the app most
    likely to be operated with a knuckle. The parsed-timer chip becomes **Set timer** on steps
    where nothing parses, so the common case never opens a menu either.
88. **Two shared components grew a `tone`, rather than being forked dark** (again — cf. #53,
    #80). `BottomSheet` and `Stepper` take `tone="dark"`: the focus trap, Escape, the scroll
    lock and the clamping are the same problems on any background, and only the surfaces differ.
    Cook mode's chips and buttons stay bespoke, because those really are a different shape.
    Five tokens joined the `--cook-*` family for the pixels the design uses but `app.css` hadn't
    named yet: `--cook-text-2` (the ingredients under a step), `--cook-track`, `--cook-divider`,
    `--cook-amber-line` and `--cook-amber-tint`.
89. **`requireMemberApi` / `requireUserApi`** — the guards for the JSON endpoints (→ #20).
    `requireMember` _redirects_, which is right for a page and useless for `fetch`: a 303 to
    /login arrives as a 200 with a page of HTML in it, so a signed-out timer request would look
    like a successful one. The API pair answers 401/403 instead. `api/push/subscribe` had
    hand-rolled the same check; it now shares these.
90. **A timer rings for ten minutes and then never.** Unlike a task nudge, which is still worth
    having at 13:45 if the server was down all morning (→ #60), "the pasta is done" is worth
    nothing an hour late — it is a lie about a pan. The catch-up sweep only rings rows that
    ended within the last ten minutes, and the push goes out with a 15-minute TTL. The window is
    also what keeps the sweep cheap forever: rows older than it sit below the index range and
    are never scanned again.

91. **The nightly backup is `better-sqlite3.backup()`, not the `sqlite3` CLI.** Plan 11 wrote
    "`sqlite3 .backup`", but the slim runtime image (`node:22-bookworm-slim`) ships no `sqlite3`
    binary, and a plain `cp` of a WAL-mode `.db` mid-write captures a torn file. better-sqlite3
    exposes SQLite's Online Backup API in-process — a consistent snapshot of a live database with
    no writer lock and no extra dependency — so `lib/server/backup.ts` uses it. Verified it
    produces a complete standalone database (1000/1000 rows, no `-wal` sidecar until reopened).
    One file per day at `${DATABASE_PATH dir}/backups/YYYY-MM-DD.db` (on the `/data` volume),
    14-day rotation by filename date, written to a `.tmp` sibling and renamed in so a crash never
    leaves a half-file wearing today's date. The cron gate is the resilient "at or after 03:00
    server-local, once per day" shape from #45 — **server**-local, not household-local, because
    there is one database and it has no household clock (like the cook-timer sweep). The
    already-ran ledger is one in-memory string, harmless to lose: a re-run only overwrites the
    day's file. Restore is documented in `docs/plans/11-pwa-deploy.md` (drop in a snapshot, delete
    the live WAL sidecars, restart). Litestream stays the documented optional upgrade (→ #19).
92. **`viewport-fit=cover` was missing, so every safe-area inset was silently 0.** The app was
    written throughout with `env(safe-area-inset-*)` (tab bar, FAB, sheets, page shell, cook mode)
    — but `env()` only returns real values when the viewport opts into the display cutout with
    `viewport-fit=cover`, which `app.html` didn't set. So on a notched phone the tab bar and FAB
    sat under the home indicator and the code that meant to prevent it did nothing. Fixed on the
    viewport meta; the insets are now live. Related head decision: **`theme-color` stays only in
    the root layout, never in `app.html`.** Cook mode swaps it dark (#88 territory), and two
    `theme-color` metas mean the first wins — app.html's would always be first and freeze it
    light. So the static PWA tags (manifest, apple-touch, favicons, apple/mobile web-app metas)
    live in `app.html`; the one dynamic tag lives in the layout. The scaffold's Svelte-logo
    `favicon.svg` was replaced by the generated mark (→ ARCHITECTURE "PWA").

93. **i18n is a hand-written, type-checked catalog — no library.** `src/lib/i18n/messages/en.ts`
    is the schema (`Messages = typeof en`) and `de.ts` is declared `: Messages`, so a missing,
    misspelt or wrongly-shaped key fails `npm run check` instead of falling back to English at
    runtime. There is no key lookup by string and no missing-key path. Rejected Paraglide and
    svelte-i18n: the call-site edit is identical either way, and this keeps the zero-dependency,
    zero-build-step posture the rest of the app has — at the price of owning ~150 lines of
    infrastructure. **Anything with a number, a name or a plural in it is a function**, so each
    language writes its own agreement rules rather than filling in a shape English chose
    ("3 days overdue" vs "seit 3 Tagen überfällig", "It's Lukas's turn" vs "Lukas ist dran").
    German is **Austrian** (`de-AT`), matching the Europe/Vienna default: `Intl` then writes
    "Jänner"/"Jän." instead of "Januar"/"Jan.", which is the only place the tag changes anything
    this app shows, and the copy uses the Austrian word where one exists ("Mist rausbringen",
    not "Müll"). It is the written standard as Austria writes it, not dialect, so it still reads
    plainly to any German speaker. The locale _key_ stays `de` — it names a language, and that
    is what `members.locale`, the cookie and the switcher speak; only the rendering tags
    (`INTL_LOCALE`, `HTML_LANG`) are regional, which is why those are separate tables and why
    moving to `de-DE` or adding `de-CH` needs no migration.

94. **Which language a request gets: member choice → cookie → `Accept-Language` → English.**
    `members.locale` is nullable and NULL is a _real setting_ — the "System" option — meaning
    "follow whatever device I'm on", which is what lets the fall-through happen. Nothing writes
    a cookie from negotiation; only an explicit choice does, or changing the phone's language
    would stop changing the app's. The cookie exists for the signed-out screens (login, an
    invite link) and to make the first paint after a switch already correct. `<html lang>` is a
    placeholder filled in `hooks.server.ts` — it is the one attribute of the document no
    component can reach.

95. **Switching language reloads the document.** The catalog a component holds is a snapshot
    taken at mount, which is only safe because `<html lang>`, the `Intl` formatter caches and
    every server-rendered string have to change together — and only a fresh request does all of
    that. The switcher therefore calls `location.reload()` itself rather than leaning on the
    browser's default form navigation, which was observed being swallowed in testing: the
    preference saved while the page carried on in the old language, the one outcome that screen
    must never produce. The root layout asserts the invariant (`data.locale !== mounted →
reload`) so it can't silently regress.

96. **Values in `utils/`, words in the catalog.** `EFFORTS`, `REPEAT_PRESETS`, `SNOOZE_PRESETS`,
    `STARTERS`, `MEMBER_COLORS` and the task-section order all carry a `key` and no label —
    "Small" and "Klein" are two names for `points: 5`. Same rule server-side: `TaskSection`
    ships its key and not a heading, `ShoppingGroup.name` is null for the virtual "Other" group,
    `UploadError` carries a code rather than a sentence, and `TaskContext` grew a `locale`
    beside `today`/`timezone` for the handful of rows that come back already written out.
    **Household content is never translated** — task names, recipes, stores and meal titles are
    what the household typed. The starter chores and the three default stores are _seeded_ in
    the creator's language and are theirs to rename from then on.

97. **Units are stored canonically and labelled per language**, so switching language re-labels
    the list rather than rewriting it: the column keeps `tbsp`, the screen reads "tbsp" or "EL".
    `UNIT_ALIASES` reads both languages into the same canonical unit, so "2 EL Öl" and
    "2 tbsp oil" store identically and each round-trips through the edit form in whichever
    language is on. Anything a member typed that isn't in the table shows exactly as typed.

98. **A push notification is written in the recipient's language, not the sender's.** It is the
    one place the app addresses somebody who isn't making the request — a shopping nudge goes to
    the _other_ housemate, and the morning sweep has no request at all. So `sendToUser` /
    `sendToMembers` take a `PayloadFor` callback instead of a finished payload, and `deliver`
    encodes once per language actually in play. `push_subscriptions.locale` records what the
    _device_ was reading when it subscribed, which is what makes "detect the system language"
    true for notifications as well as pages; an explicit `members.locale` outranks it.

99. **The meal plan reaches two weeks — this one and the next — and which is on screen lives in
    `?week=YYYY-MM-DD`.** Planning happens _before_ the week it plans, so "current week only"
    (SPEC §4.1) made the tab useless on the evening the plan actually gets made. The window goes
    in the URL rather than in component state, so it survives a reload, a share and the back
    button: the shape the history feed's `?from=` established (→ #76). `getPlan` takes the param
    as `unknown`, normalises any day of a week to its Monday, and clamps anything else to this
    week rather than erroring — a bookmark from a fortnight ago should open on this week, not on
    an empty window with no way back. Free paging was rejected: a meal plan has no landmarks to
    page through, and two named windows let the control _name_ them (`SegmentedControl` in link
    mode, the shape /tasks ↔ /tasks/history already uses) where two chevrons flanking a date
    range would have to be decoded — and the inactive segment's count ("Next week · 0") is
    itself the nudge to go and plan. Three consequences. **(a)** The `<h1>` gives up "This week"
    and becomes "Cooking" like every other tab root — a deviation from [04], where the heading
    was the only thing naming the week, but a 30px Fraunces "This week" directly above a control
    also saying "This week" is the screen we did not want. **(b)** `today` still comes from the
    `(app)` layout, so `isToday` stays a fact about the date: on next week nothing is sage and
    `MealRow`'s "Tonight ·" line falls to "{name} cooks" with no change to that file. `WeekStrip`
    stays non-interactive — the meal rows below are already one tap target per day, and the
    switch above is a labelled control where chevrons in the strip would be a smaller, invisible
    one. **(c)** "Add ingredients to shopping list" is unchanged and still defaults **on** for
    either week: `shopping_items` carries no date, so the toggle has always meant "put these on
    the list now", and shopping ahead is precisely why the plan gets made on a Sunday. Because
    both weeks ship in one 14-day query, a recipe's "Add to plan" day picker [7a] lists both
    under THIS WEEK / NEXT WEEK rather than being stranded on the current one. Note the plan
    sheets are opened from client state inside a `<dialog>`, so they do not exist at all without
    JavaScript — the segments are the part of this feature that works without it.

100. **The ingredient row keeps its one typed line; structured controls are a second way to write
     it.** [3c] draws one line per ingredient and the server has always parsed it (→ #14, whose
     "plain text" is about what the form _posts_ — still true), but nothing on screen ever said
     what the parse made of it: "2 x 400 g tins tomatoes" is stored as 2 pcs of an ingredient
     _named_ "400 g tins tomatoes", and that name is what cook mode underlines and what the
     shopping list dedupes on. So each row now carries a quiet amount chip in the column [7a]
     prints the amount in, and tapping it opens `cooking/IngredientSheet` — name, amount, and
     [3a]'s unit picker plus a "no unit" option, because salt is not measured in pieces. The
     sheet **posts nothing**: it takes the line apart with `parseIngredient` and hands a line
     back, so `readRecipeForm` still reads one `ingredient` field per row, `writeChildren` still
     calls the one parser this app has, and every recipe written before this edits and re-saves
     byte-identically. Three parallel field arrays were rejected — they stay aligned only while
     every row posts every field, and one row that skipped one would silently move somebody
     else's grams onto the wrong ingredient with no error anywhere. Fully structured rows were
     rejected twice over: a name, an amount, a unit and three controls do not fit one line at
     390px, and twelve ingredients would become twelve trips through a native picker instead of
     twelve lines and an Enter. The chip is a `<span>` server-side and a `<button>` after
     hydration, so a browser with no JavaScript loses the sheet and keeps both the recipe and
     the reading.

101. **A recipe amount is typed, not stepped — and the sheet says what its line will be read
     as.** [3a]'s quantity is a `Stepper` because a shopping list counts things; a recipe
     measures them. `Stepper` rounds on blur and carries `step="1"`, so opening it on "½ tsp
     salt" would round the half away — and `parseIngredient` accepts "½", "1 1/2" and "1,5"
     while `formatAmount` writes the glyph back, precisely so that round trip holds (→ #42). The
     amount is therefore a `TextField` held as _text_ with `inputmode="decimal"`, and the same
     parser the server runs reads it back. Adding a `step`/`precision` escape hatch to `Stepper`
     was rejected: it is shared with /shopping and cook mode's minute sheet, and stepping
     quarters through "400 g" is nonsense. The honest limit of composing three fields back into
     one line is that a few names cannot be escaped — "1 Packung Nudeln" reads back as one _pack_
     of "Nudeln", "7up" as 7 of "up", because the first word is a unit alias or a numeral. There
     is no spelling that avoids it while the line stays the wire format, so
     `composeIngredientLine` returns the reading alongside the line and the sheet shows it live
     under the fields ("Saved as **1 Pck. Nudeln**"). Nothing is silent; the alternative —
     refusing the save — would leave someone with a row they cannot express and no way forward.
     The unit `Select` is never disabled for the same reason: a disabled `<select>` leaves the
     tab order and takes its own explanation with it, so the hint says "Only saved with an
     amount" and the preview shows it happening.

102. **Three cook timers at once, and a refusal instead of a replacement.** One at a time was
     never a data rule — `cook_timers` has no unique index — it was `startTimer`
     blanket-cancelling every live row for the person before inserting. Fine while the screen
     could only show one, actively harmful once it can show three: cancelling a timer somebody
     is still watching is silent, and silence is the one thing a kitchen timer must not be. So
     the blanket cancel becomes a counted check in the same transaction against
     `TIMERS_MAX = 3`, throwing `too-many-timers` → 409, plus an explicit `replaces` on the start
     input naming the one row the caller is genuinely handing in. Three because a kitchen watches
     a pan, an oven and a kettle, and because ring + two bars is what fits above the Next button
     at 390px (→ #86). The cap lives in `lib/utils/timer-parse.ts` beside the duration bounds,
     for the reason those do. `getActiveTimer` becomes `listActiveTimers`, ordered `endsAt, id` —
     soonest first, with the tiebreaker the old `desc(createdAt)` lacked, and unlimited, so an
     overflow row stays visible and cancellable rather than becoming an unstoppable phantom push.
     Two consequences worth naming: **"+1:00" now has to name the row it replaces**, because it
     used to lean on the blanket cancel and would otherwise orphan a live row that rings a pan
     already off _and_ eat a cap slot; and the two-taps race that could leave _zero_ live rows
     under a running countdown — killing the locked-phone push entirely — cannot happen any more,
     since no request touches another's row.

103. **The timers belong to the app, not to cook mode.** `CookTimer` was built for cook mode and
     died with it, which is why a timer you walked away from was invisible.
     `lib/cook-timer.svelte.ts` grows a `CookTimers` manager exported as a module singleton, and
     cook mode reads it instead of constructing one. This is #85's argument one ring out — three
     dumb readers become four, one of them a different screen — and it settles the thing that
     makes a second countdown dangerous: the claim (→ #83) lives in the store, so there is
     exactly one claimer whatever is on screen, and no two surfaces can race for one
     `notifiedAt` and leave the loser silent while no push was sent either. The manager owns one
     200ms interval for all three, because three countdowns off by a tick is exactly what a
     kitchen notices. It also makes the dock appear _when you leave_: the `(app)` layout load
     reads no `event.url`, so it does not re-run on a client-side navigation, and a
     load-data-only banner would need its own invalidation key to show up at all. **A module
     singleton on a server is shared between requests**, so it is written only from `$effect`s —
     which never run during SSR — and every write refuses outside the browser. Two prices are
     accepted rather than hidden. The ring is no longer server-rendered, so a reload with a timer
     running paints the step first and the ring on hydration; and `sync` **must** be called
     inside `untrack`, because it reads the `phase` and `remainingMs` the ticker writes and would
     otherwise re-run five times a second against stale load data and delete live timers. A
     paused timer still exists only in the tab that paused it (pause deletes the row, → #15),
     which the dock cannot show and a reload still loses.

104. **The dock is fixed above the tab bar, and it is not a `Banner`.** Every existing banner is
     in normal flow, which is right for something you read once and wrong for something you
     glance at while scrolling a shopping list. So the dock borrows the tab bar's own positioning
     — pinned to the 480px column rather than to the viewport — sits above it at `z-index: 11`
     (it never overlaps the tabs, and 11 keeps `--shadow-tabbar`'s upward throw off its edge),
     and the shell makes room via `--timer-dock-h`, which the FAB also reads so it stops covering
     the chevron. Not `ui/Banner`: its two variants are token-bound to danger and info, its
     `href` form deliberately suppresses `onclick`/`ondismiss` — and this row is both a way back
     and a dismiss — and it is not an alert but the compact rendering of a running timer, i.e.
     `CookTimerBar` with a different job. It carries `role="status"`, because outside cook mode
     it is the only in-app surface a rung timer has. Running is sage, rung is terracotta, which
     in this app already means "now". No new colour tokens.

105. **Bought items leave their store group for one "Recently bought" section, and the split is
     one function both halves call.** SPEC §3.1 used to send a checked row to the end of its
     group, which is fine for the two items the mockup strikes through and wrong by the end of a
     real trip: the store headings stay, the rows you still need get pushed down, and the last
     screen of a shop is mostly things you already have. So checked items leave the groups
     entirely and collect in one collapsed section under them, newest first, across all stores —
     a store with nothing left to buy disappears with them. Collapsed by default because "what's
     in the trolley" is context and the header's "4 of 9 done" is the part you actually check;
     open by default when there is nothing left to buy, or the screen would read as an empty
     list. What made the old shape awkward was that the order lived twice — an `ORDER BY` in
     `getShoppingList` and a comparator in the browser, "keep them in step" — and an optimistic
     tick now moves a row _between two lists_, which is far more than a sort. So the service
     returns the list flat and `utils/shopping.ts` `splitList` groups it: once on the server for
     the first paint, again in the browser on every tick, one definition. Grouping needs the
     stores in walking order, which the page already loads for the sheet's chips.

106. **The add field completes from a table of its own, and the whole pool goes to the browser.**
     "Type Rind, get Rinderhackfleisch" cannot be a query over `shopping_items`: those rows are
     deleted 12 h after they're checked off (→ #13), so the list is a shopping trip and a
     household's vocabulary has to outlive it. Hence `shopping_suggestions` — one row per
     distinct name, upserted on every add, rename and recipe pour-in, keyed on
     `(household, lower(name))` so capitalisation doesn't fork a word into two.
     Renaming counts as using a name: the point is that somebody fixing a typo stops being
     offered the typo. The pool is then sent **whole** with the page (250 most recent names, a
     few KB) and filtered in the browser, rather than through a per-keystroke endpoint — the
     field's entire promise is that it keeps up with typing, JSON endpoints in this app are for
     push, timers and uploads (→ ARCHITECTURE "Server patterns"), and a household's vocabulary is
     small enough that the request would cost more than the data. Ranking is three tiers — the
     name starts with what you typed, a word inside it does, it appears anywhere — because
     German compounds make a plain prefix match useless ("hack" must find
     "Rinderhackfleisch"); ties break on recency. Names already on the list are filtered out
     client-side: offering something three rows below is an invitation to buy it twice. No
     pruning job — the table grows by distinct words, which a household of two exhausts long
     before it becomes a row count worth a cron.

107. **The undo bar is the tick's receipt, not a second source of truth — and it is the one place
     the app inverts.** #105 moves a ticked row out of its store group and into a section that is
     folded up by default, which makes the one thing you might want next — putting it back,
     because that was the wrong line — the hardest thing on the screen to find. So a bar appears
     above the tab bar for five seconds: "**{item}** checked off · Undo".
     It is dark, which took a beat to justify in a warm, soft app that has exactly one dark
     surface on purpose (cook mode). But a toast's real job here isn't to be pretty, it's to
     _not read as a row_ in a UI that is otherwise all cream and white — and every lighter option
     fails that. Sage collides with the checked-state sage; a cream pill dissolves into the
     sheets. Inverted is the only surface on the palette that says "message, not list" at a
     glance. The dark is `--ink` (which cook mode already is) warmed a touch to `--toast` so it
     doesn't go cold beside the paper, and it stays Choreganized's rather than a system
     snackbar's by keeping the sage check dot and a sage "Undo" — the latter lifted to
     `--toast-accent` because plain `--sage` on the dark is ~3.9:1, under AA (the lifted one
     clears it at ~5.8:1). Text borrows cook mode's off-whites. No new dark _surface_ concept —
     the same ink, one transient spot.
     Furniture-wise it borrows `TimerDock`'s framing (the 480px column, the `rise`), sits at
     `z-index: 12` and reads `--timer-dock-h` so it stacks above a running timer rather than on
     it — one more reason that dock is not a `ui/Banner` (→ #104), and the same reason this is a
     feature component in `components/shopping/` rather than a `ui/Toast`: one caller, and the
     undo is a form action, not a callback.
     Three things it deliberately does not do. It does not queue: a second tick replaces it, so
     the bar always speaks about the last thing you did, and everything before that is in
     "Recently bought" — which is also why a five-second timer is not a WCAG 2.2.1 problem here,
     since the action it offers never actually expires. It does not wait for the server: it is
     shown the instant the row moves, like every other optimistic edge in this list, and takes
     itself away again if the tick comes back a failure. And it says nothing when you _un_-tick
     something, because that is already an undo.

108. **Recipe import reads Schema.org JSON-LD, and that needs no dependency and no AI** (→ plan
     12, SPEC §4.7). Nearly every recipe site embeds a `<script type="application/ld+json">` with
     a `Recipe` in it, because Google's rich results ask for one — so the import is a fetch, a
     regex for the script bodies, `JSON.parse`, and a walk to the first `Recipe`. The regex is
     safe precisely here: a `<script>`'s content can't contain `</script>`, so a non-greedy match
     to the first close tag can't under-run, and no HTML parser is pulled in for it. The walk
     handles the shapes real sites use — a top-level object or array, a `@graph` wrapper, `@type`
     as a string or an array — and a malformed block is skipped, not thrown on, so one blog's
     stray comma doesn't lose the recipe in the next block. The mapping keeps ingredients as
     **raw lines**, not parsed columns: the editor already parses a typed line to (amount, unit,
     name), so a line stays in exactly the shape the user types and an imperfect parse is visible
     and fixable before Save. Microdata/RDFa are out of scope — JSON-LD covers the overwhelming
     majority, and the dead-end page is plan 13's AI fallback. The parser is a pure module
     (`utils/recipe-jsonld.ts`) with its own `node --test` suite, kept free of `$lib`/server
     imports so the runner can load it and the mapping is pinned against regressions.

109. **The import fetch is SSRF-guarded to "public hosts only", and DNS-rebinding is explicitly
     out of scope** (→ `server/recipe-import.ts`). The server fetches a URL the user typed, so it
     resolves the hostname and refuses any address that is loopback, RFC-1918 private, link-local
     (which includes `169.254.169.254`, the cloud metadata endpoint), CGNAT or reserved — for
     both IP families — `http(s)` only, and it re-runs that check on **every redirect hop** by
     following redirects by hand, because a 302 to `http://127.0.0.1/` is the oldest trick there
     is. The response is bounded too: ~10 s, ~3 MB, `text/html` only, redirects capped at ~5. What
     it deliberately does **not** do is pin the connection to the vetted IP, so a hostname that
     passes the check and then re-resolves to a private address between the check and the fetch
     (DNS rebinding) is not defended against — a real hardening for a public multi-tenant service,
     but disproportionate for a two-person household app fetching recipe blogs, and it would mean
     a custom `undici` dispatcher. The address is resolved and checked immediately before the
     fetch, and the residual TOCTOU window is accepted. (Closed since: → #377.)

110. **An imported photo is downloaded before Save, previewed as a data URL, and attached only if
     it's an unclaimed temp file.** The plan wanted the editor to show the _real_ photo it would
     save (not a hotlink to the source, which leaks the reader's IP and can be hostile), so the
     image is fetched server-side through the same sharp→WebP pipeline as an upload and written to
     a temp file straight away. But that file isn't attached to any recipe yet, and the image
     endpoint (rightly) serves only a file some recipe in _your_ household owns (→ #62, SPEC §8) —
     so it can't serve the preview. Rather than open a second, less-scoped serving path, the
     preview is **inlined as a `data:` URL** (the bytes are the user's own download, in the user's
     own page — no new surface), and the editor carries the temp path in a hidden field. Save
     attaches it through `claimImportedPhoto`, which refuses any path that is already some recipe's
     `imagePath` — the one query in the app deliberately _not_ scoped to a household, because
     without it a member could post another household's photo path and read that picture through
     their own recipe. A genuine temp file is owned by nobody (nothing is persisted before Save),
     so it passes; the random-UUID filename makes guessing an in-flight one a non-threat.
     **Cleanup**: a fresh pick or a removal deletes the temp on Save; a cancelled or closed import
     leaves it unreferenced, and a nightly cron sweep collects unreferenced recipe photos older
     than 24 h (the age floor is longer than any editing session, so a still-open editor's photo
     is never pulled out from under it). That sweep is the one place the uploads dir is listed,
     and it's maintenance only — serving security is unchanged.

111. **The share target is `GET`, and it also reads a URL out of `?text=`.** The manifest
     registers `/cooking/recipes/import` as a share target with `url`/`text`/`title` params; the
     page prefills the field and auto-submits. Android browsers frequently share a page as plain
     text with the link _inside_ `text` (or `title`) rather than in `url`, so the load pulls the
     first `http(s)` URL out of those as a fallback. `GET` (not `POST`) because the share carries
     no file — plan 13's photo-share will add the `POST`/`multipart` variant.

112. **AI recipe import uses the household's own Google Gemini key, stored plaintext, and never
     acts without an explicit tap** (→ plan 13, SPEC §4.7, §6). The fallback for what JSON-LD
     import (→ #108) can't read — a page with no `Recipe` markup, text pasted from a bot-blocked
     site, photos of a cookbook — is one `@google/genai` (v2.13.0) call on the current Flash
     model (vision-capable, cents an import). The model is **`gemini-flash-latest`** — an alias
     Google keeps pointed at the live Flash model — not a pinned version, because Google retires
     versions aggressively and often early: the originally-pinned `gemini-2.5-flash` began
     returning `404 "no longer available"` around 2026-07-09, _weeks_ before its own scheduled
     Oct-16 shutdown, breaking every request. `GEMINI_MODEL` in the env overrides the alias
     without a code change if a rotation ever needs a specific id, and a `404` now maps to a
     distinct "model unavailable" message instead of a generic failure (→ services/ai-import.ts). The key lives in `households.geminiApiKey` **in the
     clear**: the DB is this household's own file in a single-tenant container, so any key that
     could decrypt it would have to sit in that same container — encryption there buys nothing
     real. It never reaches the browser (server-only modules; Settings returns a masked
     first-four-plus-last-four hint plus a set/unset flag), and only the owner can set or remove it
     (`requireOwner` in the write, → #10). Extraction is structured output against a hand-written
     `responseSchema` (no zod in the tree) → the same `RecipePrefill` the link importer produces,
     so all paths converge on the [3c] editor and **nothing is ever saved by the model** — each
     extraction opens the editor with a "check before saving" note. Ingredients stay raw lines
     (→ #108); recipe content keeps its source language (→ §9). The page path **re-fetches** the
     URL on the tap rather than caching the stripped HTML across the request — a second guarded
     fetch of a page that just succeeded is cheap, keeps the action stateless, and avoids
     round-tripping tens of KB through a hidden field. Other providers and on-device models are
     out of scope (a PWA has no bridge to on-device Gemma; browser-local inference is GB-scale
     downloads). _Superseded in part by #146 (plan 20): the household now brings a key for any of
     four providers plus an optional backup, the SDK and `GEMINI_MODEL` are gone, and the key moved
     to `ai_connections`. The plaintext call, the masked hint, owner-only writes, "the model never
     saves" and the re-fetch all stand. On-device models stay out of scope._

113. **Gemini errors are mapped by HTTP status, because the SDK has no typed error hierarchy**
     (→ `services/ai-import.ts`). Unlike Anthropic's SDK, `@google/genai` throws a single
     `ApiError` carrying a numeric `status` — there is no `AuthenticationError`/`RateLimitError`
     class to catch. So the mapping reads the status: `429` → "try later", `401`/`403` → bad key,
     and a rejected key's actual shape — a **`400` whose message says "API key not valid"** — is
     matched on that message, not on a class. Anything else, and an empty or unparseable model
     reply, becomes a generic "couldn't extract" — the raw API string is never shown to the user.
     _Since #146 the same by-status reading covers all four providers, without any SDK
     (→ `server/ai/http.ts`)._

114. **One "Add a recipe" chooser replaces the New button + separate import link, and the import
     screen is focused per mode** (→ plan 14, SPEC §4.3/§4.7). Plans 12–13 left three doors to a
     new recipe — the New FAB, a quiet "Import from a link" link, and a stacked import page whose
     link field sat above two collapsed AI sections — which read as an afterthought. Now the FAB
     (and the empty-state button) open a single bottom-sheet chooser with four rows: **From a
     link**, **From a photo** (AI), **Paste text** (AI), **Enter by hand**. The two AI options
     are kept **separate** rather than folded into one "AI" entry, because a camera and a paste
     are different actions and "From a photo" is the flagship worth its own row. The chooser is
     dumb (static links); the two AI rows route to Settings — not a dead end — when no key is set,
     which also makes the feature discoverable. The import route reuses its five actions but
     renders **one focused method per `?mode=`** (`link` default, `photo`, `text`), so each is a
     clean screen; the link→AI "Try AI extraction" stays as an in-context escalation with quiet
     links across to the photo/text modes. The share target keeps landing in link mode.
115. **A task can be worth 0 points** — the effort chips gain a **None · 0** preset ahead of
     Small (→ SPEC §5.2). The service already clamped to `[0, POINTS_MAX]`, so this is a UI
     affordance only; extends #2's "canonical four" to five. It's for a chore worth _tracking_
     but not _scoring_ (a shared reminder, a "did you lock up?") — a 0-point completion is still
     logged to history, still rotates and reschedules, and simply adds nothing to the month.
     The badge reads "+0" like any other; not special-cased, because a zero the member chose is
     not a zero worth hiding.
116. **Completing someone else's task asks "who did it?", and rotation follows the doer**
     (→ SPEC §5.4). Ticking off a task assigned to another member raises a two-answer choice —
     **I did it** (credit the tapper) or **{name} did it** (credit the assignee) — because the
     old silent behaviour was ambiguous: the points went to the tapper while the row's label
     said "it's {name}'s". The credited member gets the points, the celebration and the history
     line. For an **alternating** task the next turn now advances from whoever did it, not from
     the standing assignee: so "I did it" on a turn that was your housemate's hands the next one
     back to _them_ (it stays their turn), while "{name} did it" alternates on as if they'd
     ticked it themselves. Own tasks and "Anyone" tasks are unchanged — no choice, tapper
     credited. **Skip** is deliberately untouched: nobody claims a skip, so its rotation still
     advances from the assignee. Own/"Anyone" completions are behaviourally identical to before,
     since there the doer _is_ the assignee.
117. **Tasks stats stay descriptive, not a completion rate** (→ SPEC §5.1, §5.8). We considered a
     "% of my tasks done" figure and rejected it: an honest completion rate needs to count the
     turns that were _ignored_, which the model doesn't record (the task row is the occurrence —
     #5 — so a missed occurrence leaves no trace), and reconstructing it (auto-skip on rollover,
     or an occurrences table) reintroduces exactly the complexity #5 avoided, for a number that
     nags rather than encourages in a two-person house where the overdue list is already visible.
     What shipped instead:
     - **To do** loses the per-member points tiles and the "Recent history" preview; a single
       summary link ("{n} done this week · See history") takes their place, and the To do tab
       drops its count.
     - **History** becomes a stats landing: a **"How chores are split"** card and a **Points**
       board; the full day-grouped feed moves one level down to `/tasks/history/all` behind an
       "All completed chores" link. The month **podium** is retired from the product — the points
       board replaced it — and survives only as a design-kit component (its `getPodium` producer
       was removed; `countTasks` went with the tab count).
     - **Chore split** is _by design_, computed from the current recurring tasks, not history:
       each task's load = points × occurrences-per-day, a fixed assignee carries theirs alone, a
       rotating or "Anyone" task is shared equally across the roster, and one-offs / 0-point
       chores don't count. It answers "is the plan fair on paper?", which points never could.
     - **Points board** totals `done` completions over a rolling window — 30 / 90 / 365 days or
       all-time, default 3 months — chosen via a URL param (`?range=`) so the toggle is a link
       that survives refresh and needs no JavaScript. `monthPointsByMember` now delegates to a
       ranged `pointsByMemberSince`.
118. **Shopping items drag-to-reorder within their store group** (→ SPEC §3.1), and it's the
     app's first real drag — #44 shipped arrow buttons for _stores_ and left "a full
     drag-to-reorder can build on `writeOrder` the same way when it lands"; for items it
     lands as drag, because a shopping list is walked aisle by aisle and a per-row up/down
     pair is a poor fit for a long group. New column `shopping_items.sort_order` mirrors
     `stores.sort_order` (contiguous from 0 per household **and store**); migration `0007`
     backfills each item's rank from the order it was already shown in (`created_at`, `id`),
     so an un-dragged list looks unchanged. `compareOpen` now leads on `sort_order` — all-0
     until a drag, so `created_at` still decides an untouched group. Service `reorderItems`
     is `moveStore`'s shape (`writeItemOrder` = stores' `writeOrder`), trusting the client's
     _order_ but not its _set_: only this household's open items in that store are renumbered,
     so a stale tab can't drop rows or pull in another group's item. `addItem`/`addIngredients`
     append at the group's `max + 1` (the `created_at`-stagger hack in `addIngredients` is
     gone — `sort_order` governs now).
     - **New dependency: `svelte-dnd-action`** (`dragHandleZone` + `dragHandle`). Chosen over
       a hand-rolled pointer implementation for touch long-press, edge auto-scroll and
       keyboard/`aria` — a mobile list dragged with a finger needs all three, and they are the
       fragile part to write by hand. A **type per group** (the store id, or a token for
       "Other") keeps a drag inside its own group: dropping never reassigns a store — that
       stays in the edit sheet.
     - **A grip handle, not whole-row drag**: the row already has two tap targets (check off,
       open sheet), so the drag lives on its own `GripVertical` handle rather than fighting
       them for the touch. `ShoppingRow` gains a `reorderable` prop; **"recently bought" is not
       reorderable** — it's ordered by when things were ticked (`compareBought`), not by hand.
     - **Optimistic, like a tick**: `ShoppingGroup` owns a local copy of its items that
       `dndzone` reorders live, posts the result through a hidden `?/reorder` `use:enhance`
       form, and reconciles against the page's list — the page still decides membership (a
       tick pulls a row into "recently bought", quick-add appends one) — on everything except
       the drag in hand and the order still saving.

119. **"Good morning" starts at 05:00, not midnight** (Lukas, 2026-11-22). Between 00:00 and
     05:00 Home still says "Good evening": up at one in the morning is a late evening, not a
     morning. 05:00 is when the raccoon wakes up (#260), so greeting and raccoon agree.
     `utils/greeting.ts` owns the hours.

## Open questions (non-blocking, defaults chosen)

- **Production domain** — invite links & OAuth redirect need the final origin (design shows
  `choreganized.app`). Default: whatever Coolify serves; set `ORIGIN`/`BETTER_AUTH_URL`.
- ~~**Google OAuth credentials**~~ — **resolved 2026-07-22**: the GCP OAuth client exists, the
  keys are in `.env`, and Lukas walked the sign-in round-trip by hand. Agent sessions still
  can't drive it (Claude must never enter the owner's Google login), so the temporary
  email-password switch stays the way plans verify auth — see the memory note and plan 00.
- ~~**Language**~~ — **resolved 2026-07-24**: English + German, switchable in Settings, with
  the browser's own language as the default (→ #93–#97, [SPEC §9](SPEC.md)). A third language
  is `LOCALES` + one catalog file; nothing else changes.
- **Recipe share** ([7c] "Share") — v1 ships plain-text share (Web Share API). Public share
  links would need a tokenized public route; deferred.

## Later (explicitly out of v1 scope)

<!-- Careful: entry 119 runs on from the end of the list below ("…iOS polish pass. 119. **The
theme is…"). It looks like a typo and it is, but breaking it makes Prettier read everything from
1 as one ordered list and renumber 119+ — every `DECISIONS #N` citation in `src/` and `docs/`
would silently point at the wrong entry. Fix it only together with those citations. -->

~~SSE live updates~~ — resolved 2026-09-10 (→ #135) · passkeys · ~~email auth~~ — resolved 2026-10-27 (→ #178) ·
Apple sign-in · multi-household · meal slots beyond dinner · offline mutations ·
iOS polish pass. 119. **The theme is a per-device cookie, not a column on the membership** (→ SPEC §10). Language
is stored on `members.locale` because the server genuinely needs it — the cron sweep has to
address a push notification in its recipient's language. Nothing on the server needs a
_colour_, so the cookie is the whole setting rather than a mirror of one: no migration, no
service, and it works on signed-out screens (login, an invite link) for free. It is also
the more correct answer for what a theme _is_ — a property of the screen you are reading
on, not of the person or the house, so a phone read in bed can be dark while the laptop on
a bright desk stays light. A missing cookie is the "System" option, exactly as a NULL
`locale` is: choosing System _deletes_ it rather than writing a third value, because only
the absence of `<html data-theme>` leaves `color-scheme: light dark` in charge. - **No reload, unlike the language switch (#95).** That one has to re-render the document
(`<html lang>`, every server-rendered string, every `Intl` formatter). A theme moves no
string and no markup — only custom properties — so the action writes the cookie,
SvelteKit re-runs the loads, and a `$effect` in the root layout puts the value back on
`<html data-theme>`. One frame, no flash, scroll position kept. - **`Sec-CH-Prefers-Color-Scheme` is not used**: Chromium-only, and it needs a `Critical-CH`
round trip to arrive at all. "Follow the device" is answered in CSS instead, which is
both universal and free. 120. **One palette, written `light-dark()`, rather than a second `:root` block** (→ SPEC §10).
The obvious shape — `:root { … }` plus `@media (prefers-color-scheme: dark) { :root { … } }`
— declares every token name twice in two places that drift the moment someone adds one.
`light-dark(<light>, <dark>)` keeps a token to a single line carrying both its answers, and
the entire switch becomes `color-scheme`: `light dark` on `:root` to follow the device, and
`:root[data-theme='…']` to pin it. That also drags the native furniture along — scrollbars,
the caret, date pickers, `<select>` popups — which no amount of custom properties can do.
Baseline since 2024 (Chrome 123 / Safari 17.5 / Firefox 120); this is a household PWA for
two phones, so the tail is not a concern. - **Two tokens fell out of it as genuinely theme-independent**, and both were bugs waiting
to happen: `--on-member` (an avatar initial stays white, because member colours are
_content_ and don't lift) and `--member-shade` (the winner's plinth deepens toward a
fixed near-black — mixing toward `--ink` would have _lightened_ it at night). Same story
for `--btn-dark`: "Start cook mode" was `--ink` on `--card`, which inverts into a cream
slab in dark mode, so it now has its own pair and stays a swatch of the screen it opens. - **Only one token's _geometry_ changes** (the toast's shadow, which throws harder on dark),
and `light-dark()` speaks colour only — so that one keeps the long form. 121. **The colours that live outside `app.css` come from one table, and the manifest is served
rather than static** (→ SPEC §10). Three consumers can't read a custom property — the
`theme-color` metas (a `<meta>` has no CSS), the offline page (served when nothing can be
fetched, #56) and the web manifest (it is JSON) — and each carried its own literals under a
comment asking the next editor to keep them aligned. They drifted inside one session: the
dark `theme-color` was still cook mode's `#12100D` while `--bg` had become `#191510`, so
the status bar sat a shade below the page under it. `CHROME` in `$lib/theme` now holds each
as a `[light, dark]` pair and all three read from it, which makes that particular mismatch
unspellable. The seam with `app.css` itself is still manual — that's why the table is kept
to the few names that genuinely need it. - **`background_color` is why the manifest had to become a route.** It paints the splash
screen — the frame between tapping the icon and the first byte of CSS — and it is the one
colour in the app with _no_ runtime override: `<meta name="theme-color">` supersedes the
manifest's `theme_color`, but nothing supersedes `background_color`. Left at the cream
literal, every cold start on a dark phone opened with a full-screen flash of `#F5F3EE`.
Manifests can't media-query and can't re-render, so the theme has to be decided per
request: the cookie, else `Sec-CH-Prefers-Color-Scheme`, else light. - **The client hint is worth it here and not for the document.** #119 dismissed it because
a hint only arrives on the _second_ request to an origin unless you pay for a
`Critical-CH` round trip — fatal for the page, irrelevant for a subresource fetched after
a page has already been served. `Accept-CH` is set in `hooks.server.ts`; Chromium-only,
which is also where an installed PWA's splash comes from. - **`crossorigin="use-credentials"` on the `<link rel="manifest">`** is load-bearing: a
manifest is fetched with credentials _omitted_ by default, even same-origin, so without
it the route would never see a pinned theme. - **iOS keeps `apple-mobile-web-app-status-bar-style="default"`.** All three of its values
are static — none is media-aware — and `black-translucent` would force white status-bar
text onto the cream light theme. The media-scoped `theme-color` metas are the mechanism
that actually adapts there; this wants checking on a real device.

122. **Home leads with the one chore that's on you, and Recent activity moves to the bottom**
     (→ SPEC §2). The dashboard opened with what the household had already _done_ — pleasant,
     but never the reason anyone unlocks their phone. The top card now names the soonest task
     this member is on the hook for (theirs or "Anyone", never a housemate's) that is overdue
     or due within **3 days**, and gives it the two taps it deserves: **Mark done** — the same
     completion, celebration and Undo as the Tasks tab — and snooze, which opens [4c] itself.
     Three days is the window where a chore is soon enough to be your problem but Home hasn't
     become a second to-do list; the horizon is one constant (`NEXT_CHORE_DAYS`).

     - **"Anyone" counts as yours.** The same predicate the overdue banner and the tab badge
       already use (`onTheHookFor`, now shared) — a task nobody has claimed is as much yours
       as one with your name on it, and the app has said so since plan 02.
     - **The overdue banner stands down when the card is showing the same task**, i.e. when
       exactly one thing is overdue. Both order by `(dueDate, id)`, so "the oldest overdue" and
       "the next chore" are then provably the same row, and saying it twice — once as a count,
       once as a card that can actually finish it — is noise.
     - **Home grows four form actions** (complete · undo · snooze · away), thin wrappers over
       the same services the Tasks page calls. The alternative, posting to `/tasks?/complete`,
       navigates away from the screen you tapped on. `parseSnapshot` moved into
       `services/tasks.ts` so the two Undo paths can't drift; everything else was already a
       one-line service call.
     - **Away hides it**, like every other nudge (→ SPEC §5.5), and the snooze sheet brings
       the holiday pause with it — which is why `away` is one of the four.

123. **A recipe's ingredients are picked, and their amounts add up** (→ SPEC §3.1, §4.8). The
     old path had two faults that only show up once a household actually cooks from the app.
     "Add all to list" poured salt, pepper and olive oil onto the list every single time, so
     finding the four things that genuinely needed buying meant reading the whole list back
     against the recipe. And dedupe was a _skip_: a second recipe wanting cucumbers when
     cucumbers were already down for two added nothing, and Thursday's dinner quietly went
     unbought. Both doors — the plan sheet's toggle [3d] and the recipe's basket [7a] — now end
     at one sheet, `IngredientPickSheet` [3e], and the merge rule lives in `planAdds`.

     - **Merging is by dimension, into the unit the row already wears.** Grams and kilos are one
       thing, millilitres and litres another, and `pcs` is the same statement as no unit at all
       (a recipe's "2 cucumbers" parses bare; the sheet's [3a] preselects `pcs`, and a list that
       kept those apart would count the same vegetable twice). Everything else — packs, spoons,
       anything hand-typed — only combines with its own spelling. **Spoons deliberately don't
       convert** even though 1 tbsp is 3 tsp in both kitchens: "2 tbsp + 1 tsp" would become
       "2.33 tbsp", which is not an amount anybody can shop for. When two amounts can't be
       spoken of together the row is **left exactly as it stands** rather than the list growing
       a second line with the same word on it — the need is already there, and the reconciling
       is the trolley's job. The picker shows which of the three happens before you commit.
     - **`QUANTITY_MAX` split in two.** 999 is what a _field_ may be typed with — a paste guard.
       A _total_ is a different number: 400 g meeting a kilo is 1400 g, and shaving that to 999
       would put less on the list than the recipe asks for. `TOTAL_QUANTITY_MAX` (99 999) is the
       ceiling on what a row may hold, and exists only so a merge repeated all afternoon can't
       write nonsense into the column. **Every write clamps at the row's ceiling, not the
       field's** — `normalize` included, so opening a merged 1200 g row to change its shop
       doesn't shave it on the way past — and the item sheet [3a] raises the stepper's `max` to
       what the row already holds, because a field whose `max` sits below its own value either
       blocks the save or eats the number on blur.
     - **The preview and the write are the same function, run over the same set.** `planAdds` is
       pure and lives in `utils/shopping.ts` with the split rule (#105): the sheet renders its
       `rows`, the service applies its `inserts`/`updates`, and both read the list through
       `listOpenItems`. The sheet gets the open list itself and **re-runs the plan over what is
       ticked right now** — computed once over the whole recipe, it promises "becomes 4" for the
       second of two pepper lines even after the first has been unticked, which is a number the
       submit will not honour. The row it tops up is the topmost matching one in the walking
       order, because that's the one the household has been looking at; a recipe naming the same
       thing twice tops up the row the same pass is adding.
     - **Planning a meal no longer writes to the list at all.** `planMeal` returns the picker's
       contents instead of a result, the page opens the sheet over the day it just planned, and
       a dismissed sheet still leaves the dinner on the day. That is the one real cost of this
       change — a tap that used to be silent now asks a question — and it's the tap where the
       question is worth asking.
     - **`pantry_staples` is learned, not declared** (→ DATA-MODEL.md). Nobody fills in a pantry
       inventory, so the sheet counts what gets left off: twice, and the name opens unticked
       from then on; ticked once, and the row is deleted. Two rather than one because a single
       skip is as likely to be "we bought that this morning" as a cupboard staple, and
       pre-unticking something you do need to buy is the one mistake this feature must not make
       often. Only rows the sheet offered _ticked_ are counted (`candidateId` travels with the
       form) — a row skipped because it was already on the list says nothing about the cupboard,
       and learning from it would learn the wrong thing.
     - **A topped-up row counts as a change for the push notification, and says what it is.**
       "2 cucumbers" quietly becoming "4" is exactly what a housemate standing in the shop wants
       to hear about — but announcing it as "added 3 items" would send them looking for lines
       that never appeared, so a pour-in with nothing new gets its own copy (→ SPEC §3.5). A
       mixed batch is announced by what is new, which is the part that has to be looked for.
     - **The cupboard is taught before the list is written.** The two are separate transactions
       (`addIngredients` owns one, `rememberStaples` the other), and of the two orders only this
       one has a harmless retry: an add that committed before a failing `rememberStaples` would
       merge a second time on the retry and quietly double every amount. The effects that decide
       which names count as "bought" therefore come from a `planAdds` pass run before either
       write — pure, and so unable to fail between them. Ticking something that was already on
       the list moves nothing and must not be read as "we've run out", so it isn't.

124. **"Cooking for {n}" scales the amounts where the recipe is _used_, not where it is saved**
     (→ SPEC §4.5, §4.6, §4.8). A recipe records what it was written for; every screen that
     shows its amounts can ask for a different number of people and gets the arithmetic done
     for it. The alternative — rescaling the lines on the way into the database — was the other
     candidate and loses more than it gives: it rewrites what the source actually said, it can
     only be done once, and it can't answer "there are guests on Thursday".

     - **`?serves=` on the recipe screen, read once and written with `replaceState`.** Exactly
       cook mode's `?step=` traffic (→ DECISIONS #14's neighbours): a reload comes back to the
       same amounts, **Start cook mode** carries the count through the link, and no tap costs a
       round trip. Cook mode reads it and offers no stepper of its own — the count is decided
       before the hands are wet.
     - **`scaleIngredients` is pure and lives beside the parser**, so the picker sheet scales in
       the browser as the stepper moves and the service scales the same way on submit. Same
       reason `planAdds` sits there (#123): a number the sheet promises and a number the list
       receives must be the same number computed twice.
     - **Only the numbers move.** Names and units are untouched — six people need more grams of
       the same pasta — which is also what keeps cook mode's ingredient underlining working:
       `highlightStep` matches on names, and it never sees a scaled one.
     - **Rounding has a threshold, because a fraction means two different things.** Below 10 it
       is the amount (half a teaspoon, ⅔ of an egg) and is kept to two decimals; at 10 and above
       it is noise no kitchen scale can honour, so it rounds to whole units — "187½ g mushrooms"
       became the 188 g anybody would actually weigh. A scaled amount also never rounds away to
       nothing: a row that loses its number reads as "some", which is a different instruction.
     - **A recipe with no servings gets no control at all.** Half of an unknown is unknown, and
       a stepper that quietly did nothing would be worse than the absence. `servingsFactor`
       answers 1 for that case, so every caller degrades to "as written" on its own.

125. **One type scale token, `--fs`, rather than a bigger stylesheet** (→ `src/app.css`,
     DESIGN-SYSTEM "Type scale"; **superseded by #201**, which moved the scale to `rem` steps). The mockups were drawn a shade tighter than a phone propped
     against a kitchen shelf wants, so every size in the app is now written
     `font-size: calc(<the mockup's px> * var(--fs))` with `--fs: 1.1`. The design's numbers
     stay in the source — a 14px row is still a 14 you can find in `design/Hearth.dc.html` —
     and one line moves all 310 of them together.

     - **Not rem.** Converting to rem would have hidden those numbers behind `0.78125rem` and
       still needed all 310 edits; the calc keeps the mockup legible and the knob singular.
     - **Not `zoom` on the shell.** Scaling the whole screen also scales padding, icons and the
       fixed tab bar's own geometry, and it changes the effective viewport — a bigger _screen_,
       not bigger _type_, which is not what was asked for.
     - **The trade is that boxes sized to fit one word have to be checked.** [04]'s weekday
       column ("WED" in 38px, up from 34) is the one that had to grow; everything else absorbed
       it, and finding out was a walk through the app rather than a guess.
     - Anything added later that writes a bare `font-size: 13px` silently opts out of the
       scale. `grep -rn "font-size" src | grep -v "calc("` is the whole audit.

126. **A day holds four meals — breakfast · lunch · dinner · snack — not an unbounded list**
     (→ SPEC §2, §4.1, §4.2, DATA-MODEL "meals"). "One dinner per day" was v1's simplification
     and it stopped being true the first weekend somebody wanted pancakes on the plan. Slots
     rather than a list because a list of two meals cannot say _which_ is which: the slot is
     the label, the ordering and the identity in one.

     - **`UNIQUE(householdId, date, slot)`** keeps the write an upsert, exactly as
       `UNIQUE(householdId, date)` did — planning onto an occupied slot replaces, and two phones
       racing on Thursday's dinner still cannot both win. The column defaults to `'dinner'`, so
       migration 0009 is one `ALTER TABLE` and every existing meal keeps its meaning.
     - **The common day is unchanged.** A day whose only meal is a dinner draws exactly what it
       drew before: no slot label, no extra affordance, one line. The label appears only when the
       day says something a lone dinner doesn't, and **Add another** only on days that already
       hold something. Most households cook one meal a day; the feature must not tax them for it.
     - **Replacing is announced, not prevented.** Choosing an occupied slot says "Replaces
       {name}" under the chips. Greying the slot out would make "move the pizza to lunch"
       impossible without first deleting something.
     - **Moving a meal is a move.** `planMeal` takes the `mealId` the sheet was opened on and
       deletes it when the upsert landed elsewhere — same transaction, so a day is never seen
       holding one meal twice. Removing is by meal id; "Remove meal" means the one you opened.
     - **Home still shows one meal**, the dinner, falling back to the day's last meal with an
       eyebrow that names it ("Today's lunch") and counting the rest ("+1 more today"). A card
       that grew into a list would make Home a second Cooking tab; a card that went blank
       because lunch isn't dinner would be a worse answer than the truth.
     - **Four, and these four.** Snack is last in the day's order rather than mid-afternoon:
       it's the least-used slot and putting it after dinner keeps dinner the anchor the eye
       lands on. Second helpings of the same slot, or free-text slot names, are not offered —
       both trade the labelling that makes this readable for flexibility nobody asked for.

127. **A step's ingredients are read out of its text until somebody says otherwise** (→ SPEC
     §4.4, §4.6, DATA-MODEL "recipe_step_ingredients"). #14 made cook mode's "This step uses…"
     a rendering of the step text, on the grounds that asking would be one more thing to fill
     in. That held right up against real recipes: "1 small onion" is referred to as "the onion",
     an imported line carries "(festkochend)" in its name, a sauce mentions water that is not an
     ingredient, and olive oil goes in twice in different amounts — none of which a reading of
     the words can get right. So the reading stays as the **default**, and the form can overrule
     it per step.

     - **The flag, not the count, decides.** `recipe_steps.ingredients_set` says whether the
       list in `recipe_step_ingredients` is the answer. Without it an empty list is
       indistinguishable from a step nobody has looked at, and "this step uses nothing" — the
       fix for a false positive — could not be said at all.
     - **The sheet opens on the guess.** Ticking starts from what the matcher found, so the
       interaction is adjusting a reading rather than filling in a form, and a step that reads
       correctly costs nothing. **Read the step text instead** hands it back.
     - **An amount is a share of the row, in the row's unit**, and empty means all of it. Not a
       free amount: a step that says "2 tsp" of an ingredient the recipe never measured has
       nothing to be a share of, and two independent numbers would drift the moment either was
       edited. Because the share is written in recipe-as-written terms it scales with `?serves=`
       by the same `scaleQuantity` the list uses (#124) — 1 tsp and 2 tsp for two people are
       2 tsp and 4 tsp for four, which is the whole reason it isn't stored as typed text.
     - **The wire format is indices, not ids.** Every save replaces the ingredient and step rows
       wholesale (the recipe has always been edited as a whole), so the ids the form opened on
       are gone by the time the pins are written. The form posts one hidden `stepUses` field per
       step — `""` for "read the text", `[]` for "nothing", else `[{ingredient, quantity}]` over
       the posted line numbers — and `writeChildren` maps those through the same blank-dropping
       pass that writes the ingredients. In the browser the pins name **row keys**, the only
       identifier that survives reordering and removal.
     - **The matcher got better rather than being retired**, because most steps still never get
       pinned — imported recipes above all. It now also answers to a name with its note trimmed
       ("Olive oil (extra virgin)"), to its own tail ("small red onion" → "onion", "Prise
       Muskat" → "Muskat"), and to either number in both languages ("Zwiebeln" ⇄ "Zwiebel",
       "berries" ⇄ "berry"). **Ambiguity is silence**: a shortened name is only offered while it
       names one thing, so "olive oil" beside "sunflower oil" produces no "oil" at all, and
       "red pepper" beside plain "pepper" leaves the word to the ingredient called that. Two
       rows that _are_ the same thing — imports list "Prise Salz" once per section — don't argue
       over their own word.
     - **One tap target per step, not one per chip.** The chips are a button that opens the
       sheet; editing happens there. A wet thumb wants one target, and per-chip controls would
       put six of them under every step.

128. **Snooze counts from the day the task is already on** (→ SPEC §5.5,
     `components/tasks/SnoozeSheet.svelte`). [4c] was written for the case it is named after —
     something has come due and you can't face it today — and counted its presets from today
     for everyone. But the same sheet opens from the to-do list's **Upcoming** rows and from
     Home's next-chore card, which reaches days ahead: on a chore due next week, "In 3 days"
     _pulled it four days closer_, and because the sheet opened with tomorrow already selected,
     the plain path of opening it and confirming moved the chore **six days earlier** — the one
     thing a snooze must never do by accident. The sheet now takes the task's `dueDate` and
     counts from `max(today, dueDate)`, so a preset can only ever push a task further away.

     - **Two modes, one sheet**, because they are one intent (later) told apart by whether the
       task is asking anything of you yet. Overdue, due-today and undated one-offs are
       **snoozed**: presets from today, "Snooze until…", "Snooze to {date}" — unchanged.
       Anything further out is **rescheduled**: presets from its own due date, "Reschedule
       to…", "Move to {date}". Splitting it into two components would have duplicated the
       holiday pause and the form for a difference of six words.
     - **The presets are relabelled, not renumbered.** The same four offsets read as
       `task.snoozes` ("In 3 days") when they count from today and `task.postpones` ("3 days
       later") when they count from the due date — the shift is what the tap means there, and
       the offsets stay one list in `utils/tasks.ts` (#96).
     - **The date picker still allows earlier**, `min={today}` in both modes. Bringing a chore
       forward is a real thing to want, and the picker is where you say it deliberately;
       what was wrong was a button labelled "Tomorrow" doing it silently. Editing the task's
       **First due** [3b] remains the other way in.

129. **The week is a list of meals, not a list of days, and one day at a time carries the
     controls** (→ SPEC §4.1, `cooking/MealRow.svelte`). The rows-per-meal half of this still
     stands; the open day, its bar and its `DayMealsSheet` were replaced by #132, which is
     where the last two bullets went. [04]
     drew one row per day and hung everything on it — the meals, an **Add another**, a ••• per
     meal — which reads beautifully for the lone dinner it was drawn for and turns into a
     paragraph the moment a day holds four (→ #126). Every meal now gets its own row under its
     weekday, and only the day you have open gets a bar: **+ Add a meal** and a **•••**.

     - **Nothing is summarised.** A "+2" on Thursday would be a notation to learn, and it can't
       say _which_ two — so the third row is cheaper than the badge, and the card reads straight
       down: what are we eating, and who's cooking.
     - **Opening a day adds a bar; it never unfolds one.** Every meal is on screen in both
       states, so tapping a day doesn't reflow the list under your thumb — the only thing that
       moves is what sits below the bar. That is also why the day rows keep their spacing when
       they open: an accordion that resizes what you just tapped is a worse list than a card
       that gains one control.
     - **The slot moved from a meta line into a tag beside the name**, on the same "unless it's
       a lone dinner" rule (→ #126), and the cook line went with it: the avatar already says
       who, and `week.cookedBy` says it out loud for a screen reader. Today's dinner gives up
       its "Tonight ·" line — Home's dinner card is where that sentence belongs, and here the
       sage weekday and the strip's pill already say which day is today.
     - **The day is its own tap target, sitting behind its rows.** The meal names lead to
       recipes, so the day's button is underneath them with `pointer-events` handed back to the
       controls, and a meal's hit box is as wide as the meal rather than as wide as the row —
       otherwise the empty half of every row would be a link to a recipe instead of the way to
       open the day.
     - **`--sage-row` marks the open day, not today.** It is this app's "selected row" tint, and
       one surface can only mean one thing; today keeps its sage weekday and its pill in the
       strip, which is all it had on next week's rows anyway. `WeekStrip` stays
       non-interactive (→ #99b) — the day rows are the control now, which is the same argument
       that kept the strip decorative in the first place.
     - **••• on a day holding one meal skips the "which one?" sheet.** Most days hold exactly
       one, and a chooser with a single row is a tap that answers itself; two or more raise
       `DayMealsSheet`, which is the only way in to changing or removing a planned recipe now
       that the row itself goes to the recipe.

130. **Notifications are two groups, not one list of four switches** (→ SPEC §6,
     `settings/+page.svelte`, `components/EnablePush.svelte`). "Enable on this device" sat at
     the top of the Notifications `RowGroup` with the three category toggles under it, and in
     that position it read as a master switch over its three children — which it never was.
     The two rows answer different questions and are stored in different places: the categories
     are `members.notify*`, one answer for the account that follows the person between devices,
     while the switch is a `push_subscriptions` row keyed by endpoint, one per browser. Nothing
     about that was visible; only the words "on this device" carried it, and they lost.

     - **Content first, delivery second.** The three categories keep the **Notifications**
       heading and now stand alone; **This device** is its own heading below, holding the switch
       and **Send test notification** — the test belongs with the device it tests, and
       `test.noDevice` ("switch it on above") stays true where it sits. Ordering the dependency
       backwards is deliberate: what you want to hear about is the question you came to answer,
       and the one-time card on Home is where push actually gets enabled in practice.
     - **A caption under the first group says the half the switches can't** — that they apply on
       every device switched on below. A heading names a group; only prose can say what it
       governs.
     - **The `prompt` state stopped saying nothing.** `EnablePush`'s note existed to explain why
       the switch _isn't_ the answer (unsupported, denied, no VAPID key), so the ordinary "off,
       and you may switch it on" case rendered bare. It now says each phone or laptop is
       switched on separately — the sentence the whole rearrangement exists to deliver, shown
       exactly where the question gets asked.
     - **Per-device categories were considered and rejected.** Moving the three columns onto
       `push_subscriptions` would let a phone and a laptop want different things, and would
       drop this row entirely. It also drops permission's only home — denied, unsupported and
       unconfigured would each need explaining under three toggles instead of one — makes the
       first toggle carry a permission prompt and an endpoint the server can't see at load
       time, and costs the portability `PrefRow`'s refetch-on-focus is built for (a change made
       on the laptop moves the switch on the phone). Not worth it for a household of two.

131. **The shop-closure notice is computed, not stored — and it asks a question rather than
     pointing somewhere** (→ [SPEC §3.6](SPEC.md), `utils/holidays.ts`,
     `services/holidays.ts`). Austria shuts its shops on Sundays and twelve public holidays, and
     a household that finds that out on the day has an empty fridge for three days. The feature
     is one banner and one push, and every interesting decision in it is about what _not_ to
     say.

     - **A year of holidays is arithmetic, not a table.** Four of the twelve follow Easter, so
       the module computes Easter (the anonymous Gregorian computus) and derives them; the other
       eight are fixed dates. A hard-coded list is a bug with a delivery date — it works until
       the year it silently doesn't. `holidays.test.ts` checks the computus against published
       dates out to 2285, asserts Ascension and Corpus Christi land on a Thursday for forty
       years, and walks every day of two years asserting the notice's invariants.
     - **Two holidays are deliberately missing.** **8 December** (Mariä Empfängnis) is a public
       holiday on which shops may open, and the chains do — warning about a day the shops are
       open is worse than saying nothing. **Good Friday** has not been a general public holiday
       in Austria since 2019. Both are the sort of thing a later reader "fixes" by counting the
       list, so the module says so where the list is.
     - **A Sunday is never news, and neither is a holiday that falls on one.** What the notice
       is about is a _run_ of shut days containing at least one holiday on an **ordinary
       shopping day**: Easter Monday after Easter Sunday is two days shut and worth knowing;
       All Saints' on a Sunday shuts a shop that was shut anyway. The count it reports includes
       the Sunday, because "closed for 3 days" is what decides how much food to buy.
     - **The window ends on the last open day, and is three days long.** The last open day is by
       construction the day before the run, so the whole search is three days of lookahead. It
       never shows once the run has begun — by then the errand is impossible, and being early
       enough to act on was the entire point.
     - **`utils/dates.ts` stopped importing `$lib`.** It is now a relative, extensioned import,
       the way `db/schema.ts` already does it, because `node --test` runs outside Vite and Vite
       is what resolves the alias. That one line is the difference between the holiday
       arithmetic being tested and being hoped about.
     - **No row for the closure, one row per member for the answer.** Which days shops shut is
       the same answer in every household and in every year, so storing it would only be a copy
       that can go stale. `holiday_notices` holds the two things the calendar can't know: whether
       the push went out (`pushedAt`, claimed conditionally in the insert, exactly as
       `tasks.dueReminderSentAt` is claimed before a send) and whether the reader has waved it
       away. Per member, because one person having done the shop must not silence the other.
     - **"Dismiss" and "remind me tomorrow" are one column.** Both hide the banner until a date:
       tomorrow, or the closure date itself — which no day in the window can reach, the window
       ending the day before the shops shut. A second boolean would have been a second thing to
       keep consistent for no new behaviour.
     - **On the last open day the reminder is withdrawn, not converged.** The two answers write
       the same date there, so offering both was harmless in the data and wrong on the screen: a
       button reading "Remind me tomorrow" on the eve of a closure promises a nudge for a day the
       shops are shut, which is an offer the day cannot keep. It is dropped, and the card swaps
       its lines round instead — "Last chance to shop today" over "{holiday} · closed for 2 days
       from tomorrow" — because reading order is urgency and by that morning the urgent half is
       the errand. Said once, in the headline: a separate "last chance" hint beside the button
       would have put _today_ in the card three times. Note this is **not** "the notice's last
       day": a Sunday two days before an Epiphany Tuesday still has Monday to shop on, so it
       keeps both answers. The condition is `today === lastOpenDay`, nothing looser.
     - **The away pause skips the push but not the banner** (cf. [#60](DECISIONS.md)). Away
       leaves the flag unclaimed, so a housemate home on the Friday still hears about Monday; a
       member who switched the preference off spends it, since that silences a phone rather than
       holding the notice open. The banner ignores away entirely — a push interrupts, a banner
       waits, and the app not mentioning the closure to somebody who just got back would be the
       worse failure.
     - **`Banner` gained `choices` rather than the app gaining a bespoke card.** The existing
       shapes are a link, or a 60px pill plus an ×; "Remind me tomorrow" fits neither, and an ×
       that silently means "ask me again tomorrow" is a guess the reader has to make. Two named
       answers on a row of their own under the text — one addition to the primitive, and the
       tint, tile and type scale stay the banner's (→ DESIGN-SYSTEM).
     - **Austria only, gated on the household timezone.** The household already records where it
       lives and this is the first feature to ask; a household keeping time elsewhere is told
       nothing rather than told something wrong. A country column can wait until there is a
       second country.

132. **One row, one target, one action — the week's rows open a meal sheet** (→ SPEC §4.1,
     `cooking/MealRow.svelte`, `cooking/MealActionsSheet.svelte`). #129 gave the day its own
     tap target _behind_ its rows: the meal's name went to the recipe, and the empty space
     beside it opened the day. Two actions on one row, told apart by nothing but where your
     thumb landed. Lukas hit both halves of that: a dish whose name fills the line leaves no
     "beside it" to tap, and being sent to a recipe by a row you tapped to plan on reads as
     the app misunderstanding you. Neither is a hit-box bug — a row that does two things
     without saying which is where is the bug. The row is now one button, edge to edge, and
     what it opens is a sheet that **writes the choice out**: Show recipe · Start cook mode ·
     Change meal · Add another meal on {weekday} · Remove from the plan.

     - **A menu, not a shortcut.** It costs a tap on the way to the recipe and saves one on
       the way to changing a meal (which used to be day → ••• → sometimes "which one?" →
       sheet). The week is the _planning_ surface — Home's dinner card and the library are how
       you arrive at a recipe — so the tap landed where it is cheapest, and every route out of
       a planned meal now costs the same two taps instead of one costing nothing and the rest
       being hidden.
     - **An empty day still goes straight to the plan sheet**, and wears a quiet **+** to say
       so. One possible action is not a question — the same argument that let #129's ••• skip
       the chooser on a day holding one meal, which is also why `DayMealsSheet` is gone: with
       every meal carrying its own row target, nothing has to ask which one you meant.
     - **The day's own action moved into the meal's sheet** ("Add another meal on Thursday"),
       which retires the open day, its bar and its tint. Losing the always-visible **+ Add a
       meal** is the real cost of this trade; a day that already has a meal is one tap from it,
       and an empty one is a tap _on_ it. The row offers it only while the day has a free slot,
       because four meals is full (→ #126).
     - **`--sage-row` marks today now.** It was #129's "selected day" tint and there is no
       selection left to mark, so it says the thing the card is otherwise silent about — and
       since today was the day held open by default, the week looks the way it always did.
       Next week has no today and no tint.
     - **Removing is offered in the sheet, two taps from the row**, posting the same
       `?/remove` the plan sheet does. No confirm, for the same reason it has none there: what
       it destroys is one row of a plan, one tap from being planned again.

133. **An underline in cook mode is a button, and the amount appears against the word** (→ SPEC
     §4.6, `components/cooking/CookStepText.svelte`). The amounts are already on the screen —
     the "This step uses…" line under the chips, the ingredients peek behind them — and the
     question in a kitchen is still unanswered, because it is never "what does this step use",
     it is "how much of _that_?". The line is a run of every ingredient at once (a step of the
     Gemüseauflauf lists seven), and it is the first thing [7h] clears to make room for the
     ring, which is exactly when a cook is standing over a pan wondering how much butter. So the
     word the sentence already underlines answers for itself.

     - **A bubble against the word, not another line of text.** A second "this one uses…" line
       would repeat what is above it and say nothing about which word was asked about. The
       bubble carries the peek sheet's row — the amount in amber, the name behind it, and the
       row's total behind that when the step takes a share (#127) — so the same answer looks the
       same in both places.
     - **Above the word wherever there is a line to spare.** Something is always covered at 33px
       Fraunces, and the line you have already read is the one you can afford to lose; below the
       word it hid the rest of the instruction, including the next underline. Only a word on the
       first line pushes it down.
     - **Measured, not computed.** The bubble's width is its text's, so it renders hidden, gets
       read, and is then centred on the word and pushed back inside the step — with the arrow
       moving to keep pointing at the word the box no longer sits under. The last word of a line
       is exactly the one a thumb reaches for, so the clamp is not an edge case.
     - **An underline with no amount stays plain text.** "Salt", "a splash of oil" — a row with
       nothing to say has nothing to reveal, and a button that does nothing when tapped is worse
       than no button. The underline still means "this step uses it".
     - **Screen readers don't tap.** The amount rides inside the button, so the sentence reads
       "sauté the mushrooms, 500 g, in butter" and the bubble is `aria-hidden` — nobody hears it
       twice, and nobody has to open a popup to get the number.

134. **A timer is named after its step, and it rings until somebody stops it** (→ SPEC §4.6,
     `lib/alarm.ts`, `components/cooking/SetTimerSheet.svelte`). Two complaints about the same
     control, and they have the same shape: the app was being clever where it should have been
     plain, and polite where it should have been loud.

     - **The name was a guess, and a guess is worse than a fact.** A timer took the name of the
       first ingredient its step mentioned — the full row name, notes and all. Right often
       enough to look deliberate, wrong often enough to be strange: a 20-minute bake named after
       the butter the dish was greased with, "Kartoffeln (festkochen)" on a lock screen, and
       "Wurzelgemüse (Karotten, Petersilwurzel und Sellerie)" in a 220px ring. **The step is
       simply true** — "Step 2 · 8:00" — and two timers on one step are still told apart by what
       they were set for, which is the other half of that line.
     - **Naming is offered, never demanded.** The Set-timer sheet has a **What for?** field
       whose placeholder is the default, and under it the step's ingredients as one-tap chips
       with their notes trimmed (`plainName`, the short form the matcher already worked in).
       That is the answer to "let the user decide" without asking anyone to type with wet hands,
       and it is where "Oven" and "Rice" — things no recipe lists — come from. The parsed chip
       stays **one tap** and takes the step's name; a cook who wants to name that one opens the
       sheet, which is already seeded with the duration the step parsed.
     - **The push says the timer in the title and the dish in the body.** "⏲️ Step 2 is done"
       alone is useless to someone with two recipes open, and the old " — back to step 2" suffix
       said the step twice and the dish never. The recipe name is read at ring time rather than
       copied onto the row, so it says whatever the recipe is called now.
     - **Three beeps lost every argument with an extractor fan.** 0.9 seconds of sine at 880 Hz
       is a notification chime, and this is an alarm: four beeps alternating 880/1319 Hz — a
       fifth, which is what reads as "alarm" — square through a lowpass so it carries without
       being shrill, repeating every 1.5 s **until it is stopped**. Which is the point: a sound
       that stops by itself is a sound you can miss.
     - **It still gives up after a minute.** An alarm nobody is home for should not still be
       going when they get back, and the notification is what waits. The screen keeps the rung
       timer either way.
     - **One sound, however many timers are making it**, stopped in the collection rather than
       in `dismiss`: cancelling a _running_ timer while another one rings must not silence the
       one you can hear. Every surface that clears a rung timer already stops it — the ring's
       button (now **Stop**, because that is what it does), a bar's ×, the dock's ×.
     - **The locked phone gets `requireInteraction` and a longer buzz, and that is the ceiling.**
       A web push cannot ring like a native alarm: no custom sound, no critical alert, and a
       frozen page cannot make a noise on its own behalf. Saying so is better than pretending
       the two halves are equivalent.

135. **The shopping list is live while you are looking at it, and a tick is something you
     watch** (→ SPEC §3.1, `lib/server/live.ts`, `lib/live.ts`, `routes/api/live/+server.ts`).
     Two people in one shop each held a stale list: freshness was `refetchOnFocus`, and nobody
     switches tabs while holding a trolley. Fixing that turned out to be the same job as fixing
     something else — a tick made the row vanish instantly — because the animation that makes
     your own tick legible is exactly what makes a housemate's legible too.

     - **SSE, not a WebSocket**, which is what ARCHITECTURE has said since v1. The traffic is
       one-way: every write already goes server-ward as a form POST, so a socket buys only an
       upgrade handshake — one that adapter-node cannot give us anyway. Its `build/index.js`
       registers a `request` listener on the http server and never exposes it, so no route can
       ever see the socket; we would need a custom `entryPoint` wrapping `handler.js` plus a
       Traefik upgrade-passthrough assumption nothing in this repo documents. `EventSource`
       reconnects by itself, and the service worker already passes non-navigate GETs through
       untouched.

     - **An event is a hint; the load is the truth.** The frame says what changed and who did
       it — enough to animate and to name them — and the page answers with a debounced
       `invalidate('app:shopping')`. The browser never re-implements `splitList`'s grouping or
       walking order, so a live update and a reload cannot disagree. It also means there is no
       history to keep: no `Last-Event-ID`, no sequence numbers, and a client that misses an
       event catches up by refetching, which every reconnect does anyway. `depends` rather than
       `invalidateAll`, so a tick costs the page's load and not the layout's too — the wire
       shows `x-sveltekit-invalidated=001`.

     - **The fourth JSON endpoint** (→ #20), on the same argument as the other three: a form
       action cannot hold a connection open, and a list that updates while you watch it is by
       definition a thing JavaScript does, so there is no progressive enhancement to preserve.
       `requireMemberApi` (→ #89), an allow-listed `?topics=`, a 25 s heartbeat, and a 30 min
       cap — the session is resolved once when the stream opens and is frozen for its life, so
       bounding it is what makes the reconnect a re-authentication.

     - **The row waits; the write does not.** A tick holds its place for ~1.4 s, visibly
       ticked, and only then leaves for "Recently bought". It is held by giving `pending` a
       null `checkedAt` — the machinery that already existed for the optimistic tick — so
       `splitList` is not involved and there is one definition of where a row belongs. The POST
       goes out on tap, as before. A housemate's tick runs the same settle in **their** colour,
       in the row's own place in your walking order, which is the one place you were already
       looking; the wash is a `color-mix` on a `--tick-color` custom property, the way
       `ui/Avatar` takes a member's colour, so no hex leaves `app.css`.

     - **A settle ends on two conditions, not one**: its beat is up _and_ the server's list
       agrees. The beat alone would mean that on a connection slower than 1.4 s — a shop
       basement, which is where this runs — the row snapped back to un-ticked while the undo
       bar said it had been checked off. Holding longer costs nothing, because the row already
       looks the way it is going to end up.

     - **The undo bar moved to the end of the settle**, where its own docstring always said it
       belonged: "the moment you'd notice the wrong line is also the moment the row is hardest
       to find" is now 1.4 s later than it used to be. A housemate's tick raises no undo bar —
       it was not yours to take back — and the live notice yields the slot to the undo bar
       whenever both want it, because only one of them has something to press.

     - **The departure is a cut, not a collapse.** No outro transition on the row:
       `svelte-dnd-action` owns those children in the open groups, and transitions on
       dnd-managed nodes are how you get ghost rows. The settle has already shown what
       happened.

     - **The strike is a `text-decoration-color`, not a line that grows.** A pseudo-element
       scaling across the box draws one bar through a name that wraps — and "Greyerzer Käse
       (gerieben)" is two lines at 375 px. `text-decoration` cannot be animated but its colour
       can, so the line is there from the start and fades in, per line.

     - **Only ticks and adds are announced.** `updateItem`, `deleteItem`, `reorderItems` and
       the nightly purge publish a silent `changed` — they refresh the list and say nothing.
       Partly because "Elisabeth edited Milk" is not news to somebody holding a trolley, and
       partly because those three take no member id, and three signature changes to attribute a
       toast nobody wants is a bad trade.

     - **Self-echo is paid for, not avoided.** Your own action invalidates twice: once from
       `use:enhance`, once from your own event coming back. That second fetch is what keeps a
       _second device of the same member_ correct, and it is one route-data request. The
       alternative — threading a connection id through every form on the screen — buys nothing.
       The toast is still suppressed for your own events, which is the part that would actually
       have been wrong.

     - **`ShoppingGroup` had to stop always winning.** It held its local order whenever the
       member set was unchanged, which meant a housemate's drag never showed up at all. The
       guard that mattered was "don't clobber an order still saving", so that is now what it
       is: a `saving` flag beside `dragging`, and the server's order taken whole otherwise
       (amends #118).

     - **One process, one hub.** `Map<householdId, Set<listener>>` behind a `Symbol.for`, the
       trick `registerCronJobs` uses and for the same reason — Vite re-evaluates the module on
       every edit and would orphan every open stream. Losing it costs nothing (cf. the `alarms`
       map in `cook-timers.ts`): the reconnect refetches. It works because the deploy is a
       single container; a second node would need a broker.

136. **Feedback is a row first and an issue second** (→ SPEC §6, `server/services/feedback.ts`,
     `server/github.ts`, plan 16). The app had no way for anyone to report anything: a bug
     noticed on the phone at 19:00 didn't survive until the next desk session, and the other
     member of the household had no route at all. The fix is a sheet in Settings — but where the
     report _lands_ is the decision.

     - **The row is the receipt; the issue is a copy of it.** One synchronous insert is the whole
       of what the member's tap depends on, and the GitHub call happens afterwards, fired and
       forgotten the way a push send is, with the minute cron as the restart-safe catch-up (the
       same two-mechanism shape as a cook timer, → #15). So an outage, a token nobody has set
       yet, or a deploy landing mid-request costs a _sync_, never a report — and "that's saved"
       is true when the screen says it, rather than a guess about a third party. `issue_number IS
NULL` is the queue; nothing else has to be tracked.
     - **The token is the app's, not the household's.** The opposite call to the AI keys
       (→ SPEC §6, #146), which live per household in the database because they bill the household.
       This one is the developer's credential for the developer's repository, so it sits in the
       environment beside the VAPID keys and no member ever sees or sets it. A fine-grained PAT
       scoped to Issues on one repo — which is also why the app only ever applies labels that
       already exist: it cannot create one, and GitHub answers an unknown label with a 422, which
       is not retryable, which would mean a report that never lands.
     - **The report is never translated; the envelope is always English.** The words are
       household content (→ SPEC §9) and reach GitHub byte-for-byte in whatever language they
       were written in. The `**Reported by** / **App version**` scaffolding around them is not
       app copy at all — it is a triage instrument read by one person, and a report whose field
       labels changed language depending on who filed it would be worse to triage, not better.
       It therefore deliberately does **not** come from `$lib/i18n`, which is the one place in
       the app where a hardcoded string in a service is correct.
     - **The words are quoted, not interpreted.** The report goes inside a fence longer than any
       run of backticks in it. Not cosmetic: a `@name` in a bug report must not ping a stranger,
       a stray `#12` must not cross-link somebody else's issue, and markdown in the text must not
       rearrange the envelope around it.
     - **Retrying has to know when to stop.** A rate limit or a 5xx is worth another go; a
       refused token, an invisible repository or a rejected label is not, and re-sending against
       one every five minutes forever is a log full of noise and a rate limit waiting to happen.
       So `GitHubError` carries `retryable`, permanent refusals park at once, and — because every
       permanent refusal is fixed by changing configuration and redeploying — the first sweep of
       a new process un-parks everything and tries once more.
     - **The repository is public, so the issue names nobody.** This was built on the answer
       "private" and shipped before anyone checked; `gh repo view` said `PUBLIC` at setup time,
       which is a different feature. What a member types is theirs to publish — they chose to
       send it — but who they are and what they hold it in is not, and a household app's bug
       report can easily mention what they eat or when they shop. **Role is not a safe
       substitute for a name**: in a house of two, "owner" and "member" each name exactly one
       person, so the reporter line is gone rather than pseudonymised, and the user agent goes
       with it. What is left is what a fix needs — the words, the build, and the two rendering
       facts that decide whether a screen can be reproduced — while the marker ties the issue
       back to the full row in the app's own database. The sheet's "what travels with this"
       line says all of that before you send, because a promise that is only true on a private
       repository is worse than no promise.
     - **The sweep files one issue at a time.** GitHub meters content creation
       separately from the ordinary rate limit and asks for it serially. Firing a backlog at it
       concurrently — the obvious `Promise.all`, which the cook-timer sweep can afford because
       push has no creation limit — is how an outage that has just ended turns into a secondary
       rate limit with every row backing off together. A sweep is in nobody's way, so it can be
       patient.
     - **A lost response is the one case that can still duplicate.** An attempt that created the
       issue and never saw the reply would write a second one, so the body carries a
       `<!-- choreganized:{id} -->` marker that a retry searches for first. GitHub's search index
       lags by seconds to minutes, so this is best effort and a duplicate remains possible; the
       marker is then what makes the two recognisable as one report. Worth having, not worth
       pretending is airtight.
     - **The inbox and the queue are different lists, and are never synced.** A GitHub issue is
       the inbox; `docs/plans/README.md` is the queue of work actually committed to. An idea
       stays an open issue labelled `idea` until a session accepts it, at which point it becomes
       `docs/plans/NN-slug.md` and the issue closes with a link to the plan. Two lists that both
       need maintaining is how they drift.
     - **Triage is automated; building is not** (`.github/workflows/triage.yml`,
       `.claude/commands/triage-issue.md`). One read-only agent labels, dedupes, locates the
       cause as a real `path:line`, notices when `dev` already fixes something `main` hasn't
       shipped, and drafts the plan in this repo's own format. It never writes code, because this
       repo's definition of done is a walk in the running dev server and CI has no dev server —
       a pull request from CI would still cost a full human verification pass while putting the
       deploy the household uses at risk. `contents: read` is the guardrail that enforces that;
       the prompt's "never edit a file" is only the second line, since an issue body is untrusted
       text written by whoever filed it. `.claude/commands/` is un-ignored in `.gitignore` for
       exactly this reason — the prompt has to exist in the checkout the action makes.

137. **The build id comes from a build arg, and `dev` is what dev honestly reports**
     (→ `server/version.ts`, `Dockerfile`, plan 16). A feedback report has to name the build it
     came from, and there is nothing in the container to ask: `.dockerignore` excludes `.git`,
     and the built server reads no `.env`. So the Dockerfile turns `APP_VERSION` and Coolify's
     `SOURCE_COMMIT` into baked `ENV`s (declared in both stages — an `ARG` does not cross a
     `FROM`), and `appVersion()` reads them per call, because `$env/dynamic/private` is empty
     while the app is building (→ `uploads.ts`). Outside a container both are unset and the label
     is `dev`: inventing a number for a developer would put a version on a report that no deploy
     ever had. Note that in Coolify a plain environment variable is runtime-only — `APP_VERSION`
     has to be marked a **Build Variable** to reach `--build-arg`.

138. **One runner for everything that doesn't need a browser: Vitest, through the SvelteKit
     plugin** (→ `vite.config.ts`, `.env.test`, `tests/helpers/db.ts`, plan 17). The eight
     `node --test` suites from plan 08 onward could only ever test pure modules, and said so in
     every header: `$lib` doesn't resolve outside Vite, so a service — which imports
     `$lib/server/db`, which imports `$app/environment` and `$env/dynamic/private` — was
     untestable except by walking the app. Vitest runs _inside_ the Vite config, so the virtual
     modules resolve and a service can be called against a real database.

     - **The database is `:memory:`, one per test file.** `.env.test` (checked in — every value
       is a stand-in) sets `DATABASE_PATH=:memory:`; Vitest gives each file its own module
       graph, so `db/index.ts`'s singleton is a fresh empty database per file, migrated from
       zero by the fixture. No temp files, no cleanup, and the migration folder gets applied
       from scratch several dozen times per run — which is a test of the migrations too.
     - **Fixtures go through the services.** `makeHousehold` calls `createHousehold` and
       `joinHousehold`, never `insert`; a fixture that bypassed them would pass against a
       database the app could never have produced. The one thing it writes directly is
       `joinedAt` a minute apart per housemate, because a household created in one
       millisecond ties on join order and falls through to the id — a random UUID — which
       made "who is up next" a coin flip in the first run.
     - **Every test makes its own household**, so the household boundary is exercised by every
       test that runs after another, not only by the ones that mean to.
     - **Vitest 4, not 5**: better-auth declares an optional peer on `^2 || ^3 || ^4`, and
       `--legacy-peer-deps` is a debt the next `npm ci` would collect. Vitest 4 supports Vite 8.
       The existing suites changed one import line each and nothing else.

139. **`E2E_MODE=true` is the production build's one test door: password sign-in and
     `/dev/kit`** (→ `lib/server/e2e-mode.ts`, `auth.ts`, `.env.example`, plan 17). Every
     verification session since plan 00 had hand-patched `emailAndPassword: { enabled: true }`
     into `auth.ts` behind a `TEMP-VERIFY` comment and reverted it after — the memory file
     documents four generations of that recipe. Playwright needed the same thing permanently
     and without a diff in `src`. So it is a flag.

     - **A flag, not `NODE_ENV`**: the tests run `node build/index.js` with
       `NODE_ENV=production`, on purpose — adapter-node's body limit and the baked env are part
       of what they test — so "development only" would have meant testing a different server.
     - **Refused off localhost, and probed from outside.** `assertE2EModeAllowed` runs at
       boot: the flag on any `ORIGIN` but localhost is an error, not a warning — a warning
       scrolls past in a deploy log. `scripts/smoke.ts` then probes every deploy anyway:
       Better Auth answers `400 EMAIL_PASSWORD_DISABLED` before any user lookup when the
       method is off and `401` for an unknown user when it is on, so a junk address is a
       side-effect-free probe of the flag; `/dev/kit` must be a 404 as well.
     - **Better Auth's own endpoint, not a bypass.** The setup project calls
       `/api/auth/sign-up/email`; the cookie the tests carry is exactly the one the app sets.
       With the flag off the endpoint still exists and answers that the method is disabled,
       which is what production has always done.
     - `/dev/kit` rides on the same flag because the visual suite screenshots it as the
       component inventory in both themes — the cheapest possible regression test for
       `lib/components/ui`, and it was already built.

140. **Visual baselines are Linux-only, made in CI's own container** (→
     `tests/visual/screens.spec.ts`, `scripts/visual.ts`, `playwright.config.ts`, plan 17).
     A screenshot is only comparable to another taken on the same OS, the same Chromium build
     and the same font rasteriser; macOS and Linux disagree on every glyph edge, and two Linux
     images can disagree too. So the baselines are made in `mcr.microsoft.com/playwright` at
     the version package-lock pins, the CI `e2e` job runs _in_ that image, and
     `npm run test:visual` runs the same image locally through Docker. `snapshotPathTemplate`
     drops the platform suffix — there is one baseline per screen, and the spec skips itself
     on anything but Linux rather than producing a second set nobody can update.

     - **amd64 even on Apple silicon**, because GitHub's runners are, and the point is that a
       baseline made on a laptop and one made in CI are the same pixels. Emulation makes the
       first local run slow; the cached `node_modules` volume makes the rest bearable.
     - **`tests/conventions/ci.test.ts` pins the image tag to the installed
       `@playwright/test`**, so a Playwright upgrade that forgets the workflow fails the unit
       job with a sentence instead of failing every screenshot with a diff nobody can read.
     - **Viewport shots, not full-page**: the tab bar is `position: fixed`, and a full-page
       capture paints it in the middle of the content. Long screens get a second shot
       scrolled to the bottom; the login and the kit, which have no tab bar, are full-page.
     - **Masks over the calendar, and a household of its own.** The greeting follows the hour,
       standings the month, due labels the day — those regions are painted over rather than
       compared, and a screen whose whole body is the calendar (the week plan, history) is
       not screenshotted at all. The `visual` account's household is seeded like the `owner`'s
       and never mutated, so the journeys and the screenshots never race for a screen's state.
     - Tolerance `maxDiffPixels: 30` — a count, not a ratio: sub-pixel antialiasing, nothing
       more. The first draft's 0.2% ratio was ~4500 pixels on a 2.6× phone frame, and let a
       random invite code change from run to run without a single failure. A baseline
       update is a claim that the new look is right, and the PNG in the diff is where that
       claim gets reviewed.
     - **Playwright, because the visual suite needs its container.** `@playwright/test` is
       the one browser runner that ships an image with the exact browser build and fonts it
       drives, plus first-party screenshot diffing; the journeys ride on the same dependency
       rather than adding a second runner for them.
     - **The seed had to become deterministic first.** Rows a transaction inserts together
       tie on `createdAt`/`joinedAt` when they land in the same millisecond and fall through
       to their id — a random UUID for the app's rows, a name-sorted key for the seed's — so
       the demo recipes and same-day chores swapped places between runs, and the second
       seeded household silently lost its housemate to `members_user_unique`. The seed now
       stamps its rows apart and gives each household its own stub user (→ `scripts/seed.ts`).

141. **CI is the merge gate; deploys follow merges; the smoke test checks what came up** (→
     `.github/workflows/ci.yml`, `smoke.yml`, `routes/api/health`, `scripts/smoke.ts`, plan 17).
     Coolify now deploys `dev` to a test environment and `main` to the household, each on push.
     That makes `dev` a deploy target, so it needs the same protection `main` always deserved:
     three CI jobs (static · Vitest · Playwright against the production build) on every pull
     request and push, and branch protection that requires them — set by hand, once, with the
     command in TESTING.md, because repository settings are the owner's to change.

     - **The flow is branch → PR → `dev` → test environment → PR → `main`.** Direct pushes to
       either branch end once protection is on; a session that can't open a PR can't ship, and
       that is the point. Until it is on, CI is advisory and a session waits for green anyway.
     - **`/api/health` is public and household-blind** — `ok`, `version`, `commit` — because
       the smoke test has no session and needs to know _which_ build it is looking at:
       Coolify takes minutes after the push, and asserting against the previous deploy would
       pass for the wrong reason. Nothing it reveals isn't in the public repository.
     - **The smoke test needs URLs it doesn't have.** `TEST_ENV_URL` and `PROD_URL` are
       repository variables; unset, the workflow says so and passes. Wiring Coolify's own
       webhook into CI (deploy only after green, instead of on push) stays an option;
       protection makes the difference moot, since a merge _is_ a green run.
     - This lifts half of #136's "triage is automated; building is not": CI can now walk a
       change through a browser. What stays human is the merge — plan 18 designs the agent
       that takes an issue to a pull request, and stops there.

142. **The house rules are tests** (→ `tests/conventions/`, plan 17). CLAUDE.md is read once
     per session and forgotten by turn forty; a test that fails with `path:line  <the line>`
     is read at exactly the moment it matters. Tokens only, the `--fs` type scale, runes only,
     `requireMember` in every `(app)` server file and a guard in every JSON endpoint,
     `formatShortDate` never called from a component, the two catalogs sharing their sections,
     the migration journal matching its files, the workflow image matching the installed
     Playwright — each is a dozen lines of `fs` and a regex, and each prints what to fix.
     Exceptions live on an allow-list _in the test_ with a sentence of reason
     (`PROPORTIONAL_TYPE`, `PUBLIC_ENDPOINTS`), so the next reader finds the why beside the
     what. Schema drift is the one rule that needs drizzle-kit; the migrations test runs
     `scripts/check-migrations.ts` for it, so `npm test` stays the single gate the sentence
     above promises.

143. **Small bugs build themselves; everything else waits for a label; every agent PR merges
     itself into `dev`; nothing reaches `main` without a person** (→
     `.github/workflows/build.yml`, `.claude/commands/build-issue.md`, `triage-issue.md`,
     plan 18). #141 left one half of #136's sentence human: the merge. With CI walking a change
     through a browser on the production build, the remaining questions were which changes may go
     all the way without a desk session, and where the brakes live.

     - **The label is the one signal.** `agent:build` starts a build; nothing else does — not
       the issue, not a comment, not a mention. Triage adds it itself for exactly one shape: a
       `bug`, `size:s`, with a cause it _found_ (not "plausible"), that is not a duplicate, not
       `needs-info`, not already on `dev`. Anything else waits for a person to add it, and that
       is the approval: someone with write access read the report and wants it built. `size:s`
       and `size:m` are the agent's; `size:l` is a desk session.
     - **`size:l` means "no frame", nothing else.** A request that can be matched to a screen,
       row, sheet or button that already exists in `design/Hearth.dc.html` is `s` or `m`, and the
       builder makes the small design calls itself and lists them in the PR. Only a new screen,
       tab or navigation surface — something the design file has no frame for — is `l`. Sizing
       by effort would have sent most of the inbox to the desk, which is the queue this plan
       exists to shorten.
     - **The brakes are YAML and repository settings, not prose.** An issue body is untrusted
       text, so the prompt's "never" list is the second line, as in #136. The first line: the
       job's `if` accepts a label from a bot only when `bug` and `size:s` are also on the issue,
       so a prompt-injected triage can start a small fix at most; branch protection requires
       the three CI checks on `dev` and `main`, so the App token — not an admin — cannot push
       either; the Claude GitHub App has no `workflows` scope, so the agent cannot change the
       workflow it runs in; and `--allowedTools` lists `gh pr merge --auto` as the only merge
       command, which cannot merge before the checks pass. `tests/conventions/ci.test.ts` fails
       when any of those lines goes missing (→ #142).
     - **Every agent PR auto-merges into `dev` on green.** That is what a test environment is
       for: a change that passed the gate lands where the household can try it, and `dev →
main` stays a pull request a person merges after trying it. A person merging to `dev`
       as well would have made "autonomous" mean "waits for a click", the failure mode plan 16
       was built to end. The agent enables it per PR (`gh pr merge --auto --merge`), which
       needs the repository's `allow_auto_merge` and the protection rules — both applied
       2026-09-14, closing plan 17's "for the owner" box.
     - **One build at a time, rebased before push.** `concurrency: build` without
       cancellation: each run branches from the `dev` the previous one left and rebases on
       `origin/dev` right before pushing, because protection's "branch must be up to date"
       would otherwise park the PR behind a click. When one does park (`BEHIND`), `/inbox`
       says so and `gh pr update-branch` re-runs CI.
     - **Red stays visible.** When `npm run verify` is still red after three rounds, the branch
       is pushed as a draft titled `WIP:` with the failing test named in the comment. A draft
       cannot auto-merge, and a half-built branch a desk session can pick up beats a run that
       vanished with its context.
     - **Ideas become plan files in the PR.** The inbox and the queue stay two lists (→ #136):
       when a person approves an idea, the agent writes `docs/plans/NN-slug.md` from triage's
       draft, builds it, and the PR that closes the issue is the one that adds the row.
     - **`Closes #N` only fires on the default branch, so `fixed-on-dev` bridges the gap.** The
       agent's PR merges into `dev`, and GitHub closes an issue only for a merge into `main` —
       PR #13 merged and issue #7 stayed open. So the agent labels the issue `fixed-on-dev`
       (the label plan 16 made for "built, not deployed"), `/inbox` lists it, and the
       `dev → main` promotion PR carries one `Closes #N` line per such issue, which is when they
       close — the moment the household actually has the fix.
     - **The token that opens the PR is the App's, so CI runs on it** — verified on the first
       live run: PR #13's three checks started, passed, and auto-merge fired 1 min 54 s after
       the PR opened. An installation token starts workflows; `secrets.GITHUB_TOKEN` would not,
       and a PR whose checks never start never merges. The fallback, should that ever change, is
       a fine-grained PAT as `github_token` — written down here so nobody rediscovers it.

144. **The gallery's clock is fixed, and a mask is a block** (→ `routes/dev/kit/+page.server.ts`,
     `tests/visual/screens.spec.ts`, plan 18). The visual baselines passed on the day they were
     made and failed on the first pull request three days later, on four screens nobody had
     touched. Two causes, one mistake — a screenshot that depended on when it was taken:

     - The kit gallery read `today` from the server's clock, so DateField's "Tomorrow · Sep 12"
       and the away control's "until Sep 17" moved a day each night. A gallery shows samples,
       and a sample day is `2026-09-11`, always: the screenshots are deterministic and the page
       still shows every relative label it was built to show.
     - Home's greeting was masked by its `h1`, a flex item whose box is exactly as wide as its
       text — so "Good afternoon" and "Good evening" masked different widths, and the strip
       beside them diffed. A mask has to cover a box that does not follow the calendar: the
       whole `header`, full width, in every hour.

     The rule for the next screen: mask a block, and if a sample page needs a date, give it one.

145. **The version row copies on tap, and the confirmation is the value swapping in place**
     (→ `settings/+page.svelte`, plan 19, [issue #7](https://github.com/lukas-jungwirth/choreganized/issues/7)).
     It was a plain fact next to a row that already acted — Send feedback — and reporting a bug
     elsewhere meant retyping the build by eye. `copyVersion()` is `copyLink()`'s shape from the
     invite screen (`onboarding/invite/+page.svelte`): `navigator.clipboard.writeText`, a 2s
     flag, try/catch since the API can be blocked. No toast: the row already reads label-left,
     value-right, so "Copied" replacing the build string in the value slot for two seconds is
     the whole confirmation — one fewer element, same place the eye is already on.

146. **AI features run on the household's own provider, picked from that provider's live model
     list, with a backup — over plain `fetch`, no SDKs** (→ plan 20, SPEC §4.7, §6,
     `server/ai/`). A household brings a key for Google Gemini, OpenAI, Anthropic or OpenRouter
     (OpenRouter because one key there reaches many models, free ones among them, which is what
     makes a free backup easy). The rest follows from three choices:

     - **The model list is the provider's, fetched with the key.** A select the app shipped would
       be stale the week a provider released something. Listing the models is also the key check
       (a refused key says so before Save), and the list is filtered to models that do structured
       JSON (Anthropic's `capabilities.structured_outputs`, OpenRouter's `supported_parameters`,
       id rules for OpenAI and Gemini). A recommended model is preselected by a rule over the live
       list (Gemini's `-latest` alias, OpenAI's newest `-mini`, Claude's newest Haiku, OpenRouter's
       first free model that reads photos) rather than a fixed id. "Other model…" takes a typed
       id for the day a listing fails.
     - **A backup takes over on any provider failure** (limit, quota, refused key, missing model,
       outage, timeout, unusable answer) but not on "there is no recipe in this", which the
       backup would only be asked again. One ~120 s budget covers both attempts, and the primary
       gets ~60 s when a backup is waiting, so nobody watches a spinner for four minutes. A photo
       import skips a connection whose model is known not to read images. The draft says when
       the backup answered.
     - **No SDKs.** Four SDKs would be four dependencies, four error hierarchies and four
       release cycles for what is one POST each. Plain `fetch` gives one error reading by HTTP
       status for all of them (#113, generalised), and tests inject a fake `fetch`.
       `@google/genai` is removed. The wire details were checked against each provider's docs on
       2026-10-18. Every one of them is unit-tested in `providers.test.ts`:
       - Gemini: `responseSchema`, the key in `x-goog-api-key` and never in the URL.
       - OpenAI and OpenRouter: Chat Completions with strict `json_schema`, using
         `max_completion_tokens` on OpenAI and `provider.require_parameters` on OpenRouter.
       - Anthropic: `output_config.format`, **not** a forced tool call, which the current models
         refuse with a 400.
       - **No `temperature` anywhere.** The current reasoning models reject a non-default value,
         and Gemini 3 asks for the default.

     The schema is written once, in the strict subset every provider accepts: all properties
     required, nulls as `anyOf`, no numeric constraints. It is converted once more for Gemini's
     OpenAPI dialect. Keys stay plaintext (#112's reasoning), now in `ai_connections`, and the
     migration carries an existing Gemini key across. **The base URL can be overridden only in E2E
     mode**, so the Playwright suite can use `scripts/fake-ai.ts` while a stray production
     variable can never send a household's key elsewhere. `GEMINI_MODEL` is retired: the model is
     the household's choice now, stored per connection.

147. **A step may carry one named timer; the text stays the default reading** (→ plan 21,
     SPEC §4.4, §4.6, `recipe_steps.timer_seconds` / `timer_label`). #14 said [3c] has no timer
     fields and never will. Two things changed. AI import (plan 22) can now say "this step is
     10 minutes of _Nudeln_". And the regex read nothing from a German recipe ("Minuten": the
     `\b` after "minute" broke on the "n"), so a household cooking German recipes got no chip at
     all.

     - **One per step**, because cook mode keeps one ring per step (`cookTimers.forStep`). A
       second timer on a step is still the Set-timer sheet's job.
     - **Optional.** NULL keeps every existing step exactly as it was, reading its own text.
     - **In the form**, the step's timer is a chip under its ingredients. Where the step has no
       timer of its own, the chip shows what the text will give, marked `auto` like the
       ingredients above it. So the regex's reading is visible before cook mode acts on it.
     - **The sheet is `TimerFields`**, the minute stepper and name field extracted out of cook
       mode's Set-timer sheet and shared in two tones, so the two can't drift. It counts in
       minutes, like cook mode (#14's reason still holds), but a timer it was opened on keeps its
       exact seconds until the stepper moves. Otherwise an imported "90 Sekunden" would come
       back from a rename as two minutes.
     - **Writes clamp to what a cook-mode timer can run** (5 s – 12 h, whole seconds) and drop
       anything else silently: the form reader and the service each check, because an import
       is a caller that isn't the form.
     - **The parser now reads German**: `Minuten · Min. · Stunde(n) · Std. · Sekunde(n) · Sek.`,
       `bis`/`oder` ranges, and "1 Stunde und 30 Minuten". `stepDurations()` lists every
       duration a step states, both ends of a range included. It is what plan 22 checks an
       AI-made timer against: a timer the text doesn't state is a timer the model invented.

148. **AI improves a page's own recipe card when asked, answers in one strict shape, and passes a
     gate before the editor sees it** (→ plan 22, SPEC §4.7, §6, `services/ai-import.ts`,
     `utils/recipe-draft.ts`, `utils/recipe-microdata.ts`). Plan 13 used AI only where the card
     was missing, and got back flat lines. Now the model also does what a card can't: amounts and
     units, which step uses what, named timers, metric units. That changes what has to be guarded.

     - **"Improve with AI" is a switch, off until it's turned on, then remembered per device.**
       #112's rule was "never a paid call without an explicit tap". Flipping the switch is that
       tap, once. A switch that started on would spend a call on the first shared link nobody
       asked to improve. Browser storage is enough: it's one person's habit on one phone, and a
       blocked storage just means off.
     - **Improve sends the card, not the page**: compact JSON, so there are fewer tokens and
       nothing for the page's other text to say. Without instructions, the result **must keep the
       card's rows** (same ingredient and step counts, and the card's own name, servings and
       time). Otherwise it's a rewrite nobody asked for, so it's refused, the backup tries, and if
       both fail the card opens **as written** with the reason. **Instructions free the rows**,
       because changing them is what they're for.
     - **One output schema for every AI path** (extract and improve, text, page and photos), in
       the strict subset all four providers accept. Ingredients are `{quantity, unit ∈ the app's
units | null, name}`, written back as editor lines in the reader's unit spelling so they
       parse like typed ones. Steps carry `uses` (an index into the ingredients plus an optional
       share) and an optional `timer`.
     - **The gate assumes the answer is hostile**, and keeps fields one by one rather than
       throwing the whole answer away:
       - Wrong-typed rows are dropped and pins re-pointed past them.
       - Control, bidi, HTML, markdown and links are stripped.
       - Counts and lengths are capped by the form's own limits.
       - Amounts must be finite, positive and under the cap; units must come from the list.
       - A pin must point at a row that exists, and a share at or above the row's total means
         "all of it".
       - An empty `uses` becomes `null`. Only a person says "uses nothing" (#127).
       - **A timer must equal a duration the step's own text states** (`stepDurations`, #147).
       - Not an object at all is the provider's failure (`bad-output`, so the backup gets a
         turn). Empty is the input's answer ("no recipe"; the backup isn't asked the same
         question). Save then re-checks everything (`readRecipeForm`, the service's clamps).
     - **The prompt names the household's lines as the only instructions** (standing ones from
       Settings, plus one per import, each ≤ 300 characters and cleaned) and says that the page,
       text and photos are data. Nothing a page says can do more than produce a draft a person
       then reads, because the gate has already stripped links and markup.
     - **Microdata is read without AI**, through `node-html-parser` (the one new dependency). A
       regex can't tell the recipe's `name` from its author's, and only a tree knows which
       `itemscope` a property belongs to. The same parser keeps the page's readable text **as
       lines** (headings, list items) with chrome and comment sections removed, and prefers
       `<main>`/`<article>`, so a model sees "Zutaten" above a list instead of one run-on
       paragraph, in fewer tokens. A page's `og:image` is the photo when its card has none.

149. **A step's own amounts follow "Cooking for {n}" — rewritten at render time, only where
     certain, never stored** (→ plan 23, SPEC §4.5, §4.6, `utils/step-amounts.ts`). #124 scaled
     the list and #127 scaled each step's pinned shares, but the sentence still said "2 Tomaten"
     when you cooked for twice as many. That sentence is the one thing being read at the hob.

     - **Render time, no markers.** A marker syntax in the step text (or stored spans) would make
       every typed recipe a format to get right, and the editor would show the syntax. The
       amount is found where it is drawn instead, from what the step is already underlined for.
       So it works for every recipe, typed, imported or AI-made, and the stored text never
       changes.
     - **Conservative by construction.** An amount is rewritten only when:
       - It sits **directly before** an underlined ingredient (number, optional unit, optional
         "of").
       - Its unit is the row's own, in any spelling the parser reads.
       - It agrees with what the recipe knows: on a pinned step, the share pinned there or the
         whole row; otherwise no more than the row's total. A row with no amount vouches for
         nothing.

       "180 °C", "2 cm", "10 Minuten" and "in 4 Portionen" can't pass any of that, and a number
       that reads two ways ("1.200": German thousands or English 1.2) is skipped. A wrong number
       in an instruction is worse than an unscaled one.

     - **The scaled reading is the input.** The text's number goes through the same
       `scaleQuantity` the rows did, so the comparison is exact rather than "close enough".
       Only the number changes: the unit as written ("EL" stays "EL"), a comma stays a comma,
       a fraction stays a fraction.
     - **Shown, not hidden.** In cook mode the amount is amber like the ingredient it measures;
       in the recipe view it's sage and semibold. A screen reader hears what the recipe itself
       says there. At the servings the recipe was written for, nothing is rewritten and the
       markup is unchanged.

150. **Austrian wording is a household setting over a fixed list, applied at import, and every
     pair is a synonym for the step matcher** (→ plan 24, SPEC §6, §9, `utils/wording.ts`). An
     Austrian kitchen imports German recipes that say Sahne, Quark and Kartoffeln, but cooks and
     shops for Obers, Topfen and Erdäpfel.

     - **A fixed list, reviewed by hand, in code.** Lukas chose this over an editable list for
       the first version. The setting is an enum (`'austrian'` | NULL) so more targets can follow
       without a migration.
     - **Import only, German only.** A saved recipe is never rewritten behind anyone's back.
       `looksGerman` (a handful of words only German recipes use) decides, so an English recipe's
       "quark" doesn't come back as "Topfen".
     - **AI rewrites; without AI only the names change.** The model gets the list as a glossary
       and writes Austrian German with the right articles ("das Obers"). A word-for-word swap
       inside a sentence would give "die Obers", so without a model only the ingredient names
       change: whole words with Unicode boundaries ("Sahnejoghurt" stays, and ß and umlauts don't
       break the match), longest phrase first ("saure Sahne" before "Sahne"). The same pass runs
       over an AI answer, so the names agree whatever the model did.
     - **Synonyms keep the underline.** The step then still says "Sahne" while the row says
       "Obers", so each pair, both ways, is an extra name in the step matcher's `aliases()`. It
       is ranked after every shortening of the row's own name, so it only wins a word nothing
       else claims. This holds whatever the setting, because a typed recipe mixes the two
       Germans too.

151. **A step keeps its ingredient lines; a lone word is no step** (issue #31, SPEC §4.7,
     `recipe-jsonld.ts`, `recipe-microdata.ts`). Sites such as einfachkochen.de print a step's
     ingredients inside the step, so splitting on every line, `li` or `p` cut "Schritt 4" down to
     "Eier".

     - **JSON-LD string method.** Lines are still split, but a line that ends on a comma, or
       opens on a quantity or "etwas" and never closes a sentence, joins the line after it.
     - **A `HowToStep` name is a title.** With no `text`, a one-word `name` is dropped rather
       than made a step.
     - **Microdata.** A `HowToStep` with no `text` property is one step made of its whole
       markup. In a plain method only top-level `li`/`p` blocks make steps, so a nested
       ingredient list stays inside its step.
     - **Not verified against the live page.** The agent could not fetch it; the rules follow
       the shapes quoted in the issue. The live page turned out to fail for another reason
       (→ #152).

152. **A `HowToStep` whose `text` is an array is one step, its pieces joined** (issue #31, SPEC
     §4.7, `recipe-jsonld.ts` `stepText`). Read against the live einfachkochen.de page, which
     sends every step's `text` as an array split on its commas
     (`["Eier", "Sahne", "Crème fraîche und Senf glattrühren …", …]`). The shared `asString`
     keeps the first string of an array, which is right for `name` and `recipeYield`
     (`["8", "8 servings"]`) but left Schritt 4 as "Eier" and cut every other step at its first
     comma.

     - **Join with ", "**, which gives back the page's own sentence, checked step by step against
       its visible text. After a piece that already ends on `.!?:;` the join is a space, so a
       site that sends whole sentences as pieces doesn't get "vorheizen., Form".
     - **One step, not several.** The pieces are fragments of one instruction, not steps, so
       #151's fragment rules don't apply to them.
     - **`asString` is unchanged**, so `name`, the times, the yield and the image keep taking the
       first string.
     - **The fixture is the real page's JSON-LD**, kept byte for byte
       (`src/lib/utils/fixtures/einfachkochen-quiche.html`, Prettier-ignored). The rest of the
       page's ~600 KB is ads and scripts the parser never reads, and the page has no Microdata.

153. **The visual household answers the shop-closure banner in setup** (`tests/e2e/setup.ts`,
     TESTING.md "Visual"). The banner (SPEC §3.6) shows on Home and Shopping for the three days
     before a holiday closure, so from 2026-10-24, with National Day two days off, the four Home
     and Shopping screenshots failed on every branch, untouched `dev` included. A mask can't fix
     that, because the banner pushes everything below it down. Setup posts the banner's own "Got
     it" action for the `visual` account, for the closure `closureAhead` finds in the seeded
     timezone (`SEED_TIMEZONE`, now shared with the seed), and checks the answer was written. The
     screens then look the same any day of the year. When a closure is due is pinned by
     `utils/holidays.test.ts`, not by screenshots.

154. **The step matcher: a suspended hyphen is no word, "Ei" is one, compounds stay unlinked**
     (issue #31, SPEC §4.4, `step-highlight.ts`). Three things the real einfachkochen.de quiche
     showed once its steps imported whole (#152):

     - **"Ober- und Unterhitze" underlined the Obers.** "Obers" loses its "s" as if it were a
       plural, and "-" counted as the end of a word. A hyphen followed by a space or the end of
       the text holds a German compound's place ("Ober- und Unterhitze", "Weizen- oder
       Dinkelmehl"), so a match may not end on one. A hyphen inside a word still ends a match,
       as before: "egg-white" names the egg.
     - **"Eier" never found "Ei (Größe M)".** "Ei" is under the three-letter minimum, and the
       ending rules can't make "Eier" from it. A small table, `IRREGULAR`, holds the German
       plurals no ending reaches (Ei/Eier, Apfel/Äpfel, Nuss/Nüsse, each with its dative "-n").
       A word in the table answers to its own forms only, so "Ei" may be two letters without
       "ein" or "Eis" becoming an egg. Add to the table as recipes turn them up.
     - **Compounds stay unlinked, by decision.** Step 5 says "Sahnemischung", not "Sahne", so the
       Obers isn't underlined there, and "Lachswürfel" isn't the Lachsfilet. Linking them means
       splitting German compounds, which needs a dictionary: a prefix match makes "einfach" an
       "Ei" and "Maische" "Mais", and the safer suffix direction ("Blattspinat" → "Spinat") still
       can't tell where a word splits. A missed underline costs a tap in the form, where pinning
       links any ingredient to a step (#127); a wrong one misleads at the stove. So whole words
       only, as SPEC §4.4 says.

155. **The seed's bought items are 90 minutes old, not "today at 09:12"** (`scripts/seed.ts`
     `JUST_BOUGHT`). The nightly cleanup (#13) clears items checked more than 12 h before it
     runs, and a server started after 03:30 runs it on its first tick. So the Playwright server
     deleted both seeded "bought" items whenever a run started after 21:12 Vienna time, and the
     Shopping screenshots read "0 of 8 done" with no "Recently bought". It failed on `dev` after
     #33 and #34 merged at 23:44 and 23:48. Like the closure banner (#153), the screens now look
     the same at any hour. Both rows keep one shared stamp, so their order is what it was.

156. **Every page has a screenshot or a written excuse** (`tests/conventions/visual-coverage.test.ts`,
     TESTING.md "Visual"). The visual suite guarded only the screens someone remembered to list:
     import, new recipe, stores, all four onboarding steps and the invite landing could change
     their look and no test would notice. Each row in `screens.spec.ts` now names its `route`,
     and the convention test holds those against every `+page.svelte`, the way `guards.test.ts`
     holds `requireMember`.

     - **Excused, with reasons in the test**: `/` (always redirects), and the week plan and both
       history lists (their whole body is the calendar, as before).
     - **Onboarding signs up a fresh account per test.** Both seeded accounts own a household,
       and the onboarding pages are only reachable without one. The invite step's random code is
       masked in the card and in the link.
     - **The invite landing** reads the `visual` household's code off the members screen, then
       signs out. The landing never prints the code, so it needs no mask.

157. **The agent lane runs on evidence: auto mode with a deny list, pinned models, a receipt per
     run** (`.github/workflows/build.yml`, `triage.yml`, `scripts/agent-run-summary.ts`,
     `scripts/import-probe.ts`, plan 25). Issue #31's agents were refused a page in silence —
     triage 2 denials, build 9 — guessed at its shape, and a PR fixing the guess passed CI and
     merged. An allow-list fails closed _and quiet_ in headless Claude Code, so it was the wrong
     tool for the build job.

     - **Build runs `--permission-mode auto`** with `--disallowedTools` for the hard nos: the web,
       `gh api`, `gh workflow`, an admin merge, a force push, edits under `.github/`. Deny rules
       outrank auto mode, and mid-pattern `*` (`Bash(gh pr merge *--admin*)`,
       `Bash(git push * -f*)`) catches the flag anywhere in the command — checked headless on
       2026-10-25, along with `agent/issue-12-fix` still pushing. The real boundary stays outside
       the prompt: the App token without `workflows`, branch protection, the job's `if`.
     - **Triage keeps its allow-list** and gains `WebFetch` and the probe. Because a page an
       untrusted issue names is now reachable, its checkout sets `persist-credentials: false`:
       no job token in `.git/config` to send there.
     - **Models are pinned**: Sonnet 5.5 for triage (reading, cheap), Opus 5.5 for build (the
       hardest job). Unpinned, a Claude Code release could change either unnoticed.
     - **The run summary** writes model, turns, duration, cost, every denied call (tool + 80
       characters of input), every Bash command (120 characters, de-duplicated) and every
       `npm run verify` with its exit code to the job summary — **no message text**, the
       repository is public. Denials come from three places because Claude Code reports them in
       three: the result's `permission_denials`, the `permission_denied` system message (which
       survives a run that dies first), and a path rule's refusal, which only the tool result
       carries. A verify whose code another command decides (`| tail` without `pipefail`,
       `|| true`, `;`) is shown but never called clean, and `/build-issue` now runs it with
       `pipefail` and ticks "verify clean" only off its last run.
     - **One probe, for import only.** `WebFetch` hands the model a summary, and the summary drops
       the JSON-LD the importer reads. `npm run import:probe` loads `recipe-import.ts` through a
       middleware-mode Vite server (the importer needs `$lib` and `$env`), so it is the app's own
       guarded fetch and readers, not a copy. Another area gets a probe when a real bug shows it
       needed one.
     - Triage retitles issues; safe because the retry searches `in:body` for the marker, now
       pinned by `src/lib/server/github.test.ts`.

158. **The SSRF guard reads an IPv4 address inside an IPv6 one, and Save deletes only a real temp
     photo** (`server/recipe-import.ts`, `services/recipes.ts`, audit 2026-10-25). The WHATWG
     URL parser writes `http://[::ffff:127.0.0.1]/` as `[::ffff:7f00:1]` — hex, no dots — and
     the old check only unwrapped the dotted spelling, so that link fetched the server's own
     loopback (reproduced against a local listener). The address is now expanded to its eight
     groups first and the mapped, compatible, translated, NAT64 (`64:ff9b::/96`) and 6to4
     (`2002::/16`) forms are classified as the IPv4 they carry. Separately, the import's Save
     deleted whatever `importedPhoto` path the form sent when a new photo replaced it; a forged
     path naming an attached recipe photo deleted that file. `discardImportedPhoto` runs it
     through `claimImportedPhoto` first, so only an unclaimed temp goes.

159. **The recipe readers tidy what sites send; an empty card is no card; a refusal says so**
     (`utils/recipe-jsonld.ts`, `utils/recipe-microdata.ts`, `utils/ingredients.ts`,
     `utils/timer-parse.ts`, `server/recipe-import.ts`, audit 2026-10-25). Twenty-four real
     links imported without AI turned up the gaps, each now pinned by a test, three against
     saved pages (`fixtures/zuckerjagdwurst-curry`, `einfachkochen-kaiserschmarrn`,
     `smittenkitchen-pierogi`):
     - **Which card.** A lecker.de listing's JSON-LD names a `Recipe` with nothing in it, and it
       opened as an empty editor instead of "no recipe — try with AI?". Now every `Recipe` on
       the page is weighed (nested ones too: `mainEntity`, `ItemList`, `schema:Recipe`), the one
       with the most ingredients + steps wins, and one with neither counts as no card, in both
       readers. Improve with AI couldn't rescue an empty card: it must keep the card's rows.
     - **Tidying, in both readers** (`tidySteps`, `tidyIngredientLines`): a method sent as one
       HTML string splits at `<li>`/`<p>`/`<br>` (it was one giant step); "1. " / "Schritt 2:"
       come off; a heading step (short, ends on a colon) is joined to the next step rather than
       dropped, since it says which part of the dish the steps are for; a section title among
       the ingredients **is** dropped — rows have no groups, and on the shopping list it would
       be a thing to buy; a line with an unclosed bracket takes the next one in when that one
       closes it (einfachkochen splits "Milch (1,8 % Fett)" on its comma, as it split steps in
       #31). The card's rows are tidied before AI sees them, so the fidelity rule (#148)
       compares tidy with tidy.
     - **A card without a method** (smittenkitchen's Jetpack card marks ingredients as
       Microdata, directions only as h-recipe `e-instructions`) takes its steps from the
       plugin's markup: `e-instructions`, Jetpack, WP Recipe Maker, Tasty, Mediavine. Loose
       text before a block's first `<p>` is a step of its own.
     - **Ranges** in a typed or imported line keep the first value and the unit ("2-3 EL Öl" →
       2 tbsp; it read as 2 of "-3 EL Öl"), the rule timers already follow. **"1½ Std."** and
       "½ Stunde" now give a timer. Decimal ISO hours (`PT1.5H`) and double-escaped entities
       read too.
     - **Refused** is its own failure: 401/402/403/429 or a `cf-mitigated` header. Allrecipes,
       Serious Eats and Simply Recipes answer 402 ("pay per crawl"), Budget Bytes and Rezeptwelt
       403; "check your connection" sent people the wrong way. No header gets past these, so the
       message points at the browser, and with AI on, at the text and photo modes.

160. **Litestream copies the database to B2, and the container restores from it on an empty
     volume** (`litestream.yml`, `scripts/docker-entrypoint.sh`, `Dockerfile`, runbook in
     [BACKUP.md](BACKUP.md)). It is the upgrade #91 left open, wanted now for a server move:
     deploy on the new server, and the data comes back from S3. The nightly `.backup()` stays
     as a local extra.

     - **Litestream 0.5.17, pinned by tag and index digest**, binary copied from the official
       image. 0.5's config (`replica:`, `levels`, `snapshot`) is not 0.3's, so the version
       and `litestream.yml` change together.
     - **All six `LITESTREAM_*` variables or none.** None: the app starts as before, which is
       what local dev, `npm test` and e2e need. Some: the container refuses to start, because
       a production that started without replication would go unnoticed. Credentials stay
       out of the YAML (Litestream reads `LITESTREAM_ACCESS_KEY_ID`/`_SECRET_ACCESS_KEY`
       itself), so a key with odd characters can't break the parse.
     - **A failed restore stops the start.** Starting anyway would create an empty database,
       and replicating it would make it the newest state in the bucket.
     - **Intervals for the B2 no-card tier** (about 2,500 LIST and 2,500 GET a day). Litestream
       0.5 lists a whole level on every pass, with no "start after". Its 15 s default L0
       cleanup pass alone would be about 11,500 LISTs a day, even with nothing written. Set to
       1 h. Each L1 compaction runs that cleanup anyway. L1 every 15 min, L2 every 6 h, a
       daily snapshot kept 14 days, `sync-interval: 10s` (uploads are free, and 10 s is the
       crash-loss window). Worst case about 470 LIST and 100 GET a day, about 75 LIST on an
       idle day. Those are estimates from Litestream's source. Measured against a counting
       proxy: one L1 merge was 3 LIST, 1 delete and 1 upload, and an idle stretch made no
       request at all (BACKUP.md "Request budget").
     - **The app now exits on SIGTERM.** It never did: node-cron's tick kept Node alive after
       adapter-node closed HTTP, and Docker SIGKILLed it (exit 137). Under Litestream that
       kill would cut the last upload. `hooks.server.ts` listens for `sveltekit:shutdown`,
       stops the schedule (`stopCronJobs`, a running job gets 2 s), closes the database and
       exits. `SHUTDOWN_TIMEOUT=3` (adapter-node's default 30 s would wait out the live list's
       open stream past Docker's 10 s) and `shutdown-sync-timeout: 4s` share the 10 s.
     - **A staged restore swaps in at start.** The app holds the database open while it runs,
       so a point-in-time restore goes to `$DATABASE_PATH.restore`. On the next start the script
       moves the live database, its WAL and Litestream's position to `pre-restore-<time>/`,
       then puts the staged file in place. A nightly snapshot copied there goes in the same
       way. Litestream sees "database behind replica" and carries on from it. Verified
       end-to-end: restore to T, write, wipe the volume, restore: rows before T plus the new
       ones, nothing from after T.
     - **Checkpoints unchanged.** The app runs no manual checkpoint and keeps SQLite's
       default `wal_autocheckpoint`, with WAL and `busy_timeout=5000` as Litestream asks.
       Disabling autocheckpoint is Litestream's advice for very high write loads only.
     - **Photos are not covered.** `UPLOADS_DIR` holds files, and Litestream copies only
       SQLite. A server move copies `/data/uploads` by hand (BACKUP.md).
     - **The local restore test runs on SeaweedFS.** MinIO no longer publishes Docker images.

161. **No agent opens a PR against `main`; a workflow keeps the one release PR current**
     (`.github/workflows/release.yml`, `scripts/release-pr.ts`, → TESTING.md "The flow"). Who
     opened the `dev → main` PR was never written down: each session decided, one skipped it
     because #42 was already open, and its body then missed every later PR and `Closes #N`.
     Now every push to `dev` opens `Release: dev → main` when `dev` is ahead, or rewrites the
     open one's description: every PR since the last release, one `Closes #N` per
     `fixed-on-dev` issue. Lukas merges it; `dev` stays autonomous.

     - **No review gate on `dev`.** Desk sessions open PRs as Lukas, and GitHub doesn't let an
       author approve their own PR, so a required review would block every one of them. The
       test environment and the release PR are the check; the batch is what he reads.
     - **Opened with `GITHUB_TOKEN`, which starts no workflow — and needs none.** The PR's head
       is `dev`'s tip, which CI checked on the push; protection reads checks off the commit. It
       does need "Allow GitHub Actions to create and approve pull requests" on the repository.
     - **The body is rebuilt from scratch every run**, not appended to, so a run that was
       cancelled by a newer push loses nothing.

162. **The AI import loader drops "Chopping the words…" in both languages** (issue #48). The
     household read „Wörter werden gehackt…" as odd rather than playful. The English line goes
     too, so the two catalogs cycle the same four lines; `messages/loading.test.ts` holds both
     to that. `AiCookingLoader` cycles by `phrases.length`, so no component changed.

163. **Triage has no web access; it writes only its comment draft, to `/tmp`** (`triage.yml`,
     `/triage-issue`, plan 25's first live run on issue #48). Plan 25 gave triage `WebFetch` and
     the import probe so it would read a linked page instead of guessing. Both open any URL an
     untrusted issue names, and a URL can carry out whatever the agent read
     (`https://…/?q=<secret>`) — the one leak path a read-only job still had. The page matters to
     one area (recipe import), and the build agent probes it before changing anything, so triage
     gives it up: `WebFetch`/`WebSearch` are denied, not merely unlisted, so they are never offered
     and never tried, and triage says a linked page went unread. Its first run was refused seven
     times trying to post a multi-line comment and fell back to one paragraph, so it may now write
     **`/tmp` only**, posting with `gh issue comment --body-file`. The rule is `Edit(//tmp/**)`:
     checked headless 2026-10-26, an allow rule for writing is spelled `Edit` (`Write(//tmp/**)`
     allows nothing) and `//` makes the path absolute; a write inside the project stays refused.
     The job no longer needs `npm ci`.

164. **Reproduce first, review second; triage decides, the workflow acts** (plan 26,
     `triage.yml`, `build.yml`, `merged.yml`, `/build-issue`, `.claude/agents/reviewer.md`).
     Issue #31 passed every gate with the wrong fix. Its test failed without the change, but it
     encoded the agent's guess, and the open question that held the bug went unanswered. The
     lane's rules now live in YAML and in files a test reads, not in a prompt.

     - **Triage returns a verdict, and a job without Claude acts on it.** The action runs with
       `--json-schema` (`scripts/triage-verdict.schema.json`, compacted by `jq` in a step). Its
       `structured_output` becomes the job's output, and the `apply` job (`issues: write`,
       `actions: write`) sets the labels and the title through `scripts/triage-apply.ts`.
       Triage lost `gh issue edit`. Every label comes from an enum the script checks again, and
       the verdict reaches scripts through `env` only (`ci.test.ts`).
     - **The one automatic path into the build is a dispatch.** The rule is in the step's `if:`:
       `bug`, `size == 's'`, `reproduced`, `confidence == 'found'`, no open questions, nothing on
       `dev` that fixes it already. A label added with `GITHUB_TOKEN` would start nothing, but
       `gh workflow run` does. `build.yml` stops honouring a bot's `agent:build`, and
       `allowed_bots` names `github-actions`, the dispatching actor, instead of `claude`.
       `apply` adds `agent:build` first, so the issue shows it.
     - **Reproduction without giving triage the web back** (#163 stands). A `probe` job runs
       first, with no Claude and no secret but the read-only job token. It feeds the issue's
       links (at most three, GitHub's own skipped) to `npm run import:probe` without a shell,
       and hands the report over as an artifact, outside the `/tmp` the agent may write. So
       "reproduced" exists for recipe-import bugs only, the one area with a probe (plan 25).
       Every other bug waits for a person, and triage's comment says why. That is deliberate:
       "found from reading the source" was #31's failure.
     - **The build reproduces before it fixes.** The first commit is `Reproduce #N: …`, the
       regression test alone. It is built from the reporter's artefact and asserts their
       observation in their terms, and it must fail on `dev` for the reported reason. With no
       reproduction, or an open question it can't answer with evidence, it stops with
       `needs-info` and one question, or a `WIP:` draft.
     - **A fresh-context reviewer, one round.** The `reviewer` subagent (Opus) gets the issue
       number, the test's name and the base ref, and none of the builder's reasoning. It answers
       three questions with at most five findings and skips style, which is CI's job. The builder
       fixes or rejects each finding with a reason in the PR's Review section and does not send it
       back, which keeps the pair from looping. Its `tools:` are `Read, Grep, Glob, Bash`: a
       subagent's `tools:` takes names, and `Bash(git diff:*)` there would drop Bash, not scope
       it. The prompt limits its Bash to reading.
     - **`fixed-on-dev` when the PR merges, not when it opens.** `merged.yml` runs on
       `pull_request: closed` into `dev`, only if the PR merged. It reads the closing keywords
       (`scripts/fixed-on-dev.ts`) and may only label. Agent and desk PRs are treated alike, and
       the build agent no longer sets the label.
     - **Replayed on #31.** The probe on `dev` before #32, and after it, prints `4. Eier`, the
       reporter's own words. A `Reproduce #31` test from the saved page stays red under #32's
       change (plan 26, "Built").

165. **A small bug with a found cause builds without a person; `reproduced` is reported, not
     required** (`triage.yml`'s hand-on `if:`, `/triage-issue`, Lukas's call 2026-10-26). #164
     started a build by itself only when the import probe had shown the symptom. Triage has no
     running app, so that meant recipe-import bugs only. "The button does nothing, and the code
     plainly has no handler" waited for a person like everything else. The check #164 wanted,
     seeing the bug before fixing it, already sits in the build: `Reproduce #N` must fail on
     `dev` for the reported reason, or the build stops with `needs-info` or a `WIP:` draft. So
     the dispatch now needs `bug`, `size:s`, `confidence: found`, no open questions and nothing
     fixing it on `dev`. Triage keeps `found` for a cause it can point at that explains the whole
     report. A cause the probe contradicts is `plausible`, and that, an open question or
     `size:m` still waits. The human gate is unchanged: agent PRs merge into `dev` on green CI,
     and `main` moves only when Lukas merges the release PR. The costs are more build runs (some
     end in "couldn't reproduce") and more agent PRs in each release.

166. **A settings row with a long value keeps its label whole and cuts the value instead** (#56,
     `settings/+page.svelte` `.label.whole`). The AI row's label had `flex: 1`, a basis of 0, so
     it only got what `Gemini · gemini-flash-latest` left over. At 390px in German that broke
     "KI-Funktionen" into three lines, and with "Nicht eingerichtet" it broke at 360px. Its label
     is now sized by its own text (`flex: 1 0 auto`), and the value gets the ellipsis, down to
     "Gemini · …" at 320px. The row is still the way in to the sheet, which names the full model.
     The other rows keep `flex: 1` and `overflow-wrap: anywhere`, because their labels are short
     and their values are, too.
167. **Expenses join the app as a fifth tab, and the house is one pot** (SPEC §11, plans 29–30).
     The spec said "No finances", which was a v1 scope cut, not a principle. Lukas asked for a
     Splitwise-style tally (2026-10-26), and it lives where the household already is.
     - **A tab, not a Home card.** Logging a spend right after the shop has to be quick. Home
       gets one line, not a new tile.
     - **Always simplified, no pairwise view, no switch.** Each person has one net balance
       and the app suggests the fewest payments (greedy, ≤ n − 1). Pairwise debts are a
       group-of-strangers feature. In a household they only add explaining, and for two
       people both views are the same anyway.
     - **No groups.** The household is the group. A subset is chosen per expense, which covers
       "just the two of us" without a concept to manage.
     - **A payment is an expense row of `kind='payment'`** whose one share is the recipient's.
       One balance formula, one history list, one edit/delete path.
     - **V1 = plan 29 (log, split, settle, search, categories) + plan 30 (recurring, push).**
       Receipt photos, the shopping-trip "log this?" hook, guests, several currencies and
       charts wait (SPEC §11.14).
168. **Splits point at `ledger_people`, not at `members`** (plan 29). Two reasons, one
     table. A member who leaves owing money must keep that balance, but `task_completions`'
     snapshot + `SET NULL` trick loses the identity that a balance has to add up against.
     And guests (people outside the household) need to pay and share without being members. A
     `ledger_people` row is created with every membership, follows its name and colour, and
     outlives it with `memberId` NULL. Guests will be `kind='guest'` rows with no member and
     no migration of old data. Linking people across households stays out (multi-household is
     deferred, #Later).
169. **Money is integer cents, split by largest remainder** (`utils/money.ts`, plan 29). No
     float ever holds an amount. Equal, % and shares compute each share's exact fraction,
     floor it to cents, and give the leftover cents one each to the largest remainders, ties
     in list order. The server recomputes every split from what was typed (`input`) and never
     stores client-computed shares, so `Σ shares = amount` holds for every row.
170. **One currency per household, locked once there are expenses** (SPEC §11.10). Amounts
     carry no currency of their own. Changing the setting later would relabel every stored
     number (€42 becoming 42 CHF), so the owner can pick it only while the tally is empty.
     Several currencies with conversion is out of scope.
171. **The expenses design lives in its own page, and five tabs show one label**
     (`design/Expenses.dc.html`, SPEC §11.2). Claude Design drew the frames into a new page
     rather than the July canvas. It reads the same `support.js`. Copying them into
     `Hearth.dc.html` would mean rewriting an exported canvas by hand, for no gain. Anchors
     stay `9a`–`9h`, with suffixed state variants (`9a-owe`, `9c-ok`). Five labelled tabs
     wouldn't fit 390px in German, and they don't have to: the bar has been **icons, with only
     the active tab labelled** in a sage pill, since [01/1d]. The design just shows that it
     holds with five. _Corrected by plan 29_: this entry first said the bar would change
     app-wide; the build found it already worked that way and only added the fifth tab. Every
     screen's baseline still moves, because the icons are spaced out for five.
172. **The expenses ledger is read whole, and History filters in memory** (`services/expenses.ts`,
     plan 29). The balance needs every row anyway, and a household logs a few hundred
     expenses a year. So one read serves the balance card, the Recent list, the description
     suggestions and History. A second, filtered SQL path would duplicate the scoping and the
     share loading for no measurable gain. Filtering in JavaScript is also what makes the search
     match inside words with the reader's own idea of case (`toLocaleLowerCase`, so "BILLA"
     finds "Billa" and umlauts behave). SQLite's `LIKE` folds ASCII only. Revisit if a
     household's ledger ever reaches tens of thousands of rows.
173. **Plan 29's smaller calls.**
     - **Recent is the 20 latest rows, not "this month".** On the 1st, "this month" would show
       an empty list under a balance that isn't empty. History has the months.
     - **The default split is anyone's; the currency is the owner's.** The default only
       pre-fills a form everyone can change. The currency rewrites the meaning of every stored
       amount (→ #170). An equal split over a subset, saved as a default, is stored as one share
       each, because the `equal` default means everyone.
     - **One set of form actions** (`lib/server/expense-actions.ts`), mounted by the tab, the
       detail and Settings, so a form means the same thing wherever it is posted from.
     - **Delete is soft, undo is exact.** The undo restores the row as it was (shares, who
       logged it, when) rather than re-creating it from what the page had. The 03:30 cleanup
       makes deletions older than a day final.
     - **The undo toast is one component** (`ui/UndoToast`), lifted out of shopping's
       `UndoBar`, which now wraps it. While it is up on the Expenses tab, the FAB stands down:
       both sit in the bottom-right corner, and the e2e journey caught the FAB covering Undo.
     - **Rows name the payer even when it is you** ("Lukas paid €42.10"), as the design does.
       The right-hand column is where "you lent / you borrowed" speaks to the reader.
     - **German rows say "ausgelegt" / "dein Anteil"**, not "du bekommst" / "du schuldest". A
       row is your part of one expense, not what is owed today; the balance card says that.
     - **No new dependency.** Amounts and currencies are `Intl.NumberFormat`.
174. **A member who leaves and joins again gets their old ledger person back** (`ledger_people.user_id`,
     migration 0018, `services/household.ts` `insertMember`). Without it, a housemate who left owing
     €12 and later rejoined would be two people with one name: the debt stuck on the "Former
     member", new expenses on the new one, and the two balances never netting. So the person keeps
     the user behind the membership, and a join looks for that user's former person in the same
     household before creating one. `user_id` is deliberately **not** a foreign key. SQLite's
     `ALTER TABLE` can't add one with `ON DELETE SET NULL`, and a plain reference would block
     deleting an account. The person, and what they owe, outlives even the account anyway. Also
     from the second review of plan 29:
     - **The household default names current members only.** The service refuses a former
       person. The split sheet hides "Make this the household default" while one is ticked, and
       "everyone" means every current member ticked, not the same count.
     - **A picked suggestion settles the category** like a tapped chip, so editing its text keeps
       it.
     - **A payment row's clock time shows only when it was logged that day.** Otherwise it
       reads just "Payment" under its day heading.
     - **The undo bar after a detail-screen delete is checked by the load.**
       `?deleted=` raises it only for a row of this household that is still waiting for its
       undo. The label comes from the row, not the URL.
     - **History's search field follows back/forward, but not while it has the focus.** Otherwise
       the reply to a search sent mid-word overwrote what was typed since.
175. **A recurring expense's next date is its whole memory** (`expense_recurrences.next_date`,
     `services/expense-recurrences.ts`, plan 30). The sweep logs one occurrence and moves
     `next_date` on in the same transaction, and the move only goes through while `next_date`
     still reads what the sweep read. So a server that was down for three months logs three on its
     first tick back, a second sweep logs none, and the cron job keeps no ledger of its own — the
     task reminders' shape (→ DATA-MODEL "Reminder time-sweep"), not the cleanup's. Gated "at or
     after 06:00 household-local", like the other time-of-day jobs. Around it:
     - **Only the inputs are stored.** `expense_recurrence_shares` keeps what was typed per
       person; every occurrence splits the template's amount again (→ #169), in roster order, so
       its leftover cent lands where the expense it started from put it.
     - **A month keeps its anchor day.** `addRepeat` clamps the 31st to a short month's end without
       forgetting it: 31 Jan → 28 Feb → 31 Mar, and 29 Feb yearly comes back in the next leap
       year. Editing the series re-anchors only when the next date or the unit moves.
     - **A series starts from an expense**, logged with Repeats, or an existing one edited to
       repeat; the first occurrence is that expense. A date in the past is allowed, and the sweep
       catches up the rest.
     - **Each occurrence is an ordinary expense.** Editing one changes only it. Editing the series
       changes only those to come; its next date can be moved to today or later, and one the sweep
       hasn't reached yet can be kept. Stopping sets
       `stopped_at` and keeps the series row and every occurrence; the repeat badge and the
       detail's "Repeats monthly · Edit series" show only while the series runs.
     - **An occurrence is "Added by" whoever set up the series**, at the time it was logged.
     - **A template that no longer splits stops** with a log line rather than failing every
       minute. The service never writes one; this is the belt for a hand-edited database.
     - **`ALTER TABLE ADD COLUMN … REFERENCES … ON DELETE SET NULL` does work in SQLite** when the
       column defaults to NULL. drizzle-kit drops the `ON DELETE` clause from the generated
       statement, so migration 0019 adds it by hand (checked with `pragma_foreign_key_list`).
176. **Expense notices name the household's own description, and say "your share"**
     (`services/expense-notify.ts`, SPEC §11.11). The SPEC's examples read "added Groceries", but a
     category is the wrong handle: "Weekly shop · Billa" is how the household knows the row. Who
     hears what:
     - **added**: everyone with a share above zero, minus whoever logged it.
     - **changed**: only people whose own share moved, including one taken out of it ("is now
       €0.00") or newly put in it. A new wording alone sends nothing.
     - **paid**: the recipient, minus whoever recorded it, named by who paid. Recording someone
       else's payment still tells the recipient.
     - **repeated**: everyone with a share, **the payer included**, because nobody did this one.
     - Current members only, with `members.notify_expenses` on (default on, Settings →
       Notifications). Each in their own language through `push.ts`, with one emoji like the
       other pushes (🧾 · 💸 · 🔁, → #55). Edits and payment edits other than those above, and
       deletes, send nothing.
     - The deciding half (`expenseNotices`) is synchronous and reads the committed rows, so the
       integration suite asserts the exact sentences without a push service. The services call
       `notifyExpense` after their transaction commits, fire-and-forget.
177. **Plan 30's smaller calls.**
     - **The Repeats row and the series' unit are a native `<select>` over the row**, like
       DateRow's date input: the device's own picker and nothing to keep in sync. Editing a series
       offers no "Never"; stopping is its own action in [9h-stop].
     - **"Edit series" reuses the add sheet** in a series mode: the template's fields, "Next one"
       instead of the date (today or later), the unit, no delete, posted to `?/saveSeries`.
     - **An occurrence of a running series shows no Repeats row** when edited. Its detail links
       to the series instead, so "edit this one" and "edit all to come" are never one form.
     - **The sweep can be run on demand only in E2E mode** (`POST /api/e2e/recurring-expenses`,
       404 otherwise), so the Playwright journey doesn't wait for a household clock to pass 06:00.
     - **The seed makes Strom a monthly series** started from its expense, next due a month
       later, so Recurring [9h] and the repeat badge have something to show.
178. **Email sign-in is a six-digit code, not a magic link and not a password** (plan 31,
     `lib/server/auth.ts`, SPEC §1.1). Some members won't use Google, so the login page now takes
     an email address and mails a code to it. Better Auth's `emailOTP` plugin does the work. The
     code lives hashed in the existing `verification` table, so there are no new tables and no
     migration. It works for 10 minutes (5 until #182), three wrong tries kill it, and the plugin allows three
     sends and three sign-ins per minute per IP. A first code for a new address creates the
     account, as a first Google sign-in does. A code for a Google user's address signs into that
     same account. Why a code:
     - **An installed iOS PWA keeps its own cookies, apart from Safari.** A magic link tapped in
       Mail opens Safari, signs Safari in, and leaves the app on the home screen signed out. A code
       is typed into the app, so the session lands where the person is.
     - **Mail scanners open links.** Outlook "safe links" and company filters fetch every link in
       a new mail, which spends a one-time link before its owner taps it. Nothing can spend a
       code by reading it.
     - **No passwords.** They would bring hashing, resets, breach checks and a reset mail anyway,
       and a password can be phished or reused. `emailAndPassword` stays the E2E-only test door
       (→ #139).
     - **Passkeys are the next step, not this one.** `@better-auth/passkey` (a new `passkey`
       table) fits best as "add a passkey" in Settings, for someone who is already signed in.
     - **The code mail is awaited**, against the plugin's timing advice: sign-up is open, so
       every address gets a code and the timing says nothing. A mail that failed must say so on
       the login page, not vanish.
     - **A failed send answers 503 `MAIL_SEND_FAILED`, through an after-hook** (corrected
       2026-10-27, found on the test environment's first send). Awaiting was not enough: Better
       Auth runs the callback through `runInBackgroundOrAwait`, which logs a thrown error and
       answers 200, so the page said "We sent a code" for a mail mailbox.org had refused (535).
       The callback now catches the error, logs it, and marks the request's context (a
       per-request object the after-hook sees too) in a `WeakSet`. The hook turns that into the
       503, and the page says "The email couldn't be sent, so no code is on its way" and stays on
       the email step.
     - **The rate limit keys on `X-Forwarded-For`, and only when it holds one address.**
       Coolify's Traefik replaces the client's header, so it does. If a proxy chain in front
       (Cloudflare, say) ever adds a second address, Better Auth logs "Rate limiting could not
       determine a client IP" and every client shares one bucket. That fails safe against
       guessing, but anyone could use up the bucket for everyone. The fix then is
       `advanced.ipAddress.trustedProxies` in `auth.ts`. (Changed since: → #378.)
     - **The sixth digit signs in**, with no button press, so iOS's code autofill is one tap. A new
       account has no name yet; onboarding says "Welcome" and asks for one.
179. **Mail goes out over SMTP through nodemailer, as plain text** (`lib/server/mail.ts`, new
     dependency `nodemailer`). SMTP works with any provider (Brevo, Postmark, Resend, Scaleway,
     an own server), so changing provider means changing env variables, not code. Port 465 is TLS
     from the start; any other port must upgrade with STARTTLS (`requireTLS`) or nothing is sent.
     The mail is plain text: a code needs no layout, spam filters trust text most, and HTML mail
     would need colours that the design tokens can't reach. Without `SMTP_HOST` + `MAIL_FROM` a
     deploy shows Google alone, so email sign-in arrives on a server only once its mail is set
     up. Dev prints the mail to the terminal. E2E mode (and dev, if asked) appends it to a
     `MAIL_OUTBOX` file, which Playwright reads the code from. That outbox wins over SMTP, so a
     test never mails anyone, and a deploy ignores it, so sign-in codes are never written to disk.
180. **Recurring expenses stop when someone in them leaves** (`services/household.ts`
     `departMember`, SPEC §11.13). A series stores ledger people, not memberships, so before this
     it kept logging a leaver's share, or their payments, every month. The balance grew for
     someone who wasn't there to see it or settle it, and nobody was told. Leaving or removal now
     stops every running series the member pays or shares in, in the departure's own transaction,
     and both confirms name them ("Rent and Netflix will stop repeating."; up to three by name, past
     that two and a count). **Stop, not re-split**: a `%` or `amounts` template can't drop a person and still add
     up, and an `equal` one quietly raising everyone else's share is a change nobody agreed to.
     The household restarts a series with the right people in one save. Rejoining doesn't restart
     them.
181. **The sign-in code is six boxes over one input, and the button asks for a "sign-in code"**
     (`ui/CodeInput`, `routes/login`, asked for by Lukas 2026-10-27). Boxes make clear how many
     digits are coming and where the next one goes. One real input under them, not six inputs:
     six fields break iOS's "from Mail" code autofill (it fills only the first) and pasting the
     whole code, and a screen reader would announce six unlabelled fields. The input has no
     `maxlength`, because that would cut a pasted "123 456" to "123 45" before the component
     strips the space. "Email me a code" became **"Get a sign-in code"** / **"Anmeldecode
     anfordern"**. The old label didn't say what the code was for. "Anmelde-" matches the app's
     "Anmelden" over "Login-". The resend link reads "Didn't get the code? Send again", as in the
     reference Lukas sent, and a resend says the old code no longer works.
182. **A sign-in code works for 10 minutes, not 5** (`SIGN_IN_CODE_MINUTES`, `lib/server/mail.ts`,
     asked for by Lukas 2026-10-27). Five was Better Auth's default; ten is what most apps give,
     and it leaves room for a mail that arrives late or a phone that was in a pocket. Guessing
     gets no easier: three wrong tries kill a code, so a code allows three guesses whether it
     lives five minutes or ten, and asking for a new one replaces it.
183. **One sign-in code per address per minute, five per hour, and "Send again" counts down**
     (`lib/server/send-limit.ts`, the before-hook in `auth.ts`, `routes/login`, asked for by Lukas
     2026-10-27). The plugin's limit counts per IP, so someone with many IPs could fill one inbox
     with codes. Each one goes out through the household's own mail account (mailbox.org), which
     may throttle or block an account that suddenly sends hundreds. The limit counts per
     recipient, so it holds whoever asks. Smaller calls:
     - **In memory, not a table.** One process, a one-hour window. A restart forgets it, which at
       worst allows one extra hour's worth.
     - **Refused before the plugin runs**, as 429 `CODE_COOLDOWN` or `CODE_HOURLY_LIMIT` with
       `retryAfter` seconds. A refused request creates no code and replaces none, so it can't
       spend the code someone is about to type. The answer doesn't depend on whether the address
       has an account.
     - **A mail that never left doesn't count** (the after-hook forgets it). Otherwise a wrong
       SMTP password would also lock the address for a minute.
     - **The countdown starts from the server's own number** (`codeCooldownSeconds` in the page
       data, `retryAfter` on a refusal), so the page and the server can't disagree. E2E mode may
       shorten it (`SIGN_IN_CODE_COOLDOWN_SECONDS`); a deploy can't.
     - **No Turnstile yet.** Cloudflare's captcha would stop bots outright, and Better Auth's
       `captcha` plugin supports it. But it puts a third-party script on the login page and adds
       friction for a household of a few people. Add it if the logs ever show real abuse.
184. **Playwright runs on a fixed clock: Wednesday 18 June 2036, 14:00 Vienna**
     (`playwright.config.ts`, `scripts/fixed-clock.ts`, `$lib/fixed-clock`, `hooks.server.ts`).
     The real date kept leaking into the screenshots. First it was a greeting (#144), then a
     holiday banner (#153), then the bought items (#155). On 2026-10-28 it was a weekday's
     width under a mask and which of two seeded chores was "done last", which depends on the
     hour CI runs. Each fix covered one symptom, and every PR failed until the next one landed.
     So the clock is fixed for the whole run instead: one `Date` shift, preloaded into every
     Node process and injected into the browser by the server in E2E mode. It still ticks,
     and one anchor keeps it shared. The calendar masks are gone, and the week plan and the
     three history screens, excused until now as "the body is the calendar", have
     screenshots. **A ticking shift, not a frozen clock**: sessions, the sign-in cooldown and
     cook timers need time to pass. **A preload, not Playwright's `page.clock`**: the server
     renders most dates, and the seed stamps them. **2036**: the browser's cookie jar keeps
     the real clock, and a session expiring "in the past" would be dropped.
185. **Full-screen pages fill the viewport with `min-height: 100%`, not `100dvh`**
     (`shell/Screen.svelte`, `html, body { height: 100% }` in `app.css`). In the installed PWA on
     a Pixel 9a, `100dvh` counted the status bar the page doesn't get, so the onboarding chooser
     ran a status bar too tall and Continue sat half below the screen. A percentage of the real
     page height can't disagree with it. The chooser also gained **"Signed in as {email} · Use
     another account"** under Continue (SPEC §1.2): a member never reaches it, so whoever lives
     in a household and lands there signed in with the wrong account, and the way back is signing
     out, not "Join".

186. **`db:seed --full-house` fills the household to one member per colour, opt-in** (`scripts/seed.ts`).
     The household's real ceiling is the member palette: joining refuses a colour someone has
     (`color-taken`), and there are five. The flag adds a stub member per free colour (Jakob,
     Mira, Theo after Elisabeth), each with a ledger person and one task done at different
     points, so avatar stacks, the leaderboard and the expense split can be looked at at their
     widest. Off by default because every e2e journey and screenshot is taken of the two-person
     household; turning it on there would move every baseline. The seed's ledger people now take
     each member's own colour instead of a hardcoded sage/terracotta pair.

187. **All activity filters by who paid, not who is involved; time is a filter, grouping
     follows it** (SPEC §11.12, `utils/expense-history.ts`, `filterHistory`). "Only mine" and
     "Person" both meant "paid by or in the split", which in a two-person household is nearly
     every row — neither changed anything. One **Paid by** filter (Any · You · each member)
     replaces both; "who's in the split" was dropped rather than hidden. **Payments** moved into
     the category list as "Payments only": a settle-up has no category, so the two never
     combined. A **Time** filter (presets plus picked dates) replaces a week/month grouping
     toggle: a month or less groups by day, longer by month, and only "All time" pages. Chips
     name their value and **wrap** instead of scrolling — the scroller clipped the focus ring
     and only the `<select>`'s text opened the picker. Each chip's sheet **applies on tap**
     (no "Show N" step, which would have needed a count per option before applying); All
     filters applies each pick too and stays open, so its "Show N" is just the new count. The
     sheets need JavaScript; the search stays a plain GET form carrying the other filters.
     `BottomSheet` gained an `action` snippet that replaces the × ("Clear all").

188. **`db:seed --history` adds fourteen months of older spending, opt-in** (`scripts/seed.ts`).
     Weekly shops, the first-of-the-month rent and internet, Strom mid-month, evenings out, two
     trips and a settle-up on the 28th, from both people, with amounts varied by a fixed rule so
     a re-run writes nothing new. Off by default for the same reason as `--full-house` (#186):
     every e2e journey and screenshot reads the one-week ledger.

189. **A recurring expense repeats every N weeks, months or years**
     (`expense_recurrences.interval`, migration 0020, SPEC §11.9). Weekly/monthly/yearly were the
     only choices, so quarterly bills and every-second-month ones couldn't be a series. Modelled
     on a chore's repeat (`tasks.recurInterval`): quick choices — Weekly, Monthly, **Quarterly**
     (3 months, the common bill cadence), Yearly — plus **Custom…**, which opens the same
     stepper + unit pair as the task sheet, capped at 99 like chores. No day unit: nothing in a
     household's bills repeats daily. Existing rows default to 1. The interval is part of what
     "moves" a series, so changing it re-anchors on the next date. Labels count ("Every 2
     months") except the every-one cadences and the quarter, which get their own word. The row
     posts `repeat`/`unit` plus `interval`; `utils/expenses` `readRepeat` validates both.

190. **Recurring adds with a FAB and the empty state's button, not a header button**
     (`/expenses/recurring`). The screen was empty with no way to start a series. Every other
     "add" in the app — the Expenses tab, Recipes — is the empty state's button, then a FAB once
     there is a list; a header button here would be the one exception. Both open the existing
     add sheet [9b] with Repeats on Monthly (the bills this screen is for are mostly monthly) and
     post to the shared `save` action, so a series still starts as its first expense. The tab
     gets no bottom "Recurring" row beside All activity: [9a-owe] keeps Recurring in the •••
     menu with its count, and the bottom row continues the Recent list it sits under.

191. **All activity's categories are ticked, any number at once; Payments is one of them**
     (SPEC §11.12, `utils/expense-history` `HISTORY_CATEGORIES`). "Groceries and eating out" is
     a real question about food spending, and one category at a time made it two visits. The
     filter is a set: a row shows when its category is ticked, a settle-up when **Payments** is
     — so "Payments only" (#187) became an ordinary row, and "Rent & bills + Payments" works
     too. `?category=` repeats in the URL. Category's sheet is checkboxes and stays open with
     "Show N" (a tick can't close it, there may be another); Time and Paid by stay single-pick
     and close on tap — Paid by is one person, and two payers in a household of two is "Any".
     The chip says "Groceries +2" rather than a count, so the one most likely meant stays
     readable. Ticking every category is kept as ticked, not folded into "All", so the last
     tick doesn't visibly undo itself.

192. **History pages by rows, not by month; picked dates stay in the sheet they're picked in**
     (`filterHistory`, `HISTORY_PAGE`). Paging "All time" a month at a time (#187, copied from
     the task history #76) made a filtered list — fifteen payments over a year — one row a
     page. Now anything grouped by month shows whole months until at least 50 rows are on
     screen; "Show N more" adds the next 50, also ending on a whole month, so a month's total is
     never of half a month. `?from=` still names the oldest month shown, so a reload or a link
     keeps the page. A month or less (grouped by day) is never paged; a month is short enough.
     And "Pick dates" is now a radio in the Time sheet (the old row was a toggle that left the
     previous preset looking selected), and opens its fields in place in All filters instead of
     closing it for the Time sheet — the other two filters stay in view, and each date applies
     as it is set, like every other pick there.

193. **The category filter shows each category's list icon; Payments gets the arrows**
     (`/expenses/history`, `CategoryIcon`). As a plain word among the categories, "Payments"
     read as a ninth category nobody had used. Giving only it an icon would single it out, so
     every row and chip wears the glyph its entries have in the list: the category's well in the
     Category sheet (32, beside the Paid by sheet's 32 avatars) and the bare glyph on All
     filters' chips, like the add sheet's category chips [9b]. Payments gets the sage arrows
     disc, and "All categories" a neutral grid, matching "Any payer"'s people icon.

194. **Recurring's add is the tab's own, Repeats on "Never"** (`/expenses/recurring`; amends
     #190). #190 opened the add sheet with Repeats preset to Monthly under "New recurring
     expense". Lukas: a preset someone doesn't notice makes a series nobody asked for, and
     every month adds another expense until someone finds it. A forgotten repeat is far worse
     than a repeat picked by hand, so the screen offers the same "Add expense" as the tab, with
     the same sheet and no preset; the empty state's copy says to pick how often it repeats.
     The FAB and empty-state button stay where #190 put them. `ExpenseSheet` lost its
     `repeating` prop, which had no other caller.

195. **The balance card says it as a sentence, and can send a nudge** (`BalanceCard`,
     `reminderNotices`, `?/remind`; amends #167, #176) [10a]. "You're owed €24.50" above a list
     of "Elisabeth → you" arrows was two readings of one answer. Now the card says it once —
     "Elisabeth owes you €24.50", "Elisabeth and Marco owe you €41.30", from four on "Four
     people owe you €81.30" (naming five people doesn't read) — with one row per person once
     there are several, the two largest only from four. The card is plain; the amount carries
     the colour. Mark as paid / Paid open the settle-up sheet prefilled rather than recording
     at once: the same road as Settle, and a partial payment stays one edit away. Payments
     between the others are a quiet line under the sentence, still tappable, since this card
     is the only door to recording a payment. **Remind** is new, and goes against #176's "no
     nagging" only in letter: the app still never nudges on its own; a person taps it. It is
     kept gentle by construction — one push tag per sender, so a second tap replaces the first
     nudge on a lock screen without buzzing, the debtor's own notification setting is
     respected, and the amount is recounted on the server, not taken from the card. There is
     no rate limit stored: the tag already keeps it to one notification. "Reminded" is only
     said of someone with the setting on **and** a subscribed device; anyone else gets "hasn't
     turned on expense notifications" rather than a claim nobody can keep. When nobody owes
     the sender any more (paid on another phone), the server says so and the card redraws
     instead of blaming anyone's settings.

196. **The add sheet opens on a sentence: "You ⌄ paid €42.10 for what?"** (`ExpenseSentence`)
     [10b]. The big centred amount and a separate "What for?" field read as a form; the sentence
     reads as what happened. Who paid moved into it as a picker (a real `<select>`, so a phone
     opens its own list), which replaces the Paid by chips — two places to pick one person
     would disagree. The words are a list of parts with the fields between them per language,
     because German puts the verb last ("Du hast € 42,10 für was? bezahlt"). Each field keeps
     its plain accessible name (Paid by, Amount, What for?). `AmountField` stays for the
     settle-up sheet [9d].

197. **Remind is a button with a bell; "Show N more" a quiet grey link** (`BalanceCard`; amends
     #195) [10a · 4]. In the frame both were centred sage text one under the other, and on a
     phone they read as one control. Lukas: separate them. "Show N more" stays a text toggle,
     in `--text-4`; Remind everyone is a full-width soft-sage pill with a bell, 14px below it,
     and the single Remind wears the same bell.

198. **Settle up shows two names, not two walls of chips** (`SettleSheet`; amends the [9d]
     frame). Opened from the card, the sheet already knows the answer, but it showed every
     person twice as chips, a small arrow, a 46px amount and a footnote. Lukas: too much happens.
     Now From → To is two stacked rows (side by side cut long names short), each an avatar and
     a name that is a real `<select>` for the rarer payment the card didn't suggest, in its own box,
     joined by a dotted arrow down their left (Lukas's sketch, after three swap-button
     variants). The swap button is gone: the sheet always opens with the pair filled in, so
     swapping had no case the two pickers don't already cover. The reader is "Lukas (du)", not "Du": "Von Du" / "An Du" are wrong,
     the right cases differ per slot (mir / mich), and the name plus marker fits both. The amount shrinks to the add
     sentence's scale (`AmountField` 46 → 32px, now only used here). The date is the ordinary
     `DateField` with a Today shortcut, as in the task sheet, instead of the add sheet's
     "Date · Today" row. The "This only records it" note is gone: the tab's whole premise says
     it already. Copy: "Nobody in your household has expense notifications turned on" (was
     "Nobody here").

199. **Expenses polish: one-size menu icons, the series count in brackets, Settle up on every
     row, the currency mark where the reader writes it** (Lukas, 2026-10-30). The ••• menu's
     icons were 16px and the settings one shrank further when "Einstellungen für Ausgaben" wrapped
     (a flex child without `flex-shrink: 0`); all three are 20px and never shrink, and the menu
     is as wide as its longest label. The series count was a lone grey number at the far edge;
     it is now part of the label, "Recurring (2)" / "Wiederkehrend (2)" (`menu.recurring(count)`).
     The rows of a multi-person balance card said **Paid** when owed and **Settle** when owing;
     both now say **Settle up**, German **Begleichen** (was "Bezahlt" / "Ausgleichen"), so the
     button names the intent whichever way the money goes. The one-person card keeps **Mark as
     paid**. Lukas asked whether the euro belongs after the number: in Germany yes ("12,50 €"),
     but the app formats German as de-AT, where it leads with a space ("€ 12,50") — and every
     amount in the app already reads that way. So the fields follow the locale
     (`currencyAfter`, from `Intl` itself) and gain the missing space (0.2em in the sentence).

200. **Nothing you type into renders under 16px** (convention test `input-size`). Below 16px
     Safari on an iPhone zooms the page when the field takes focus and leaves it zoomed. Search,
     the recipe textareas, the import paste box, the AI key note and the step-ingredient share
     field were at 14–14.5 × `--fs` = 15.4–16px; all are 15 (16.5px). The test multiplies by
     the live `--fs`, so lowering the scale can't sneak a field back under. Asked whether the
     app should go to 18px: no — body text renders at 16.5px and form rows at 16px, which is
     where iOS (17pt) and Material (16sp) put body text; the honest lever for "a bit small" is
     `--fs` itself (#125), not per-screen bumps, which would make one sheet disagree with the
     next.
201. **Type follows the reader's text size: a rem scale of named steps, `--fs-12` … `--fs-56`**
     (→ `src/app.css` "The type scale", DESIGN-SYSTEM "Type scale"; replaces #125's
     `calc(<mockup px> * var(--fs))`). Everything was px, so a phone set to large text — or to
     Dynamic Type — changed nothing in the app, installed or not. Every `font-size` is now a
     step whose name is its size in px at the default setting and whose value is built on `rem`:
     `--fs-17: clamp(16px, calc(17 * var(--fs-px)), 34px)`, with `--fs-px: calc(1rem / 16)`.

     - **The mockup numbers go.** They were the reason #125 kept px; in practice nobody looked
       them up, and 30 distinct sizes (12.5, 13.5, 14.5 …) had piled up. Each became the next whole step at or above what it rendered at under `--fs: 1.1` (13 × 1.1 = 14.3 → 15; titles and display numbers the nearest step, 30 × 1.1 = 33 → 32), so
       at the default setting the app looks as it did, a hair larger at the small end — body
       text 17px, meta 14–15, micro-labels 13. A new screen maps the design's px to the nearest
       step up; the 1.1 is baked in, there is no global multiplier until one is needed (an
       in-app text-size setting would be one variable here).
     - **Opting in, per platform.** Chrome and Edge on Android (146+) scale `rem` with the
       system setting once `<meta name="text-scale" content="scale">` is in the head (it had been
       in `app.html` since scaffolding, inert while everything was px) and nothing sets a
       `font-size` on `html`. Safari on iPhone/iPad only does it through
       `html { font: -apple-system-body }`, which is 17px at the default Dynamic Type size, not
       16 — so inside `@supports (font: -apple-system-body) and (-webkit-touch-callout: default)`
       (iOS, not a Mac) `--fs-px` divides by 17 and a default iPhone draws what every other
       browser draws. Firefox on Android already scaled px. Not verified on a real iPhone or
       Android phone, installed or not — the walk was Chromium with the root set to 200%.
     - **Limits.** A step grows to twice itself (WCAG 1.4.4) but never past 48px unless it
       starts there, so the cook timer (56) stays put and a page title stops at 48 instead of 64. Steps from 16 up never render under 16px for a reader who chose smaller text — the
       size iOS zooms the page under when a field takes focus, which is what lets
       `input-size` (#200) just ask for a step ≥ 16. Text in a box that can't grow — the tab bar's badge (16px dot), the tab label, a four-way segmented control, the week strip's seven columns, the podium's numerals, the recipe editor's Cancel · title · Save bar — stops lower with `min(var(--fs-N), <px>)`, the
       way native tab bars and segmented controls don't follow the system size at all.
     - **Paddings and icons stay px** (as #125): text grows inside the layout. What broke at 200% and was fixed rather than capped: the page header and the two section heads beside a count or link (now wrap), an
       expense row (the share drops under the words), the week plan's weekday column (width in
       `em`), the date field and settings rows (value drops under the label, chevron with it),
       "(you)" splitting at its bracket, and the recipe grid (one column once a column would be
       under 7em). Headings take `overflow-wrap: anywhere`, so one German word wider than the line ("Rezeptsammlung" at 44px) breaks instead of running off the screen. `tests/visual/text-size.spec.ts` opens every screen at 200% — the ones a URL reaches in German too, which found three of these — and fails on a body that didn't double, a sideways scroll, or one-line text cut off without an ellipsis.
     - **Not `env(preferred-text-scale)`**, which would have let the px stay: an explainer, not
       shipped anywhere we could confirm, and Chrome's own guidance warns it double-scales
       alongside the meta tag. **Not literal rem in each component** (`0.875rem`): the named
       steps are the same thing with the rounding done once and the caps attached.

202. **One date field look: the settle sheet's date is the history filter's** (`SettleSheet`;
     amends #198, Lukas 2026-10-30). Both already used `DateField`, but settle up added the
     caption ("Today · Oct 30") and a Today chip under it, so the two read as different
     controls. Kept the plainer one: the field shows the date itself, so the caption only said
     it twice, and the sheet already opens on today (an edit opens on the payment's own date),
     so the shortcut had nothing to do. The task sheet's [3b] caption stays — "Tomorrow" says
     something a due date's digits don't.

203. **Expenses review fixes** (Lukas 2026-10-30, after a full review of the tab; PR on
     `fix/expenses-review`).
     - **Each split mode keeps its own fields** (`switchDraftMode` in `split-draft.ts`). One
       record of typed text was shared by all four modes, so 50 / 50 by % became €50 each in
       Amounts ("€70.00 too much" on €30). A mode now remembers what was typed in it for as long
       as the sheet is open; one opened for the first time starts as before (Amounts on the
       money each row shows, % evenly, Shares on 1).
     - **The default split is saved the way the link saves it.** Settings' Done posted the raw
       mode, so "Equally" with someone unticked was stored as equal-between-everyone; it now
       posts the same `shares` default the split sheet's link already did (#173).
     - **One mark with three digits after it is refused** (`parseAmount`). `12,345` was
       €12 345 in both languages — a German who types three decimals got a thousandfold amount.
       It is now ambiguous, so it is refused; `1.234,50`, `1,234.50` and `1.000.000` still read
       as thousands. A group that can't start a number (`0,005`, `01.234`) is refused too.
     - **No date before 2000, and no series starting more than a year back**
       (`EXPENSE_DATE_MIN`, `SERIES_START_MAX_YEARS`). "2002" for "2026" with Repeats on was
       1 250 expenses and 1 250 pushes at the next 06:00. A year is still enough to log a
       contract that began last spring; the sweep catches up the rest.
     - **Catching up announces once per series**: the sweep pushes the newest occurrence it
       logged, so a week of downtime is one buzz, not seven.
     - **A former member can't be in a series** (`checkSeriesPeople`, new or edited). They are
       still pickable while they have a balance, and a series charging them would run with
       nobody left whose leaving stops it (#180). A one-off expense may still name them.
     - **Leaving clears the leaver's default weight**: a `percent` default goes back to equal
       (without them it no longer adds up), a `shares` one just loses their shares. Weights of
       people who have left are never read as part of the default.
     - **Editing a settle-up tells its recipient** when the money changed — who paid, who got
       it, or how much — with the same "paid you" push; a corrected date tells nobody.
     - **Screens**: a payment row's title wraps instead of cutting off its amount; All activity
       grouped by month puts the day on each expense row ("Lukas paid €42.10 · Oct 28"); the add
       sheet's split summary takes two lines before it cuts; German search placeholder shortened
       to fit 375px; settling with yourself says "Pick two different people."; a cleared date
       no longer crashes the add sheet (Save waits for a day); a delete that finds the row
       already gone says so; Remind can't be sent twice while the first is on its way.
204. **Sheets ride above the keyboard; the currency lock is one short line; copy has no em
     dashes** (Lukas 2026-10-31, from a phone screenshot of the add-expense sheet).
     - **BottomSheet follows `visualViewport`.** Android Chrome and iOS Safari both open the
       keyboard over the page and only shrink the visual viewport, so a bottom-pinned sheet
       put its own fields under the keys. While a sheet is open its `<dialog>` takes the visual
       viewport's top and height (`--viewport-top`, `--viewport-height`), the panel's cap went
       from `92dvh` to 92% of that, and a focused field is scrolled back into view when it
       shrinks. Not `interactive-widget=resizes-content` in the viewport meta: Safari ignores
       it, and it would lift the tab bar over the keyboard on every screen.
     - **Currency lock**: "Can't be changed once expenses are added." The why stays in SPEC
       §11.10 and #170; the settings row only needs the fact.
     - **No em dashes in what a reader sees.** Every `—` in `en.ts`/`de.ts` became a full
       stop, comma, colon or brackets, and so did the prose en dashes in German; number ranges
       and scores keep their `–`. Empty-value marks (Stepper, an ingredient without an amount)
       are a short `-`. Comments, server logs, the AI prompt and the dev kit keep theirs: nobody
       in the household reads them. A convention test fails on a new one in the catalogs.
205. **The sheet handle drags** (Lukas 2026-10-31: "the handle says I can swipe it"). A handle
     that does nothing promises a gesture it doesn't keep; removing it would leave sheets that
     don't read as sheets (and break the design). So `BottomSheet`'s handle and title row are
     a grip: the panel follows the finger down and the scrim fades with it; letting go past a
     third of the panel's height, or after a downward flick (>0.5 px/ms over the last 100 ms,
     past 24px), slides it out and closes. Anything shorter springs back with a small
     overshoot. Pulling up stretches the panel from the bottom with growing resistance (at most
     28px) and bounces back: sheets are already as tall as their content, so there is no
     bigger detent to open to. Only the grip starts a drag, never the body, so scrolling a long
     sheet, selecting text or swiping chips stays what it was; buttons in the header stay
     buttons. A drag-close discards a half-filled form exactly like the scrim and the × already
     do. Reduced motion: no stretch, no slide or bounce, the close is immediate.
206. **Swipe the week on the Cooking tab** (issue #84, plan 32). A sideways swipe over the week
     (the switch, the strip and the meal card) pages between this week and next, the same
     navigation the switch's links make, URL and all (→ #99); the switch stays. Leftwards
     goes on to next week, rightwards comes back, past either end nothing happens. The
     calls, made by the build agent: **a plain switch, no slide-in** (the page swaps as a tap
     on the switch does; an animated carousel would need both weeks rendered at once); **the
     week only, not the library** below it, which is about recipes; a touch starting within
     24px of either screen edge is left to the system's back gesture; touch and pen only, so a
     mouse drag still selects text; 60px sideways and at least twice the vertical travel, so a
     drifting scroll never pages; the area gets `touch-action: pan-y pinch-zoom` so the
     browser keeps scrolling and zoom and hands sideways travel over; a swipe that lifts over
     a meal row eats the click so paging never also opens a sheet. **Only Cooking for now**:
     `lib/swipe.ts` is generic, but Tasks and the others get it when someone asks.
207. **Swipe the view on the Tasks tab** (issue #87, plan 33). Tasks gets the gesture #206
     gave Cooking, because the report asked for "the same behaviour" on both tabs: a sideways
     swipe presses the To do / History switch, leftwards to History, rightwards back, nothing
     past either end, with every threshold of `lib/swipe.ts` unchanged. The calls, made by the
     build agent: **still a plain switch, no slide** — the report says "swipe animation", but
     Cooking has none (#206), and matching it is what was asked; a slide on both tabs would be
     its own change. **The swipe area is the switch and everything under it** on both views
     (banners, list, summary link; the two History cards), not the FAB or the sheets, which
     float above the page. **No History without the switch**: a brand-new household sees
     [7f] with no switch, so swiping left there does nothing. The All-completed feed one level
     down (`/tasks/history/all`) keeps its month paging and gets no swipe. The touch helper
     the e2e tests drive moves to `tests/e2e/touch.ts`, shared by both tabs.
208. **One swipe component, and the Tasks swipe reaches the tab bar** (follow-up to #206/#207).
     The three pages each worked out their neighbour in their own way (Cooking compared week
     offsets, To do and History hard-coded `view[1]` and `view[0]`), so the paging moved into
     **`ui/SwipeViews`**: it takes the switch's own options and value and follows the next or
     previous option's link (`neighbour` in `lib/swipe.ts`). And on a phone the swipe area
     ended where the content did: History's two cards stop about three quarters down the
     screen, a short to-do list sooner, and a swipe below them did nothing. `fill` stretches
     the area to the tab bar; the app shell becomes a flex column only on a page that asks
     (`:has([data-swipe-fill])`), so no other screen's flow changes. Cooking stays unfilled,
     its library below isn't about weeks.

209. **Versions: SemVer in `package.json`, raised by each PR, tagged by the merge into `main`**
     (→ `scripts/check-version.ts`, `.github/workflows/tag-release.yml`, TESTING.md "Versions").
     The version used to be a Coolify build variable nobody set, so every deploy said the
     Dockerfile's fallback `0.0.1`. Now `package.json` is the one source: the app bundles it
     (`server/version.ts`; #137's commit half is unchanged, its `APP_VERSION` survives only as
     the test suites' override so the Settings screenshot doesn't change with every release).
     **`0.x` while in pre-production, `1.0.0` by hand when the MVP is done.** Considered and
     not taken: _release-please_ and _semantic-release_ derive the bump from Conventional Commit
     prefixes, which this repo doesn't write; _changesets_ and release-please both have a bot
     open a "Version PR", and a PR opened with `GITHUB_TOKEN` starts no CI, which branch
     protection then never lets merge — it would need a PAT or a GitHub App of our own. So the
     agent that made the change, who knows whether it was a fix or a feature, writes the bump
     into its own PR, measured against the last tag so concurrent PRs agree; CI holds the floor
     (app code changed ⇒ exactly one step above the tag). The merge into `main` tags it and
     publishes a GitHub Release with GitHub's generated PR list, a pre-release below 1.0; no
     bot ever commits. The release PR's title names the version, so a wrong judgement shows
     before it ships. The first release under this is `v0.1.0`; until a tag exists the check
     only verifies the shape.

210. **No per-PR preview deployments for prototypes** (plan 27, Lukas's call 2026-11-01). Coolify
     could deploy each prototype PR to its own host, but Google sign-in doesn't accept per-PR
     hosts, so every preview would have needed `E2E_MODE` password sign-in on a deployed host —
     the one thing #139 says never to do, held back only by a host-pattern boot guard. Not worth
     it for how rarely it would be used: larger ideas Lukas works out himself in a desk session,
     and small ones arrive as proposal PRs. An idea that has to be tried rather than read goes
     through `dev` and the test environment like any other change and is reverted if rejected.
     `E2E_MODE` stays off every deployed instance.

211. **Rebrand to Haushaltsheld, with a raccoon mascot** (Lukas's call 2026-11-01). Every
     user-facing "Choreganized" — copy in both catalogs, the manifest, `app.html`, the service
     worker's notifications and offline page, mail, issue templates, docs — now says
     Haushaltsheld; the login wordmark splits "Haushalts" + accent "held". Kept on purpose,
     because changing them breaks something that exists: the database file `choreganized.db`
     (the Docker volume, Litestream's replica path `choreganized/…` and every restore runbook
     point at it), the `<!-- choreganized:{id} -->` feedback marker (retries search existing
     issues for it), the `choreganized.*` localStorage keys (renaming re-shows dismissed
     prompts), the seed's `seed.choreganized.local` emails (re-seeding an existing DB would
     duplicate members) and the GitHub repo slug, until the repo itself is renamed. The house
     logo mark is gone: `scripts/icons.ts` now builds every icon from the raccoon pack in
     `design/Haushaltsheld_Mascot_Assets/` (maskable icon = the transparent head at 80% so its
     ears clear the safe circle; badge = the head's silhouette; PNG favicons instead of an SVG
     one, since the art is raster) and writes the screen mascots as trimmed WebP (~25 KB each,
     3× their 88px display height) to `src/lib/assets/mascot/`. Each tab's `PageHeader` shows
     its raccoon left of the title — 88px, big enough to read at arm's length — and moves the
     caption under the title so the line still fits at 390px and at 200% text. Home gets its
     own mascot treatment separately. The tagline "Every chore, organized" stays for now.

212. **A live line under every mascot header, bottom-aligned** (Lukas's call 2026-11-01). Bottom
     alignment only looked right with a caption, and only Shopping and Cooking had one, so every
     tab now gets one short status line — data when there is some, a plain sentence when there
     isn't, no emoji: Shopping keeps "{x} of {y} done" ("Nothing on the list" when empty);
     Cooking shows today's meals ("Today: Lasagne" · "2 meals today" · "Nothing planned today"),
     replacing the month label the date strip already made redundant (`MealWeek.monthLabel` is
     gone); Tasks shows what's due ("3 overdue · 2 today"), counted from `getTaskList`'s own
     sections via `countDue`, read once in `tasks/+layout.server.ts` so History's header says the
     same; Expenses shows this month's spending (`spentThisMonth`, settle-ups excluded) rather
     than the balance, which the card right below already shows. Fixed taglines were rejected
     (read once, then noise, and Shopping would lose its count), and so were rotating or
     time-of-day lines (only Cooking has a natural time hook, and both languages would need a
     pool of quips). The mascot's warmth lives in the empty-state sentences instead.

213. **Home's raccoon sits on the first card, and follows the next chore** (Lukas's call
     2026-11-01). One raccoon, always in the same place: its upper body right of the greeting, the
     flat-cut waist tucked 2px behind the first card so it reads as sitting on it; the header
     grows to 180px for it and the greeting stands on the same line. With a next-chore card
     (always the first card when there is one) it is the reminder pose made for that edge
     (`design/Haushaltsheld_2_TopCard_Reminder_Raccoons/`): a bell while the chore is coming up
     or due today, an alarm clock once it's overdue. Without one it is greeting pose A or B,
     chosen by the household's date (A on even days), not at random: the same all day, no
     hydration mismatch, and deterministic screenshots. The next-chore card itself is
     unchanged. Tried and dropped on the way: a standing raccoon floated inside the card, then
     standing beside a narrowed card (which needed a rearranged card and had to hide at 125%
     text); the full-height reminder poses in `design/Haushaltsheld_4_Reminder_Raccoons/` stay
     there unused.

214. **Home's avatars move under the greeting, in a pill** (Lukas's mock 2026-11-01). The
     top-right corner held the avatar stack and left the raccoon squeezed beneath it; now the
     greeting, then the household's faces (28px, rings cut from `--card`) in a card-surface
     pill with a chevron, all on the left, and the raccoon (136px) has the whole right side
     down to the first card. The pill reads as the button it always was (→ #57: the faces are
     the door to Settings); its accessible name is unchanged.

215. **Raccoon masters live in `artwork/raccoon/`, only the ones used, and ship as AVIF**
     (Lukas's call 2026-11-01). `design/` is mockups; the asset packs that were dropped there
     (three folders, ~21 MB, most of it poses and references the app doesn't show) moved out of
     the repo, and the eleven masters the app does use went to `artwork/raccoon/`, renamed after
     what they are, trimmed and losslessly recompressed (8.7 → 3.4 MB of git history). Never
     shipped: `.dockerignore` keeps them out of the image, and `npm run icons` is the only thing
     that reads them. Outputs: the mascots as AVIF at quality 60 (10–25 KB each, half of WebP,
     no visible difference at 3× display size) — one format rather than a `<picture>` with a
     WebP fallback, since the service worker precaches every built asset and would download
     both; AVIF needs Safari 16+, and the art is decorative, so an older browser loses nothing
     it needs. The icons became 256-colour palette PNGs (the 512px pair from 324 KB to ~100
     KB), again because the service worker precaches them. The script writes
     `src/lib/assets/mascot/index.ts` with every file's pixel size, and `ui/Mascot` renders
     from it with both `width` and `height` set, so a title beside a raccoon no longer jumps
     sideways when the image arrives; it also clears files that left the list, so a stray
     never ships.

216. **Home's raccoon knows the day** (Lukas's call 2026-11-02). Seven more poses
     (`design/More_Racoons/`, moved to `artwork/raccoon/` and the folder removed, like #215 — trimmed and stored as
     256-colour palette PNGs like the masters already there, 2 MB → ~0.5 MB each):
     birthday, Christmas, New Year, Easter, Halloween, Valentine's Day, sleeping. One pure
     function, `lib/utils/raccoon.ts`, picks the pose; first match wins: **your birthday →
     special day → the reminder pose → asleep 22:00–05:00 → welcome A/B**. A special day beats
     the reminder (Lukas's pick) because the card under the raccoon still names the chore, and
     the raccoon is the only thing on the screen that can say what day it is; the reminder
     beats bedtime because a late chore is still late at 23:00. Days: Christmas is the 24th
     and 25th as Lukas named them (not Stefanitag); New Year is the 31st and the 1st; Easter is
     Sunday and Monday, from `utils/holidays.ts`'s `easterSunday`. The server picks it in
     `services/home.ts` from the same `hourIn` reading the greeting uses, so "Good evening" and
     the sleeping pose can't disagree at 22:00 and the browser renders what the server did.
     Your **birthday** is a new optional `members.birthday`, `MM-DD`: day and month only
     (Lukas's pick), so no age is stored. It is edited in the profile sheet as two selects
     (days follow the month; "–" in both clears it; one without the other is refused, with the
     reason under the field), shown as a row under Account, and never sent to housemates
     (`listMembers` doesn't select it). 29 February counts on the 28th in other years. The
     poses are AVIF at 3× 136px (20–26 KB each). The service worker precaches all of them
     (~150 KB more on install). Leaving the seasonal ones out of the precache would save that,
     but then they'd be missing offline on exactly the day they show.

217. **Settings has two raccoons, perched like Home's** (Lukas's call 2026-11-02). A raccoon
     with a wrench sits on the profile card's top edge at the right (120px); one with a bundle
     on a stick sits on the sign-out / leave group (104px) — the way out. Both stand in a box
     as tall as they are, positioned 2px past its bottom, and the card after them is lifted
     above so the flat-cut waist reads as sitting on the card (the technique of #213). The
     SubHeader gets right padding as wide as the raccoon, so at 200% text "Einstellungen"
     wraps beside it instead of running under it.
218. **Perched raccoons are cut flat, and a test says so** (Lukas's report 2026-11-02). The
     nine poses of #216/#217 came with round bellies, so on a card's straight edge they looked
     propped on a curve instead of sitting. Each master was cut straight 90–130px (7–11%) above
     its bottom, where the curve starts, rather than regenerated: same art, no new prompt, and
     the raccoon comes out about 10% wider at the same height (Settings' header padding went
     104 → 116px to match). `tests/conventions/mascot-perch.test.ts` reads every perched AVIF
     and compares the width just above the cut with the width 3% higher: rounded measured
     0.43–0.68, flat 0.87 and up, the bar is 0.8. Title raccoons and `head` stand beside text,
     not on a card, and are left out — `tasks`' clipboard hangs below its cut on purpose.
219. **Home's everyday raccoon follows the season and the time of day** (Lukas's call
     2026-11-02). Nine more poses replace "welcome A on even days, B on odd" when no birthday,
     special day, chore or bedtime applies. Each pose has its own months rather than a hard
     warm/cold split: the beach and the snow only in the three hottest (Jun–Aug) and coldest
     (Dec–Feb), gardening (Apr–Oct, the sun-hat one May–Aug), fishing (May–Sep), the scarf and
     mug (Nov–Mar) and tea (Oct–Apr) reaching into the mild months, and reading, sports and both
     greetings all year — mixed in everywhere, so April and October still have six poses and the
     greeting stays familiar. Three slots a day (05:00, 11:00, 17:00) take the month's poses in
     turn from a count of days since 2000-01-01: deterministic, the same for every member and
     on server and browser, no repeat within a month. The one allowed repeat is across the night
     into a new month, with the sleeping raccoon in between; ruling it out would make every
     month depend on the one before. Pure rotation, no "tea in the evening" fitting (Lukas's
     pick). The masters came "card-ready" but still rounded; trimmed 1–4% to pass #218's test.
     ~210 KB more precache (about 23 KB a pose).
220. **New raccoons come in through `/raccoons`, one list, four seasons** (Lukas's call
     2026-11-03). Each batch so far meant hand-written image scripts and edits in three places,
     so: `artwork/raccoon/mascots.json` lists every screen raccoon (height, `perched`, and for
     Home's everyday poses `seasons` and `lookAlike`), and `npm run icons` generates the AVIFs,
     `index.ts` and an image-free `everyday.ts` from it, which `utils/raccoon` and the tests read.
     `npm run raccoons -- <folder>` checks a batch (transparent, not cut off, ≥408px tall,
     bottom flat or cuttable within a fifth — the measure in `scripts/raccoon-art.ts`, shared with
     the perch test), cuts and saves the masters and draws a contact sheet; it writes nothing if
     any file fails. `/raccoons` (`.claude/commands/raccoons.md`) does the judgment around it:
     names, seasons, look-alikes, a look at the sheet — it **decides, shows Lukas, and waits for
     his OK**, then lists, tests, documents and ships to `dev`. A saved script rather than one
     written per run, because the per-run ones broke in new ways each time (#219's crop) and the
     cut must match the test exactly. Everyday months became the four meteorological seasons
     (winter Dec–Feb … autumn Sep–Nov), multiple allowed — easier to judge than per-pose month
     windows. Shifts from #219: summer gardening and fishing lose May → fishing is now spring to
     autumn (Lukas: you fish in spring too), gardening gains March and November, snow and the
     scarf end in February, tea runs autumn and winter. The one allowed repeat moves to a
     season's first morning. A new special day or another screen still needs code; the command
     says so instead of guessing.
221. **Five more everyday raccoons** (Lukas's batch 2026-11-03, the first through `/raccoons`).
     `skiing` (winter), `tennis` (spring–autumn, Lukas's pick over spring–summer), `handball`
     (autumn–spring, the indoor season), `painting` and `phone` (all year). Tennis and handball
     strike the same pose — one arm up with racket or ball, the other paw out — so they share a
     new look-alike group, `ball-sport`, and never follow each other. Placed so neighbours differ
     in every season (skiing well away from the snow raccoon); each season now has 10–11 poses,
     so every one comes round within four days. Four came in flat, skiing lost 5px of ski tips.
     ~100 KB more precache. The season test now takes its expected poses from `mascots.json`, so a
     batch doesn't have to edit it; and the command's approval question now says what a
     look-alike group does, which it didn't the first time. Tennis is the widest pose yet (158px
     at Home's 136px), so the greeting now keeps clear of the raccoon's actual width
     (`--raccoon-width` from the file, at least the old 150px) instead of a fixed 150px.
222. **The empty "add dinner" card is filled with the page colour** (Lukas's report 2026-11-03).
     It was dashed on transparent, and in a fresh household it is Home's first card, so the
     raccoon perched on it showed its waist through. `background: var(--bg)` keeps the dashed,
     not-yet-a-card look and covers the cut like any other first card (#213).
223. **Home's raccoon can be poked away — for a moment** (Lukas's idea 2026-11-03). A hidden
     game: tap it and it squashes, the third tap is a hit (shake, red flush), it sulks slightly
     red after, and the sixth sends it down behind the card for four seconds before the same
     raccoon comes back up. A first version swapped in the season's next pose instead; Lukas
     turned that down — raccoons are meant to be discovered by coming back to the app at other
     times, not picked by tapping — so the pose stays the date's and the hour's. Three seconds of
     peace and the count resets. Component state only, nothing stored. The red is a CSS filter
     on the art (sepia + hue-rotate), not a colour token — it shifts the raccoon's own palette,
     like the art is theme-independent everywhere, and stays faint while sulking because red is
     "overdue" elsewhere in the app. It is a real button with a label, so it is reachable and
     announced, not a click on a decorative image. The pose gallery Lukas also wanted belongs to
     a developer area tied to his account, later. The drop folder for new art,
     `design/new-raccoons/`, now stays in the repo with its contents git-ignored; `/raccoons`
     empties it after an import instead of deleting it.
224. **Home places its raccoon by its body, not its picture's edge** (Lukas's report 2026-11-03).
     Right-aligned pictures put a slim pose (phone) with its body against the edge and one
     holding a prop out (tennis) well inside, so the rotation looked uneven. Now every perched
     pose carries `body` — where its body is across its width — and Home lands that point 76px in
     from the right; props reach out either side. `npm run icons` finds it: halfway between the
     two gold overall buttons (`bodyCentre` in `scripts/raccoon-art.ts`: round, solid, in the
     lower half, a level pair — candle flames and lemons don't qualify), checked by eye on all
     27 poses. Where the buttons are hidden (the sleeping raccoon's blanket, the cold one's mug)
     `mascots.json` gives `body` by hand, and the script refuses rather than guesses for a new
     one. Two limits keep it sane: a prop may run 14px into the gutter, no further, and no pose
     reaches further left than the widest always has (163px), so a pose with both arms out
     (welcome A) shifts right a little instead of squeezing the greeting. Settings' two raccoons
     are fixed poses and stay as they are.
225. **Five indoor pastimes for the everyday raccoon** (Lukas's batch 2026-11-03, through
     `/raccoons`). `call` (an old corded phone), `music` (headphones, eyes closed), `singing`
     (a microphone), `arcade` (an arcade machine) and `writing` (quill and ink pot), all year —
     none of them belongs to a season. Singing and the corded phone strike the same pose (one paw
     at the face, the other held out palm up, mouth open), so they share a new look-alike group,
     `talking`; the corded phone looks nothing like the smartphone `phone`, but sits well away
     from it anyway. Writing was judged unlike painting. Placed after tennis, reading, welcome B,
     skiing and dumbbell, so no neighbour is alike in any season; the rotation test passed as
     placed. Each season now has 15–16 poses, so a pose comes round within six days (SPEC §2 said
     three, already stale since #221). Three came in flat; music lost 10px and arcade 15px at the
     bottom, through the overalls and the cabinet's foot. Arcade is wide (141px at Home's 136px),
     the cabinet filling its right half, but narrower than tennis; `npm run icons` found all five
     bodies by their overall buttons (#224), arcade's at 0.38, so the cabinet reaches out to the
     right. +92 KB of AVIFs.
226. **Nine more everyday raccoons, four of them for winter** (Lukas's batch 2026-11-03, through
     `/raccoons`). All year: `camera`, `cards`, and `watering` (a potted houseplant: it needs
     water in winter too). `flower` spring and summer (Lukas's pick over spring alone),
     `water-pistol` summer, `knitting` autumn and winter (Lukas's pick over winter alone),
     `snowman`, `snowflake` and `skates` winter. Two look-alikes: `watering` holds the garden
     raccoon's terracotta pot, so it joins `gardening`; `knitting` wears exactly the snowball
     raccoon's blue beanie and red snowflake scarf, so the two make a new group, `snow-gear`.
     Placed so the winter outfits (snow, snowflake, cold, snowman, skiing, tea, knitting,
     skates) never come two in a row, and watering sits far from both gardening poses. Seasons
     now hold 18–23 poses, so a pose comes round within eight days, and the season test's
     one-week window became one round of the longest season, read from `mascots.json`, so the
     next batch doesn't have to touch it. `npm run icons` couldn't find three bodies: cards (the
     fanned cards hide the right button), snowman (the snowman pushes it out of level) and
     watering (the plant's leaves crowd it). Their `body` is set by hand from the button
     positions in the art: 0.50, 0.45 and 0.52. Cut: skates 50px (only the blades), cards 10px;
     the other seven came in flat. +176 KB of AVIFs.
227. **Admin mode: a verified email on a server list, switched on by seven taps** (plan 34,
     Lukas's pick 2026-11-03). Who is an admin is the deploy's (`ADMIN_EMAILS`), never a
     column a bug or a migration could set; the address must be verified (Google and the email
     code verify it; E2E mode's password sign-up doesn't, so that is trusted only in E2E mode,
     which refuses to start off localhost). A password behind the seven taps was the other idea:
     rejected because it is one shared secret anyone can guess at, where the list ties admin to
     an account Lukas already proves he owns. The taps only set a cookie (`admin_mode`,
     httpOnly, 30 days); it grants nothing alone, because every read also asks `isAdmin`, so
     a forged cookie on another account is ignored. Anyone not in admin mode, admins included, gets a **404, not a 403**, from `/admin`, and a non-admin gets one from `?/enterAdmin` too: the page and the action don't exist for anyone else, and the taps fail silently. "Leave admin mode" at
     the bottom of Settings is how out (Lukas's pick over tapping again). `services/admin.ts`
     is the one service that reads across households, scoped by its only caller's guard
     (`requireAdmin`, held by `tests/conventions/guards.test.ts`) instead of a `householdId`;
     it returns counts, dates and household names, never content. The raccoon picker
     overrides Home's pose through `?raccoon=`, which the server applies only in admin mode,
     so placement is tested exactly as it renders; the sheet is a dynamic import, fetched on an
     admin's first tap and never by anyone else.
228. **The admin page has no design frame.** Built from the settings subpage's parts: the
     `SubHeader` [6b], `Card` tiles, a CSS bar per week (sage households over terracotta
     accounts, no chart library for twelve bars), and the households as a `RowGroup` list.
     Only Lukas sees it, so it follows the house style rather than waiting for a frame.
229. **The raccoon album collects Home's raccoons only, in three tiers worked out from the pose**
     (plan 35, Lukas's picks 2026-11-03). Collectable is exactly what `homeRaccoon()` can
     return (39 today): the title, sign-in and Settings raccoons are left out because the Home
     art is the better art. Rarity is never typed in: ★ all year (every season, plus sleeping
     and the reminders), ★★ seasonal (one to three seasons), ★★★ special days (holidays and your
     birthday). A fourth "legendary" tier for raccoons earned by household feats was considered
     and dropped. The album is per member, a sighting counts once per slot, and an unmet raccoon
     is only a silhouette and a "?", with no hint (clues were too hard to write well). The card's
     header carries only the number and the stars; one chip says when you can meet it (months,
     a date or "All year"), so no fact is shown twice. The season sets the frame's hue and the
     theme only its shade; several seasons blend first to last, and spring is pink so it can't
     pass for all year's sage. Home's order stays as it is for the album: the reminder raccoon still
     comes before the everyday poses when a chore is on you (Lukas, asked the same day).
230. **The admin raccoon picker offers Home's raccoons only, kept apart by code, not by folder**
     (Lukas 2026-11-03). The section raccoons (shopping, cooking, tasks, expenses, head,
     settings, move-out) are drawn for their screens, at another quality, and never sit on
     Home's card, but the picker listed every entry of `MASCOTS`. `HOME_RACCOONS` in
     `utils/raccoon.ts` is now the list: the situations, the special days and the everyday
     poses, built from the same constants `homeRaccoon` reads. The picker shows it, and the
     server takes no other `?raccoon=`. A test runs `homeRaccoon` over every hour of two years
     and asserts it returns exactly that set. Splitting the art into two folders was weighed
     and not done: it would be a second record of the same split, one that could drift from
     the code that really picks, and it would mean changing `scripts/icons.ts`, `/raccoons`, the
     generated imports and every asset path for no behaviour.
     Plan 35's album (#229) counts the same set, so it can take `HOME_RACCOONS` as its list.
231. **The raccoon album, as built (plan 35).** Judgment calls the plan left open or that
     changed on the way:
     - **Home's `load` writes the sighting.** A deliberate exception to loads being reads: the
       server decides the pose, and a second request from the browser to report it is one Home
       could lose (a closed tab, a flaky train). A link preload of `/home` would count as meeting it,
       which would spend the toast on a hover that never became a visit, so links to the two
       loads that write (Home, the album) preload on tap, not hover (`$lib/preload`). Admin
       mode's `?raccoon=` pick is never recorded, and a pose the album doesn't number yet is
       skipped rather than failing Home. The album's own `load` stamps `noticedAt` after reading, the same exception,
       so its "New" badges show on this visit and not the next.
     - **`noticedAt` is a column the plan didn't list**: "met since you last opened the album"
       needs to know when that was, per raccoon, and a null stamp is the badge.
     - **The card is a centred modal** (`ui/CenterModal` with a new `bare` panel), not a
       sheet: a trading card is held up to look at, and a sheet's handle and flat top fight its
       frame. ‹ / › and a sideways swipe (`$lib/swipe`) page through every number; Close and
       the scrim shut it.
     - **The toast is `ui/UndoToast`'s pill with a link**: it gained `href` instead of the
       form and a `detail` line, rather than a second toast component.
     - **Silhouettes are a CSS mask** filled with `--silhouette`, not `filter: brightness(0)`
       plus an opacity as the sketch drew it: `light-dark()` paints colours only, so a
       theme-aware opacity isn't expressible.
     - **The catalog is typed by `AlbumName`**, a union `npm run icons` generates from
       `mascots.json` (`assets/mascot/album.ts`), and the convention test ties the album to
       `HOME_RACCOONS`, so a missing translation is a `check` failure and a new Home pose
       without a number is a test failure naming the fix.
     - **Numbers**: ★ first (the all-season poses, sleeping, the reminders), then ★★ by the
       season the run starts in, winter to autumn, then ★★★ in calendar order with the
       birthday last. Names, titles, facts and stats are drafts, shipped for Lukas to review.
     - **E2E reaches the next slot by moving the household's timezone** (Vienna afternoon →
       Tokyo evening) rather than the clock, which is fixed for the whole run. Setup opens Home
       and the album once for both seeded accounts so no journey or screenshot depends on being
       first.
232. **Home's everyday raccoon is a daily draw per member** (Lukas 2026-11-03, for the raccoon
     album). It used to be one fixed rotation keyed by date and slot, so every member of every
     household saw the same pose and housemates filled identical albums. Worse for collecting:
     summer's 21 poses divide by the 3 slots, so someone who only looks in the evening met 7 of
     them, and a visitor in every slot had the whole season within a week. Now each member gets
     three of the season's poses a day, drawn from a seed of member id and date (FNV-1a into
     mulberry32 in `utils/raccoon`): computed, never stored, steady for the slot on every
     device. The one rule is within the day (three different, no two look-alikes), because the
     sleeping raccoon separates one day's evening from the next morning. No hard guarantee of
     meeting every pose in a season, on purpose: the last few taking luck is the fun. The tests
     hold the draw to it statistically instead: 200 simulated members meet every pose of every
     season looking in every slot, and evening-only visitors meet over 95% on average. Weighed
     and dropped: a per-member offset into the fixed rotation (kept the evening trap and the
     one-week set), a shuffled deck per member (a full set in a week again), and an
     end-of-season catch-up that guarantees the set (more code for less suspense). Special
     days, the birthday, the reminders and sleeping are unchanged.
233. **Five new raccoons, one of them for a new special day** (`/raccoons`, Lukas 2026-11-04).
     Four everyday poses, none looking like another: **sweets** (nibbling chocolate) and
     **trash** (raiding a bin) all year, **butterfly** (net and butterfly) spring and summer,
     **lemonade** (iced, with a straw) summer only; lemonade holds its glass the way tea holds a
     cup, but the two never share a season, so no look-alike group. **fasching** (a pirate with
     a treasure map) is Home's raccoon on **Faschingsdienstag** only, worked out as Easter
     Sunday minus 47 days (`faschingsdienstag` in `utils/raccoon`), since the day moves with
     Easter. Just the Tuesday, not Rosenmontag too: that's the day Austria dresses up. Its album
     card is ★★★ with its own chip ("Shrove Tuesday" / "Faschingsdienstag"), like Easter's,
     rather than a date that would be wrong next year. The album grows from 39 to 44, renumbered by
     #231's order: sweets and trash are 15–16 after the all-year poses, butterfly follows flower,
     lemonade follows summer-garden, fasching sits between Valentine's and Easter. Sightings are
     stored by name, so renumbering moves nobody's album. Names, facts and stats are drafts for
     Lukas to review, like #231's. The tests that counted 39 now read `ALBUM_SIZE` (the e2e
     journey keeps the literal "of 44", as a reader sees it). Butterfly was cut 20 px flat at
     the waist; the other four were already flat. Extra download: 91 KB of AVIF (butterfly 22,
     fasching 18, sweets 17, lemonade 17, trash 17).
234. **Home's raccoons face into the screen** (Lukas 2026-11-04). The raccoon sits at the
     card's right edge, right of the greeting, and many poses looked right, off the screen,
     pulling the eye away from the card. Fifteen masters are mirrored: fasching, trash,
     butterfly, both reminders, welcome-a, flower, reading, snowflake, painting, handball,
     snowman, water-pistol, music, call. They now look toward the greeting. The masters
     themselves are mirrored rather than given a `flip` flag in `mascots.json`: one source of
     truth, and the picture you open is the picture Home shows, with nothing new in
     `scripts/icons.ts`. The originals are in git history. `npm run icons` found every body
     again by its buttons. Snowman's hand-set `body` went from 0.45 to 0.55. One detail now
     reads backwards: the "12" on reminder-overdue's clock face, too small at 136px to
     matter. Butterfly's net now reaches left toward the greeting but clears it (checked at
     390px). `/raccoons` now checks which way a new pose looks and mirrors it before the cut.
235. **New app icon: the raccoon as a bust, laid out from the art** (Lukas 2026-11-04). The icon
     masters were a floating head; the new ones are head and shoulders in the cape and overalls,
     ending in a flat cut. Centred on the canvas as before, that cut floats with green below it,
     and the favicon's 120% centre crop cut off the ears. So `scripts/icons.ts` now trims the art
     and **stands the bust on the bottom edge** of every icon: the store/apple-touch icon at 86%
     of the side, the maskable one at 72% so the ears clear the 80% safe circle (the mask
     cutting the body is what a portrait in a circle looks like), and the favicons and the badge
     take only the **head**, the top 72% of the bust, since a whole bust is a smudge at 32px and
     the cape blurs the badge's silhouette. The masters went in as delivered (the green is
     exactly #74A585, the foreground's alpha is hard-edged, which only the badge reads).
     `tests/conventions/app-icons.test.ts` reads the shipped PNGs: the bust touches the bottom
     edge, nothing but green outside the safe circle above the middle, the favicon's top row is
     green. Weighed and dropped: re-cutting the masters so the art sits right on their canvas
     (the next generated icon would need the same hand step).
236. **The test deploy wears its own name and a TEST-labelled icon** (Lukas 2026-11-04). With
     the test environment and the household's app both installed on one phone, they looked
     identical. `APP_STAGE=test`, set on the test environment in Coolify, now gives it the name
     "Haushaltsheld Test" and the short name **"HH Test"** (a home screen prints about 12
     characters, so "Haushaltsheld Test" would show as "Haushaltsh…"), and an icon set in
     `static/icons/test/` that `npm run icons` builds from the live one: a yellow **TEST pill**
     below the face on the launcher icons (inside the 80% safe circle on the maskable ones),
     and on the favicons a full-width band with the head standing on it, smaller, since a band
     over the head would hide the face. The letters are drawn as blocks, not set in a font, so
     the output doesn't depend on the machine's fonts. Anything but `test`, unset included, is
     live, so a missing or mistyped variable can only leave the test app looking like the
     household's, never the reverse. No test badge: Android draws it as a 24dp silhouette,
     where no label reads. The notification icon stays the live one (the service worker
     can't know the deploy; Android names the site under each notification anyway). The
     service worker skips the test set when precaching, so the household's devices don't
     download it. The name is a brand, not copy, so it isn't in the message catalog.
     Installed apps read the name and the icon only at install: reinstall the test app once
     the variable is set.
237. **The raccoon album sorts by rarity, and a pose can keep to some days or slots** (Lukas
     2026-11-04, with six new raccoons from `/raccoons`). The tiers said _when_ (All year,
     Seasonal, Special days), which has no place for a workday or a morning raccoon. They now
     say **how rare**: ★ Common, ★★ Rare, ★★★ Legendary (Häufig, Selten, Legendär), **worked
     out** in `utils/raccoon-album` (never typed in per raccoon) from the share of the year's
     hours it can be on Home: months/12 × weekdays/7 × hours/24, where a drawn pose has Home's 17
     awake hours (or the hours of its slots: morning 6, afternoon 6, evening 5), sleeping the 7
     night hours, the reminders every hour (they come with a chore, any time) and a special day
     its days/365. **Common from 40%, Legendary under 3%**, Rare in between. So three-season
     poses (tennis, garden, fishing, handball) move from ★★ to ★ Common at 53%, sleeping from ★
     to ★★ Rare at 29%, and one or two seasons stay Rare (18%, 35%). The lines were drawn so
     a workday pose (51%) is Common and a two-hour night slot on two nights a week (2.4%),
     should one ever come, is Legendary. The numbers ignore that a drawn pose shares its slot with
     the rest of the season's pool: that is the same for every drawn pose, so it doesn't change
     the order, and "how often could it be there" is what a player can reason about.
     **Time rules** are data: `days` (`mon`–`sun`) and `slots` (`morning`, `afternoon`,
     `evening`) on an everyday pose in `mascots.json`. They narrow the **draw**, they don't
     pin the pose: coffee is only in the morning's pool, the laptop only in a workday's, and
     either still has to be drawn. A pose that shows _every_ time its slot comes round would be
     a situation in `homeRaccoon`, like sleeping, which is code, not data. Hours finer than
     the slots are left out: Home holds one raccoon per slot and the album counts sightings per
     slot, so a two-hour window would need both to change. The card's chip says the rule after
     the window: "All year · Mornings", "All year · Mon – Fri", "All year · Nights" (sleeping);
     days read as a run ("Mon – Fri"), the weekend, every one of a day ("Fridays", "Freitags")
     or a list. **Frames still follow the window** (sage, a season, holo), not the rarity, so a
     card's colour keeps saying when. The **Missing filter is gone** (Lukas: odd to use, not
     needed; the silhouettes already show what's missing): All plus one chip per rarity. Album
     numbers never move, so the grid no longer runs ★ to ★★★ in order; the test that held it
     to that went too. The "still to find" line counts the Rare and Legendary ones.
     **The batch**, all as recommended: `coffee` (No. 045, all year, mornings, a hot drink like tea
     and the cold raccoon, so never on the same day as them), `laptop` (046, all year,
     Mon–Fri), `fruit` (047), `juggling` (048) and `bath` (049, a Schaffel bubble bath, eyes
     shut), all year, and `mushrooms` (050, autumn, Schwammerl season; the basket hides a button,
     so `"body": 0.52` by hand). None needed mirroring: each looks in, at its own prop, or has
     its eyes shut. Only `bath` was cut (10px off the tub). +111 KB of AVIFs. `scripts/icons.ts`
     now runs `everyday.ts` through Prettier, since an entry with a rule is longer than a line.
     The draw tests: "meets every pose of a season" holds the unruled poses to a season and
     the ruled ones to a year (coffee is one slot's pool in 3, so one simulated member in 200
     missed it in a winter), and a new test walks a year per member to check that no ruled pose
     ever shows outside its days or slots.
238. **A member's first look at Home is the welcome raccoon** (Lukas 2026-11-04). Someone
     opening the app for the first time met whichever pose the day's draw gave them, a raccoon
     mid-tennis-match, which reads as confusing rather than as a hello. Now `homeRaccoon` takes
     `firstVisit` and shows `welcome-a` (Wendelin Wave, No. 001), after your birthday and the
     special days (meeting the Christmas raccoon on day one is a nice surprise, not a
     confusing one) and ahead of the chore reminder and bedtime (a housemate joining a
     household with chores, or at 23:00, still gets the hello first). **First visit** is
     worked out from the album, nothing new is stored: `isFirstVisit` is true while the member
     has met no raccoon, and for the rest of the slot in which the only one they have met is
     `welcome-a`, so a reload doesn't swap the greeting out. The next slot draws as usual.
     Existing members have sightings, so nothing changes for them. Tests: the e2e setup takes
     each seeded account's first look at the household's midnight (Auckland), a slot of its
     own, so every journey and screenshot keeps the ordinary afternoon; the album journey now
     expects Wendelin first and steps to midnight for the sleeping raccoon rather than to an
     evening draw that might have been Wendelin again; the visual `home-new-raccoon` shot no
     longer moves its household to Nouméa, since a first visit is the same every run.
239. **A raccoon's name says what it is; the invented first names are gone** (Lukas
     2026-11-05). Fifty alliterative names ("Topspin Tom", "Teacup Theo") read as a pun
     quota, more cringe than charm, and each new raccoon would need another. The card's
     subline already said what each one is, so it **became the name**, without its article
     ("The tennis ace" → **Tennis Ace**, „Das Tennis-Ass“ → **Tennis-Ass**), and the card lost
     its subline: number and stars, the raccoon, the name, the when-chip, the fun fact, the
     stats. A subline that only described a moment got a plain noun instead: Optimist, Skier
     (Skifahrer), Cocoa Sipper (Kakaotrinker), Morgensportler for „Das Morgentraining“, Phone
     Chatter (Dauertelefonierer). German keeps each subline's gender (Schalstrickerin,
     Homeoffice-Heldin), so the facts' pronouns still agree; no fact named its raccoon, so none
     changed. The catalog's `raccoons.*` entries are `{ name, fact }`; the locked card's "Not
     met yet" line is interface copy and stays. The toast reads "Tennis Ace is in your album".
     Lukas reviews the German names and facts in the "Waschbär-Texte" editor artifact; English
     follows from his German.
240. **Admin mode shows the whole raccoon album** (Lukas 2026-11-05). To check every
     raccoon's art, name, fact and stats without meeting them all, the album in admin mode
     shows every tile in colour and opens every card. It only changes the **view**: the album's
     `load` passes `revealAll: adminMode`, the tiles and cards read it, and nothing is recorded,
     so the count, the "New" badges and "First met" / "Seen" stay the admin's real ones. An unmet
     card says so where "First met" would be ("Not met yet · shown in admin mode"), and a line
     under the progress card names the mode, so a revealed album is never mistaken for a full
     one. In the grid too: an unmet tile is faded inside a dashed edge and its label ends
     "not met yet" (review, 2026-11-05), and one rule, `cardView(met, revealAll)` → met ·
     revealed · locked, decides both the tile and its card. Weighed and dropped: recording sightings for everything (it would spoil the admin's
     own album for good), and a separate admin page of cards (the album already is that page).
241. **One gardener, not two** (Lukas 2026-11-05). `garden` and `summer-garden` were the same
     picture, one with a sun hat, and read as a duplicate in the album ("Gärtnerin" and
     "Sommergärtnerin"). They are one raccoon now: **`garden`**, the **sun-hat art**, in
     **spring and summer** (was spring–autumn and summer alone), so ★★ Rare at 35% (it was
     ★ Common). It keeps `garden`'s key and No. 029, so anyone who met the gardener still
     has her, and takes summer-garden's fact, which fits the hat ("Waters the garden at dawn
     and herself at noon"); the stats stay garden's. `summer-garden` is gone from the list,
     its master and its AVIF, and the numbers after 33 move down one: the album is 49. That
     is allowed because the album hasn't been in a release yet (`v0.2.0` predates plan 35);
     a sighting of `summer-garden` on the test deploy just stops counting (the album reads
     only names it lists), so no migration.

242. **New art for the New Year raccoon** (Lukas 2026-11-05). `new-year` now holds a sparkler
     and a glass of sekt, with watercolour fireworks behind it, instead of the party popper. The
     file keeps its name (`npm run raccoons -- --replace`), so its rule (31 December – 1 January),
     album number 042 and stats stay put. The fireworks are a soft half-transparent glow; checked
     on the light and the dark card, where it reads as sky, not a smudge. The AVIF grows from
     28 to 36 KB. No test: the picture changes, nothing the app does.

243. **Odds for raccoons with a narrow window, and a raccoon after midnight** (Lukas 2026-11-05).
     A pose kept to one weekday joined the draw with ordinary odds, so it had a seventh of the
     chances: someone opening Home once a day needed 20 Fridays for an even chance and 15 months
     for 90%. So an everyday pose can have a **`weight`** in `mascots.json` (a whole number from 2;
     the rest count 1), which multiplies its odds where it is allowed. One day a week gets 3, which
     brings that to 7 Fridays and 5 months and keeps it a small surprise. By that rule a weekend
     pose would get 2, and the laptop's five days get none. Rarity ignores it, since it is odds and
     not time: `friday` stays ★★ Rare at 10%.
     **The midnight raccoon** isn't a draw: the night had none. `homeRaccoon` has a new step: from
     00:00 to 02:00, on one night in three seeded by member and date, it replaces the sleeping
     raccoon. The chance is generous because looking at that hour is already the hard part. Its
     share of the year counts the chance (2/24 × 1/3 = 2.8%), which makes it ★★★ Legendary; without
     it, it would be Rare. It comes **before the chore reminder**, or someone with chores due would
     never meet it, and the card still names the chore; birthday, special days and a first visit
     stay above it. Daytime raccoons stay under the reminder, or chore reminders would show less.
     Both of `raccoon.test.ts`'s season checks had limits tied to the old pool size (nobody misses a
     pose, an evening visitor meets 95%), which a bigger pool breaks through plain luck: one left
     over is now allowed, and the evening's floor is worked out from the pool.
244. **The raccoon album gets a card on Home, and the toast goes** (Lukas 2026-11-05). The album
     was only reachable from Settings, and the one thing pointing at it was a toast gone after six
     seconds. Now a card sits directly under the stat tiles, always in the same place, in the
     design Lukas approved on a canvas (https://claude.ai/artifact/3urZbsREozVKNJC49naGC9); the
     Settings row stays as the second way in. Judgment calls:
     - **Its "new" is the album's own**: `noticedAt` was already there, so a raccoon waits on the
       card until you open the album, across reloads and days. No schema change. Several waiting
       say so ("3 new") and open the album rather than one card.
     - **One coloured card, silhouettes behind.** Three framed raccoons overlapping looked messy
       (Lukas), so only the newest has colour. The two behind are the first still unmet, in album
       order, so they hold still until you meet one, and a full album keeps two of its own: plain
       backs looked worse (Lukas). They use `--silhouette-back`, because the album's dark-theme
       shadow disappears on `--sunken`.
     - **Rarity as a word in the eyebrow**, not stars and not a second badge: "Rare raccoon!",
       "Legendary raccoon!", and plain "New raccoon!" for a common one, which would rather not be
       told it is common. The stars stay on the album's card.
     - **A plain sage bar**: no terracotta tail for the newest one (Lukas).
     - **Under the tiles, not moving up when something's new**: a card that changes place can't
       be learned. Balance and standings move down by its height, which is its cost. Rejected on
       the canvas: a one-line strip (no more present than Settings) and a big frame-coloured card
       (the same raccoon twice at nearly the same size, right under the header one).
     - **Back goes where you came from**, via `?from=home`, kept when a card closes.
     - **No data preload on the card**, not even `tap` (#231's rule for loads that write): a tap
       is a touchstart, and a finger starting a scroll on a card this big would run the album's
       load and use up its "New".
     - The toast's link variant and `detail` line had no other user, so `ui/UndoToast` lost them.
245. **Four more raccoons: album 53** (Lukas 2026-11-05). `friday` No. 050 (sunglasses, tossing a
     folder; Fridays, weight 3), `midnight` No. 051 (the cookie tin; → #243), `snooze` No. 052 (a
     hand on the 07:00 clock; mornings, `body` set by hand because the clock hides the overall
     buttons), `socks` No. 053 (two odd socks; all year). All all-year, no look-alikes; the snooze
     clock resembles `reminder-overdue`'s, but a reminder is never in the draw. `friday` and
     `socks` look at their props and `snooze` carries writing, so none was mirrored. `midnight`
     was cut 25px, the others were already flat. Adds 78 KB of AVIFs, split per pose as ever.
246. **Two visual flakes, one of them a real bug** (2026-11-06). Same commit, one CI run green and
     one red, on the release PR too. **The album count:** e2e setup took each account's first look
     at Auckland's midnight (#238), and since #243 that hour can be the midnight raccoon, on one
     night in three seeded by the member's id, which is new every run. So about one run in three
     started with an extra raccoon and every screen showing the count differed. Setup now looks at
     02:00 (Honolulu), still a night slot of its own, and fails if that hour stops being outside
     the midnight raccoon's window. **The invite code:** at 42px with 0.18em spacing the widest
     codes didn't fit 390px and broke at the dash into two lines; at 320px every code did. A random
     code picked the height of the card, in production too. It now stays on one line: spacing
     0.1em, size `min(--fs-42, 100cqi / 7.6)`, about 39px on a 390px phone instead of 42. A
     per-code fit would keep 42 for narrow codes, but then codes would differ in size for no reason.
     The type-scale convention test gains that one form, `min(var(--fs-N), 100cqi / <n>)`.
247. **The album never preloads, and setup stops travelling** (2026-11-06, from a review of #122–#124).
     **Preload:** #244 turned preloading off on Home's album card, because a tap is a touchstart and a
     finger starting a scroll would run the album's load and use up its "New". The Settings row kept
     `tap`, and pressing it without opening it did exactly that, so Home's card went quiet for a
     raccoon nobody had looked at. Now `$lib/preload` says `off` for every link to the album and the
     card asks it too, so there is one rule. Home stays on `tap`: all a stray touch can do there is
     meet the raccoon that is on your Home anyway. The album opens a moment later on a tap, which
     nobody will notice on a page this light.
     **The line under the count** said "You've met every raccoon!" whenever no rare or legendary
     one was left, under "52 of 53 found" if a common one was missing, which the draw allows
     (#232). `album.missing` now takes how many are left, says "2 still to find" for common ones and
     is done only at none.
     **Setup:** #238 took each account's first look at Home in the night so that its welcome raccoon
     stayed out of the afternoon, and #246 kept that with another timezone and a guard. But the seed
     has met raccoons for both accounts, so neither is ever on a first visit and the look only added
     a sighting. It was also the only thing exposing setup to the midnight raccoon. It is gone, along
     with the guard, and the visual baselines hold without it. New households are unaffected: the
     album journey still starts from a real first visit.
     **`--r-deck`** is the deck's 11px, which was raw. The other raw radii in the app (41 files) are
     older and untouched: the rule says tokens and the convention test only checks colours and type.
248. **The maskable icon's bust grows from 72% to 84%** (Lukas 2026-11-06). On a launcher with a
     circular mask the raccoon sat low with a wide band of green above the ears: 28% of the icon,
     about a quarter of the circle on Lukas's phone, which shows roughly the middle 90% of the
     picture (fitted from a screenshot). #235 chose 72% to clear the safe circle of 80% diameter, but
     the head only needed a circle of 70%. 84% is the largest size that still stands on the
     bottom edge with the ears and face inside it (the limit is about 84.5%). That leaves 16% green
     on the icon and about 12% in that circle. The TEST pill stays where it is, now right
     under the chin. On a launcher cutting right at 80% the ears would touch the edge without being
     cut. Weighed and dropped: moving the bust up unscaled (its flat cut would float above the bottom
     edge on rounded-square launchers), and 88% sunk below the edge (a bigger face, the same
     headroom, less of the overalls, and new layout code). The opaque store icon stays at 86%. A
     phone that already has the app may keep the old icon until Android refreshes it.
249. **The maskable icon's bust settles at 80%** (Lukas 2026-11-06). At 84% (#248) the raccoon looked
     a little too big to Lukas, so it comes back to 80%, the middle option from that comparison. That
     leaves 20% green on the icon and about 17% in the circle on his phone, against 16% and 12% at
     84% and 28% and 25% at the original 72%. It also clears the safe circle with room to spare, so a
     launcher cutting right at 80% no longer has the ears touching the edge. The fit is what decided
     it, not the limit: 84% remains the largest size that fits. The headroom test now holds the size
     from both sides (18–22% green). 82% is the next thing to try if this reads too small.
250. **The album deck's shadow cards read as two, and take less room** (Lukas 2026-11-06). Level and
     nearly parallel, they looked like one odd card. Now 58×78 instead of 64×86, the back one 10px
     higher and tilted −11°, the middle −3° with `--shadow-card-stacked` on the card behind it. The
     deck is 118px instead of 136px, and the text and bar get the difference. Lukas chose this from
     five sketches; a bolder one with bigger steps was "a little bit too much".
251. **The timer calls instead of alarming, counts past zero, and says what a web app can't do**
     (Lukas 2026-11-06; → SPEC §4.6, `lib/alarm.ts`, `lib/cook-timer.svelte.ts`,
     `services/cook-timers.ts`). Three complaints: the sound was frightening, a phone on silent with
     the app closed gives nothing, and afterwards nobody can tell how long ago it went off.
     - **The sound.** #134 fixed "too polite" with four square-wave beeps alternating a fifth, at
       full volume, every 1.5 s. That carried, and it scared people. Now: G5, C6, E6 as struck
       marimba notes (sines, ratios 1, 4 and 9.2, fading in 0.5 s or less) every 3.2 s, starting at
       0.3 and swelling to full over 20 s. It peaks at 0.88 when rendered, close to the top on
       purpose, because the fan complaint in #134 still stands. The vibration shrank to two short
       buzzes. Nobody can judge a sound from a test, so the choice is Lukas's, on his own phone, and
       the alarm's constants are all there is to change.
     - **Past zero.** A rung timer shows "−3:42" on the ring, the bar and the dock. The hard part
       was closing the app: `notifiedAt` used to drop a row off the list, so a timer that rang while
       the app was closed simply wasn't there on return. Now only `canceledAt` does that, so Stop
       reaches the server, and no migration was needed. Reading the two as separate facts also means
       rung rows from before this change came back once, for at most 3 hours. A rung row spends no
       slot against the cap, because a pan already done should not refuse the next timer. The 3 hours
       is a judgment call: long enough for dinner, short enough to be gone the next morning.
       The page stays silent for a timer more than 10 minutes late, matching the server's catch-up.
     - **The notification says when, not just what.** `timestamp` is the moment it went off, so a
       phone on silent can say how long ago from the shade. Stop closes it, since it otherwise asks
       to stay until dealt with.
     - **What the web can't do**, checked rather than assumed. `clients.openWindow()` needs a user
       gesture, so no page or worker can bring the app forward. `showNotification` has no sound
       option. Notification Triggers never shipped. A worker can't play audio. So the honest line
       moved into the Set-timer sheet, which used to promise it rings "even with the phone locked".
       Real alarms need native code: on Android a small shell with its own alarm channel and a
       full-screen intent; on iOS a Critical Alerts entitlement or AlarmKit. Not built.
     - **One way past silent mode, proven but not built here.** Media volume ignores silent
       notifications, and an audio track needs no awake page, so the wait and the alarm can be one
       track started by the tap. Lukas tried it on his Android phone: locked, with music or a video
       playing, it paused them and rang. It shows as a media player rather than an alarm. WebKit's
       bug tracker reports years of trouble with audio in installed apps, so an iPhone may differ.
     - **Not built: pushing again.** Repeat notifications don't help a phone on silent, which is the
       case that was reported. iOS's `navigator.audioSession` could beat the ringer switch while the
       app is open, but nothing here can verify it, and a mistake there breaks the only sound an
       iPhone gets.
252. **On Android, the wait and the ring are one audio track, so a locked or silent phone rings**
     (Lukas 2026-11-06; → SPEC §4.6, `lib/alarm-track.ts`). #251 left this as an untested idea. Lukas
     tried it from a test page on his Android phone: it rang locked, and music or a podcast kept
     playing through the silence and only paused when the ring began, which removed the one cost that
     might have needed a setting. He also accepted that it shows as a media player.
     - **One track per timer**, started by the tap, built from `renderRing` so it can't sound different
       from the live alarm. Stopping a timer stops its track, and "+1:00" and resume build a new one.
       Three players can't confuse anything, because they share one Media Session.
     - **The live alarm stands down while a track plays**, leaving only the vibration, so a visible
       page doesn't ring twice. If the system stopped the track, the live alarm takes over.
     - **A playing track never claims the alert** (→ #253). The push has to go out, because it
       carries the Stop button.
     - **A Stop button on the notification**, handled by the worker: it tells open pages, so the sound
       stops at once, then deletes the row. This is the nearest a web app gets to an alarm's button.
     - **Pause on the player does nothing before the ring**, and means Stop during it. Letting it pause
       the track would leave a timer that looks fine and rings nobody.
     - **Android only.** It's the only place it has been heard, and Safari takes over the audio when a
       track starts rather than when it gets loud, so it could silence a podcast for the whole wait.
     - **2 hours at most.** WAV silence takes 32 KB a second, so 2 hours is 230 MB and 12 would be
       1.4 GB. A longer timer gets the notification. The lengths and the player's wording are untested
       on a phone beyond the page Lukas tried, and so is the notification's button.
     - **Weighed and dropped:** a native Android shell, the only route to a full-screen alarm, as far
       too much to maintain for this; streaming silence from the server, which needs a network at the
       one moment it can't fail.
253. **A timer's notification always goes out on a phone playing its track** (Lukas 2026-11-06; →
     SPEC §4.6, `lib/cook-timer.svelte.ts`, `lib/server/push.ts`). Lukas heard the track ring on his
     phone but got no notification. No phone can be observed from here, and a probe with an emulated
     lock showed a hidden page claims nothing, so these close the two gaps that could explain it
     rather than a proven cause.
     - **The claim no longer depends on visibility.** #252 skipped it only while hidden, and a visible
       page still claimed 2 seconds before zero, which cancels the push. A phone that still counted
       as visible at that moment would ring and get no notification. Now a playing track never claims.
       The cost is a notification over an open app while it rings, which Stop takes away.
     - **Timer pushes are `urgency: high`.** They were sent at the default, and Android may hold those
       on a locked phone lying still. With a 15-minute lifetime, a held one can expire undelivered.
       Other notifications stay at normal: nothing else has to reach a sleeping phone this minute.
254. **The album's texts, reviewed: 52 raccoons, no handball, "Snacklaune"** (Lukas 2026-11-07; →
     SPEC §6, plan 35). Lukas went through every raccoon's name, fact and stats on a review page and
     approved the result; `de.ts`, `en.ts` and the stats in `mascots.json` now carry it, and the
     drafts are no longer drafts.
     - **Situation names where a person reads oddly**: the special days are just the day
       ("Weihnachten", "Ostern", "Geburtstag", "Silvester"…), and others name the moment rather than
       the raccoon ("Teatime", "In der Warteschleife", "Heißer Kakao", "Erst mal Kaffee"). Characters
       that read well as one keep that kind of name ("Pokerface", "Socken-Detektivin").
     - **The handball pose is gone** (Lukas didn't like it): its master, its AVIF, its album entry
       and its everyday slot. Tennis is left alone in the `ball-sport` look-alike group.
     - **Numbers 37–53 moved down by one**, to 36–52. #245's "numbers never move once shipped"
       holds: the album has not reached `main` yet, so nothing shipped moves. A test pins 1–52
       contiguous. A test deploy's old `handball` sightings stay in the table and stop counting,
       like any retired pose (`services/raccoons.ts` `inAlbum`).
     - **"Jausenlust" → "Snacklaune"**, and English "Snack drive" → "Snack mood" to match.
     - **English is a fresh translation of the approved German**, not the old drafts; Lukas reviewed
       German only, so the English wording is Claude's.
255. **The reminder raccoon waits for the due day** (Lukas 2026-11-07; → SPEC §2,
     `utils/raccoon.ts`). Home's next-chore card looks 3 days ahead, and the bell raccoon came with
     it, so one weekly chore put the bell on Home 4 days in 7 and a few chores kept it there all the
     time: the everyday raccoons hardly showed, and the household was scolded for chores no one was
     late on. Now the bell rings only on the due day and the alarm clock once it's overdue; the
     days before keep the usual steps (sleeping, the draw), while the card still names the chore.
     The card's window stays at 3 days: a heads-up is useful, a reproach isn't. Doing today's chore
     takes the bell away, so the raccoon now rewards ticking it off.
256. **Home's next-chore card swipes when more than one chore is on you** (Lukas 2026-11-07; →
     SPEC §2.1, `components/home/NextChoreStack.svelte`). The card showed only the soonest chore,
     so a second one due the same day was invisible on Home. Now every chore in the 3-day window
     gets a card, soonest first, in a scroll-snap row.
     - **No peek of the next card** (Lukas chose it over the sketch's 20px peek): the counter
       ("1 / 3") on the card says there are more, and the dots say where you are. A peek would
       narrow every card and break its line with the cards below. The gap between cards is both
       gutters, so the next one starts past the screen's edge and one swipe is one screen.
     - **At most 5 cards**, then "+N more" to Tasks: enough for a busy week, few enough that
       the dots still read as a count.
     - **The overdue banner stands down whenever every overdue chore is a card**, not only when
       exactly one is; it would otherwise repeat what the cards say. The service sets `overdue`
       to null then, so the page has no rule of its own.
     - **The raccoon follows the first card**, not the one in view, so it doesn't change while
       you swipe.
257. **Surprise visitors: the thief and the unicorn** (Lukas 2026-11-17; → SPEC §2,
     `utils/raccoon.ts` `surpriseVisitor`, `utils/raccoon-album.ts`). Two raccoons that are rare by
     luck, not by season: each takes 1% of a member's awake slots, any day of the year, in place
     of the everyday pose. A once-a-day visitor meets each in about three months, someone who
     looks in all three slots in about one.
     - **A slot, not an hour**: a one-hour window would be missed for opening the app at the
       wrong time, which reads as unfair rather than lucky. One seeded roll per member and slot,
       each visitor owning its own 1% of it, so they never collide and the slot holds still.
     - **Only the everyday pose gives way**: birthday, special days, the first visit, the midnight
       raccoon, a chore on you and bedtime still win, so the card under the raccoon keeps
       making sense.
     - **★★★ by the same sum as the midnight raccoon** (#237, #243): 17/24 of the day × 1% = 0.7%,
       under the 3% line. Holo frame like the special days; the chip reads "Surprise visit" /
       "Überraschungsbesuch". Album numbers 53 and 54, so the album is 54 (#254's 52 + 2).
     - **Art**: the unicorn was mirrored to look toward the greeting; the thief keeps his own
       direction, his side-glance is the joke (Lukas). Thief cut 3.7% off the sack's bottom,
       unicorn 0.4%. +35 KB of AVIF (18.0 + 18.0 KB).
258. **A batch of 18 raccoons; the wizard is a third surprise visitor** (Lukas 2026-11-18; →
     SPEC §2, `artwork/raccoon/mascots.json`, `utils/raccoon.ts`). Album No. 055–072, appended so
     no card already met (the album shipped in v0.3.0) changes its number.
     - **Everyday, all year**: basketball, babysitting, bubbles, chess, feast, handyman,
       secret-agent, meditating, make-up, red-panda, face-mask, puppies; **spring–autumn**:
       paintball, travel; **summer**: safari; **autumn–winter**: candle; **all year, evenings
       only**: wine (never at breakfast, ★★ like coffee).
     - **Look-alikes**, never on the same day: babysitting with puppies (`cuddling`); basketball
       with sports and make-up with face-mask had groups too, until #262 took the two out.
     - **The wizard** (glasses, wand, scarf) is a surprise visitor like the thief and the
       unicorn, 1% of a member's slots, ★★★, not an everyday pose (Lukas).
     - **Direction**: Lukas had every drop mirrored except wine and the thief. Four (basketball,
       wizard, handyman, secret-agent) were then flipped back on a misreading of a small overview
       sheet; #259 undoes that. Cuts: handyman 2.9%, puppies 2.1%, red-panda 0.8%, paintball 0.4%, the
       rest already flat. +339 KB of AVIF.
     - **The rotation tests' limits now follow the pool**: with ~45 poses a season, three a day
       leaves one housemate in 800 two short of a full season, and the unluckiest evening-only
       visitor meets 74%. The average still matches the sum exactly, so the limits widened
       (≤ 2 missed; worst within 0.2 of the mean) rather than the draw changing.
259. **Thirteen raccoons mirrored to face the greeting** (Lukas 2026-11-18; → #234). A check of
     all 72, each face beside its mirror image at full size: tennis, singing, tea, fasching,
     midnight, sports, knitting, skates and socks looked or turned right, off the card, at
     nothing; basketball, wizard, handyman and secret-agent were #258's wrong flip-back. All
     mirrored. Left as they are on purpose: seven that look right at their own prop on that side
     (cards, chess, arcade, new-year, writing, camera, phone) and ten with only a slight glance
     (christmas, valentines, birthday, halloween, garden, fishing, skiing, snow, lemonade,
     coffee), Lukas's call for later; wine and the thief keep their direction (Lukas).
     - **Judged by eye, not measured**: an iris-in-sclera measurement was tried and read too
       noisily to trust (it scored closed eyes, and the pirate as looking left). What guards it
       is the admin picker's screenshot, which shows every Home raccoon.
260. **Bedtime at 23:00: three awake slots of six hours** (Lukas 2026-11-18; → SPEC §2,
     `utils/raccoon.ts` `BEDTIME`). The sleeping raccoon took over at 22:00, so the evening slot
     had five hours against the morning's and afternoon's six, and a household still up at ten
     met the sleeping raccoon instead of the evening's. Now 05–11, 11–17, 17–23 and the night
     23–05 are six hours each. Every drawn pose gains the same hour (17 → 18 awake), so no tier
     moves: three seasons 53% → 56% (★), one season 18% → 19% (★★), sleeping 29% → 25% (★★),
     a surprise visitor 0.71% → 0.75% (★★★). The midnight raccoon (00:00–02:00) is unchanged.
261. **Poking the sleeping raccoon wakes it, and the woken raccoon is in the album** (Lukas
     2026-11-18; → SPEC §2, `RaccoonPoke`, `services/home` `wakeRaccoon`, `?/woke`). New art: the
     same bed, blinking and grumpy. The sleeping raccoon doesn't get cross and duck away like the
     others: the third poke wakes it for 3.5 s, then it dozes off again.
     - **Counted once a night**: waking it records a sighting through the existing per-slot rule,
       and the night (23:00–05:00) is one slot, so however often it is woken, one night is one
       sighting. Counting every wake-up was the alternative; it would let one evening of poking
       inflate "Seen n×", which elsewhere means separate visits.
     - **The server checks it really is asleep**, worked out as Home's load does, so a stale tab
       or a hand-made POST in daylight records nothing. A form action (hidden form, `use:enhance`)
       rather than an endpoint, and its reload brings the album card's "New raccoon!".
     - **Album No. 073, ★★**, the same window as the sleeping raccoon (nights, 25%): being woken
       takes a poke, but not more time. Its art touched the top edge by a few pixels (the right
       ear's tip); padded rather than refused, as it is under half a pixel at 136 px.
262. **Basketball and make-up taken out again; Lukas's second text review** (Lukas 2026-11-18;
     → #258). Lukas didn't like the two, so their art, cards and copy are gone, and the album
     closes up behind them: No. 055–071 now (paintball 055 … woken 071). Renumbering is fine
     because nothing past 052 has been released yet (#241). Their look-alike partners lose the
     group (sports, face-mask), a group of one meaning nothing. Sightings of either stay in the
     table and simply no longer count (`inAlbum`).
     - **Texts**: Lukas's edits applied as written, three slips fixed (travel's question mark,
       feast's „All you can eat“, safari's comma); five new facts written from his notes
       (paintball, wizard, meditating, candle, wine) and sent back to him for review in the
       editor, with the three fixed ones. English follows the German.
     - **Final pass** (Lukas, same day): his own facts for paintball, wizard, puppies and
       wine replaced the drafts; paintball got its full stop. Every card reviewed.

263. **The alarm-track e2e test allows a slow first ring, and the cook-mode spec stops its own
     timers** (2026-11-18; → #252). Three e2e tests failed together on some CI runs (PR #141,
     #143) and passed on a rerun. One cause: the track's silence is measured once the ring has
     rendered, not at the tap (deliberate, so the ring lands on the second), and the test
     wanted exactly 180 s. A CI runner that takes over half a second for the first render gets 179. That failure skipped the test's Cancel, and the 2:00 timer stayed running in the
     shared household: the next test's Stop left it on screen, the retry found no "Start 2:00
     timer" button, and its bar sat in the empty space the Tasks swipe test (#87) touches.
     - The test now accepts 175–180 s; the app is unchanged, so no version bump.
     - `cooking.spec.ts` stops every timer the owner still has running after each test,
       passed or failed, so one failure stays one failure. Reproduced locally by delaying
       `startRendering` 1.5 s: the old spec failed the same three tests, the new one passed.
264. **Lists, step 1: every shop is a list you can open, fold, and add to by its icon** (plan 36,
     approved by Lukas 2026-11-20; → SPEC §3, sketch `design/sketches/lists.html`). The tab is
     "Lists" / "Listen"; the overview shows one card per list with something on it, "{n} bought"
     at the foot of each card replaces the "Recently bought" section, a card's header folds it
     and a corner button opens it at `/shopping/[listId]`, and the add field's leading icon is
     the list it adds to. The calls made while building it:
     - **Kept identifiers.** The table is still `stores` and the columns `store_id`, the routes
       `/shopping` and `/shopping/stores`, the catalog keys `nav.shopping` and `m.shopping.*`,
       the components `StoreRow` and the services `createStore`/`renameStore`. The UI says
       "list" everywhere; a rename would buy nothing the household can see. Migration 0023 is
       `ADD COLUMN` only (`stores.icon`, `stores.kind`, `shopping_suggestions.store_id`), with
       `ON DELETE set null` added to the generated statement by hand, as in 0019 (#175).
     - **Assumed, not confirmed by Lukas:** the tab's new name "Lists" / "Listen" (the bag
       icon and the shopping raccoon stay). It is one key per language (`nav.shopping`,
       `shopping.title`) if he flips it back.
     - **Folded cards live in a cookie** (`lists_folded`, a year, written by the page with
       `document.cookie`), read by the load, so the first paint is folded and another phone is
       not: per device, like the theme (#119). The keys are list ids, plus `other`; anything
       else in the cookie is dropped.
     - **Where an add lands is one function** (`utils/lists.ts` `listTarget`), shared by the
       field and the action: a picked list, else the list a known name last went to (if it
       still exists), else the first list. The pick is component state, so leaving the screen
       resets it. Without JavaScript the action applies the remembered list itself.
     - **The amount is parsed on the server** (`parseQuickAdd`, built on the recipe parser), so
       the field posts the line as typed and works without JavaScript. Only a first word that
       is purely an amount ("2", "1,5", "½") or an amount fused with g/kg/ml/l ("500g") counts:
       the recipe parser would read "7up" as seven of "up". An amount over 999 keeps the line
       whole rather than being clamped.
     - **A known name keeps the household's spelling** on a quick add ("milk" is written as
       "Milk" when that is how the household knows it), so the plan's "2 l milk → Milk · 2 L"
       holds and one thing does not end up in two spellings. An unknown name is kept as typed.
     - **A bought name is put back, not added twice** (`quickAddItem`): only on the list being
       added to, newest tick first, to the end of the walking order, taking a typed amount.
       Milk bought at another shop is a fresh need where it is being added now.
     - **The ⋯ on an opened list edits name and icon** in the same sheet as New list. (Changed by
       #273: delete moved into that sheet.) Delete and reorder stay in Manage lists, which is one tap away on the overview; a second menu for
       the same three actions would be two places to keep in step. Changing the kind comes with
       checklists.
     - **"Other" can't be opened** and is not in the field's menu: nobody made it, it only
       collects rows whose list was deleted. It still folds.
     - **New households' first lists get icons** (basket, droplet, hammer); existing lists keep
       NULL and draw the basket, as the plan says, rather than being guessed at by name.
     - **The tick bookkeeping moved, unchanged, into `lib/shopping-ticks.svelte.ts`** so the
       overview and an opened list settle, undo and play a housemate's tick the same way; the
       actions both screens post to are `lib/server/shopping-actions.ts`, spread into each
       route like `meal-actions.ts`.
     - **Not verified by hand: drag to reorder.** Neither a stepped mouse drag nor svelte-dnd-
       action's keyboard drag moves a row under Playwright here, on this branch or on `dev`, so
       the harness can't tell. The drag code moved into `ListCard` as it was.
     - **From the review before shipping:** the field posts no list until it has hydrated, so a
       name submitted on a slow connection goes where it went last instead of to the first list
       (and doesn't teach the vocabulary the wrong list); opening the list menu moves focus into
       it, so it works from a keyboard; "2 kg" with nothing after it stays one row named "2 kg";
       and a settling tick whose row was put back meanwhile (a restore from the field, a
       housemate's untick) is let go once the server has the tick, instead of staying struck.
265. **Shopping rows lose the "added by" avatar; the item sheet names who added it** (Lukas
     2026-11-20; → SPEC §3.1, §3.2, #264). In a household of two the small member circle on every
     row is noise, and it took the space next to the quantity. Editing an item now shows "Added by
     {member}" under its name, or nothing when that member has left. Who **ticked** a row still
     shows: the settle in their colour and the live notice; a ticked checklist row (plan 36 step 2) keeps the ticker's avatar. The sketch's shopping rows draw no avatar either.

266. **A gear in Home's top-right corner opens Settings; the faces stop being a button**
     (Lukas 2026-11-20, sketch `design/sketches/settings-access.html`; → SPEC §2). Amends #57
     and #81, which kept a gear off Home and made the household's faces the door, and #214,
     which put those faces in a pill with a chevron. People did not find Settings behind a
     picture of their housemates. Now a round 38px card-surface link with lucide's `Settings`
     (19px, stroke 1.9, `--text-3`) sits at the header's `top: 0; right: 0`, above the raccoon's
     ears and above the raccoon in z-order, named "Settings" from the catalog. Only Home gets
     one; no other tab changes.
     - **The faces stay as a picture**: the same 28px `AvatarStack` under the greeting, no
       surface, no chevron, no link, rings cut from `--bg` since they now sit on the page. A
       `role="img"` named "Household: {names}" (a catalog function) keeps the housemates
       announced, since Home is still the only screen that names them.
     - **The header grows from 170px to 182px.** The raccoon is 136px tall at `bottom: -2px`, so
       a short greeting is the worst case: with German's "Guten Tag," on one line the header
       stays at its minimum, and at 170px the raccoon's picture started at page y 44 while the
       gear ends at 46. Measured over all 71 Home raccoons: in 36 the art comes within 10px of
       the picture's top under the gear's column and in 7 it touches it, so the gap has to
       come from the header, not the art. 182px gives 10px in the worst case;
       `tests/e2e/home.spec.ts` checks at least 8px in English and German (it read −2 at 170).
     - **One round button, not two**: Expenses' ••• menu was the same 38px circle, so both now
       use `ui/RoundButton` (an `<a>` with `href`, a `<button>` without, like `Button`) rather
       than a second copy of its styles. Expenses' button gains the 0.97 pressed state; its
       colour stays `--text-4`, and Home sets `--text-3` on its gear.

267. **Display names are 20 characters, and Home's greeting hyphenates** (Lukas 2026-11-20;
     → SPEC §1.3, §2). `DISPLAY_NAME_MAX` 40 → 20 for onboarding (create and join) and the
     profile sheet, client `maxlength` and server guard alike; `HOUSEHOLD_NAME_MAX` stays 60.
     Home greets you by name in 30px type in the column left of the raccoon, which has room for
     about ten letters a line, and 40 characters could run the greeting down past the raccoon.
     No migration: a longer name already saved stays until its owner next edits the profile,
     and the sheet then asks for a shorter one. The name in the greeting's `h1` gets
     `hyphens: auto` (with `overflow-wrap: anywhere` as the last resort), so one long word
     breaks with a hyphen ("Bartholo-mäus") by `<html lang>`, which the server sets per member
     locale. Only the name: on the whole `h1`, Linux Chromium split the greeting itself into
     "Good after- / noon," in the English baseline. A browser with no hyphenation dictionary
     for a made-up name falls back to the mid-word break; no JS hyphenator.
268. **Lists, step 2: checklists, whose ticks stay until "Start over"** (plan 36, approved by
     Lukas 2026-11-20; → SPEC §3.7, DATA-MODEL `stores.kind`, sketch [L4] [L6]). `stores.kind =
'checklist'` is written by the New list sheet's switch and the ⋯ sheet; no migration (0023
     added the column). The calls made while building it:
     - **One SQL condition says "not shopping"**: `notOnChecklist()` in services/shopping.ts, used
       by the nightly sweep, Home's stat tile and `listOpenItems` (the rows a recipe matches).
       "Other" (no list) counts as shopping. `defaultStoreId` is the first **shopping** list, so a
       pour-in or a quick add with nothing picked never lands on a checklist, even one at the top
       of the order; a pour-in aimed at one is redirected there too.
     - **Changing the kind rewrites no rows.** A bought row and a ticked row are the same columns,
       so `setStoreKind` updates one cell and the plan's two conversions fall out: bought rows
       stay ticked on a checklist; a checklist's ticks land under "{n} bought" and the next sweep
       takes them. The sheet asks only when rows would move (`ticked > 0` and the kind changed);
       otherwise Save just saves.
     - **Start over's undo is carried by the browser**: `resetList` answers with the ids it
       unticked and their `checkedAt`/`checkedByMemberId`, and `undoReset` writes them back. The
       server trusts none of it: only rows of that checklist, still unticked (a row re-ticked
       meanwhile keeps its new tick), a ticker from this household (else nobody), a time not in
       the future. No server-side undo state, like the shopping tick's undo.
     - **A checklist tick publishes `changed`, not `checked`**: the other phone refetches and
       draws the tick with its avatar, without the shopping settle or a "{member} got
       **Passports**" notice (that verb is shopping's). Start over publishes a `reset` event,
       which the client treats as a silent refetch.
     - **The opened checklist's field offers no suggestions** (the sketch draws none), and a
       checklist add neither writes `shopping_suggestions` nor respells a known name, nor puts a
       ticked row back: "Towels" typed twice is two rows, as typed.
     - **"Other" comes before the checklists**, not last: it is shopping that lost its list.
     - **Checklist rows drag, ticked ones included** (`reorderItems` takes every row of a
       checklist): a tick never moves a row there, so its order is all of its rows.
     - **Delete stays in Manage lists** (#264; moved into the list's sheet by #273), now with "Its {n} items are deleted with it." for a
       checklist; its tile there is terracotta, and the sage "add field starts here" tint moved
       from "the first row" to "the first shopping list".
     - **The segmented control takes an icon per option** (`ui/SegmentedControl`), for the
       "Shopping list | Checklist" switch; the label stays the accessible name.
     - **The demo seed has a checklist** ("Vacation packing", three of six ticked by both
       members), so the overview and the visual baselines show one.
     - **Assumed, still not confirmed by Lukas:** the tab name "Lists" / "Listen" (#264).
269. **Quick add reads the amount at either end of the line, and a chip shows it first** (plan
     37, agreed with Lukas 2026-11-20; → SPEC §3.1). `parseQuickAdd(text, known)` no longer leans
     on the recipe parser: seven ordered rules, the plan's 119-line contract in
     `utils/lists.test.ts`, every line passing as written (none changed). The calls made while
     building it:
     - **"119 cases" is 114 typed lines plus 5 against known names**; the test asserts the sum.
     - **Rule 1's known names are the same 250 the field already holds** (`listItemNames`, most
       recent first), on the client and in the action, so the chip and the server can't disagree
       about a name; a name older than that can be split again, and the chip shows it.
     - **The action parses again and trusts only `literal`** from the browser: the line, whitespace
       collapsed, becomes the name. Its suggestion row is written by the ordinary add, which is
       what rule 1 reads next time.
     - **On a checklist a literal add is not remembered**: checklist adds write no suggestion
       (#268), so the chip comes back for the same line there. Kept, rather than teaching the
       shopping vocabulary from packing lists.
     - **The chip refocuses the field after a tap, not after a key press**, so a keyboard user can
       press it again; its type stops at 18px (`min(var(--fs-14), 18px)`) so the field stays one
       line at 200% text.
     - **`pkg`, `pkg.` and `stueck` joined `UNIT_ALIASES`** (recipes read them too); the Deka
       factor stays in `utils/lists.ts`, since a recipe line does not convert.

270. **Impressum and Datenschutz are the deploy's text, in two variables, rendered without
     `{@html}`** (Lukas 2026-11-20, "as sketched" in `design/sketches/settings-access.html`;
     → SPEC §13). `LEGAL_IMPRINT` and `LEGAL_PRIVACY` hold the operator's own words; each page
     exists only while its variable has text, otherwise `/legal/<page>` is a 404 and every link
     to it hides, like email sign-in without SMTP (#179): someone else's install must never
     show this one's address. Variables, not files: Coolify takes multi-line values, there is
     no volume to mount a file into on the test app, and a literal `\n` is accepted for a
     setting that only takes one line. The text is never in the catalog and never translated
     (like household content); the title and the links are. The format is a small subset
     parsed by `utils/legal-text.ts` into blocks that Svelte renders as elements: blank line =
     paragraph (its line breaks kept, for an address), `## ` (also `#`, `###`) = heading,
     `- ` (also `* `) = list item, a plain line under an item continues it, and bare `http(s)://`
     and email addresses become links (`mailto:`, web links open in a new tab). No Markdown
     dependency and no `{@html}`, so `<script>` or `javascript:` in the text is shown as text.
     The routes are one `legal/[page=legal]` outside `(app)`, public signed in or out, without
     a tab bar; `guards.test.ts` now lists every page outside `(app)`/onboarding with its reason.
     Back follows `?from=` (`settings`, `login`, `invite-<CODE>`) from an allow-list, built
     from a known shape and never copied from the query; anything else falls back to Settings
     for a member and sign-in for anyone else. The cross-link keeps a valid `from`. The e2e
     server sets both with invented text (`scripts/e2e-legal.ts`); the unset half is tested
     against the real `load`s with the environment mocked (`tests/integration/legal-pages`).
271. **A list's count and its open button are one pill** (Lukas 2026-11-20; → SPEC §3.1, §3.7,
     plan 36, sketch `card`). A shopping list's header used to end with the count ("4") beside a
     boxed two-arrows button: solid, but two unrelated things side by side. Now one pill at the
     right edge, `ui`-tokened (`--r-chip`, `--sunken`, the count's ink and step), "4 ›", or a sage
     ✓ and the chevron once everything is bought, is the link that opens the list; its name says
     the count ("Open Grocery, 4 to get"). A checklist's row ends in the same pill holding the ring
     and "5/12", so both kinds end the same way (`shopping/OpenPill`, a link on a card, a plain
     span inside the checklist row, which is already the link). "Other" can't be opened and keeps
     its bare count. The fold chevron stays after the name; checked at 390 px and at 200% text,
     where the name truncates and the pill does not. No version bump: `dev` is already at 0.5.0,
     above the last tag.
272. **The remembered-list line says the list first and offers "Keep here"** (Lukas 2026-11-20;
     → SPEC §3.1). Typing "Gurke" showed "Gurke kommt wie beim letzten Mal zu Einkauf.", which
     read as the app overruling him rather than as "this goes to another list". The automatic
     move stays exactly as `listTarget` decides it; the line now reads "Kommt auf **Einkauf**,
     wie letztes Mal." / "Goes on **Grocery**, like last time." and ends in a text button "Hier
     lassen" / "Keep here". **It holds for the line being typed, not the whole visit**: a
     `keep` flag in the field, cleared when the field is emptied (an add empties it). Holding
     it for the visit like a menu pick would quietly switch the remembering off for every
     later name, which is not what one tap on one line says. Nothing is written until the add,
     and the add remembers the kept list as any add does. The line sits in a polite live
     region (it had none) and runs as text, so at 200% the button wraps like a word.
273. **In Manage lists a list's row opens its sheet, and delete lives in the sheet** (Lukas
     2026-11-20; → SPEC §3.4, amends #264). The row was an inline name field, "very small"
     between the icon, the count and the buttons, the icon could not be changed there, and the
     real editor only opened from the ⋯ of an opened list. Now the row (icon, name, count, a
     right-pointing chevron) is one button that opens `ListSheet` for that list; the reorder
     arrows stay, set apart by a hairline so three chevrons don't read as one control; the bin
     left the row. The sheet ends in a **Delete list** row like the item sheet's, behind the
     confirms Manage lists already had (a shopping list's items to "Other", a checklist's rows
     deleted and counted). The same sheet opens from both places; after a delete from an opened
     list the overview opens, from Manage lists it stays. "Add a list" opens the sheet too.
     **Editing a list now needs JavaScript**, like the item sheet [3a]: the inline rename was the
     only no-JS path, and no other sheet in the app has a no-JS fallback; the arrows still work
     without it. The delete posts the shared `deleteList` action and does not re-run the page's
     load itself (an opened list would 404 before it could leave). `listStoresWithCounts` gained
     `checkedCount` for the sheet's kind confirm. The catalog lost `stores.rename`,
     `stores.remove` and `stores.addButton`. No version bump: `dev` is at 0.5.0.
274. **Manage lists lost its subtitle and most of its help** (Lukas 2026-11-20; → SPEC §3.4).
     "In the order you walk through town" is gone (key and rendering), and the help keeps only
     the sentence about order: "The overview follows this order, and the add field starts on
     the first shopping list." / "Die Übersicht folgt dieser Reihenfolge, und das Eingabefeld
     beginnt bei der ersten Einkaufsliste." Tapping a row, the arrows and "Other" explain
     themselves on the screen.
275. **"Other" is a list you can choose, with three dots, and it is not remembered** (Lukas
     2026-11-20; → SPEC §3.1, DATA-MODEL). Other only ever filled when a list was deleted or
     through the item sheet's chip; the add field's menu did not offer it, and its card drew
     the default basket, so it looked like Grocery. Now the menu ends in **Other** (before
     "New list", also while its card is hidden), and Other wears `OTHER_ICON`, Lucide's
     horizontal ellipsis, through `ListIcon`; it is deliberately **not** in `LIST_ICONS`, so no
     list can pick it and the icon column can never hold it. In the browser the pick is
     `OTHER_LIST_KEY`, which `listTarget` returns as `storeId: null`; the field then posts an
     empty `storeId`, which the action already read as "Other, on purpose" (a missing field is
     "no choice"). The field now always posts `storeId` once hydrated, so a null target is never
     confused with "let the server decide". **Other is not remembered**: `shopping_suggestions.
store_id` NULL already means "no memory" (a deleted list), and telling the two apart would
     need a sentinel column or value for a list that doesn't exist. So a name added to Other
     writes NULL there, like today, and next time starts on the first shopping list. The card
     stays hidden while empty and stays out of Manage lists. The item sheet's list chips are
     text only, so they gained no icon.
276. **The add field adds up the same thing on the same list, with `addOnto` shared with
     recipes** (Lukas 2026-11-20; → SPEC §3.1). "Gurke x3" twice wrote two rows; a recipe's
     pour-in already merged them. One helper, `addOnto(row, extra, typed)` in
     `utils/shopping.ts`, now decides for both: `combineAmounts` adds where it can (merge);
     otherwise a recipe leaves the row as it is (have, unchanged), while a **typed** line gives
     its amount to a row that had none (set: the person just said how many), changes nothing
     when it has no amount (have), and stays a row of its own when the amounts can't be added
     (apart: 3 pcs and 500 g was typed on purpose). `planAdds` calls it with `typed` false.
     `quickAddItem` looks only at **open** rows on the **target** list (Other included,
     checklists skipped), first in walking order, before the existing put-back-from-bought
     rule; so an open row beats a bought one. It returns an `effect` (`added`, `restored`,
     `toppedUp`, `already`) with the row's name and amount, and the field shows a line under
     itself for the last two, because no new row appears to show it ("**Gurke** was already on
     the list, now **×6**." / "**Gurke** war schon auf der Liste, jetzt **×6**.", "… is already
     on the list." / "… steht schon auf der Liste."). That line, not a toast: the field already
     has a polite live region for the remembered-list line, and the toast slot belongs to
     housemates' changes. **Push and live follow the recipe precedent**: a top-up pushes as a
     top-up (`toppedUpCount: 1`, "topped up", not "added") and publishes `added` so other
     screens refetch; "already" changed nothing and publishes nothing. The sheet's rename does
     not merge.

277. **A task can be done together, and who did it is corrected after the tick** (Lukas
     2026-11-20; → SPEC §5.3, §5.4, §5.8, DATA-MODEL `task_completions.groupId`, sketch
     `design/sketches/task-done-together.html`). The celebration modal gains a **Who did it?**
     row: one face per member, the credited ones on; a tap adds or removes a person and saves
     at once. That one control is "done together", "somebody else did it" and "my task, done
     by my housemate". **Why after and not before**: most ticks are your own task done by you,
     so a question before every tick would cost a tap to confirm a right guess. **The question
     before the tick stays** for other people's tasks (#116), unchanged, because there the app
     has no good guess and a silent wrong credit is the worse error; it picks one person and
     has no "together" answer, so sharing lives in one place. **Points are split and rounded
     to the nearest whole point each** (20 by three is 7, so 21 in all): rounding down would
     make sharing cost points; at least 1 each for a task worth something. **Storage**: one
     row per doer with a shared `groupId`, so every points sum is untouched and only the
     feeds and counts group. Changing the doers is undo plus log-again in one transaction,
     keeping the id, the moment and the next due date. **Rotation**: alone from the doer
     (#116), together from the assignee. **The standings line shows the gap** ("5 points ahead
     of Elisabeth"), not two totals, and is always the reader's own. **Reassign is one row**:
     direct with a single other choice, a list ("Who takes it?", Anyone included) with more,
     instead of a row per housemate. **Not built**: correcting the credit later from History.

278. **Lists screens: what the review of 2026-11-20 changed, and what a second tap may do**
     (review of the day's ten PRs; → SPEC §3.1, §3.7, `tests/e2e/shopping.spec.ts`). Eleven
     findings on the client side of Lists, each read again and reproduced in a journey before
     it was fixed; all eleven were real and small enough to fix. **The kind-change confirm
     sits on the form's submit, not on the button**: turning Save into `type="button"` left
     the form with no submit button, so Enter in the name field submitted without asking and
     a checklist's ticks were swept that night. `enhance` cancels the submit and raises the
     confirm; the confirm's yes lets exactly one through. **One add at a time**: since the
     same name adds up (#276) a double tap doubled the amount, so `QuickAdd` ignores a submit
     (and a suggestion tap) while one is on its way. A flag, not a disabled +, because a
     disabled button would drop the phone's keyboard; the server is untouched. **An
     optimistic tick is released only by the latest tap** (`shopping-ticks` `hold`): each
     write to a row takes a number, and an answer whose number is no longer the row's does
     nothing. That covers tick then untick on a checklist, a new tick while Start over is
     still out, and an untick's answer arriving under a new settle on a shopping list (same
     flaw, found while fixing the first two). **Targets**: the amount chip's ellipsis moved to
     an inner span, because `overflow: hidden` clipped the `::after` that makes it 44 px; the
     Manage lists icon got the same `::after`. **A suggestion's list name gives way first**
     (at most 45% of the row, ellipsis), so a 40-character list name cannot squeeze the
     item's name out. **Small ones**: the menu opens with focus on the current list (one
     selector list answered with the first row); the menu counts a settling row as got, like
     the header; Start over moves focus to the first row's circle instead of dropping it;
     a ticked checklist row says who ticked it in its accessible name (`row.editTicked`, new
     copy in both languages). **Left alone**: text typed while an add is still on its way is
     cleared with the answer, as before; it needs a slow connection and a fast typist, and
     holding the line back is the smaller surprise than adding half of it.

279. **Lists data, after the review of 2026-11-20: a put-back is an add, a top-up that changes
     nothing is none, a moved row goes to the end** (→ SPEC §3.1, §3.2, §3.5, DATA-MODEL
     `shopping_items`). Six findings on the server side of the Lists rebuild (#264, #268,
     #276), each checked again with a test before deciding.
     - **Fixed: the add field putting a bought row back pushes "added".** Since #264 typing
       "Milk" again restores the bought row, and only the live `unchecked` event went out, so a
       housemate with the app closed heard nothing. `quickAddItem` now calls
       `notifyShoppingAdd` with one item for `restored`. The live event stays `unchecked`.
     - **Fixed: the restored row is "Added by" whoever put it back** (`addedByMemberId`), since
       the sheet shows that line (#265). `createdAt` is left alone: nothing shows it, and it is
       only a tie-break. Unticking by hand changes neither and pushes nothing.
     - **Fixed: a merge that leaves the amount as it was is `have`.** `combineAmounts` rounds
       to two decimals and stops at 99,999, so "Mehl 4 g" onto 1 kg came back as a merge to
       1 kg: the field said "now 1 kg" and a "needs more" push went out. Decided in `addOnto`,
       so the recipe pour-in and the picker's preview agree with the field.
     - **Fixed: a row the sheet moves to another list lands at its end** (`updateItem` writes
       `nextItemSortOrder` when the list changed). It kept its old number, which could tie with
       any row there and put it at the top. An edit that stays on the list keeps its place.
       **Left:** its tick moves with it, so a bought row moved onto a checklist arrives ticked.
       That is #268's rule ("a bought row is a ticked row"), and one tap undoes it.
     - **Fixed: the seed numbers a list it adds after the lists the household has**, as
       `createStore` does, instead of from 0 (demo lists) and 3 (the packing list).
     - **Left: shopping list → checklist does not renumber.** After a drag on a shopping list
       a bought row can share a `sortOrder` with an open one, and as a checklist the two then
       sort by `createdAt`. That needs a drag while something bought today is still under
       "{n} bought", then a change of kind; the order that results is stable, nothing is lost,
       and the first drag on the checklist renumbers every row. Any renumbering would also
       have to choose between "in place" (#268) and "bought last", which is Lukas's call.
     - **Not here:** a double submit of the add field is guarded on the client (#278).

280. **Changing who did it rewrites the completion, not the task** (review of #277, 2026-11-20;
     → SPEC §5.4, DATA-MODEL `task_completions`). #277 built the faces as undo plus log-again,
     which read the task row as it was _then_ back from the browser and as it is _now_ from
     the database. Four ways that went wrong, each reproduced in
     `tests/integration/tasks.test.ts` before the fix: a task edited on another phone between
     tick and tap was re-priced (and deleted, if edited into a one-off); a reassign or a
     second tick in between was reverted; a task deleted in between came back; and a crafted
     post could re-credit an old completion, split one in two through a doer's row id, or
     mint points from a made-up one-off. **Now** `setCompletionDoers` replaces the group's
     rows and nothing else: points come from the snapshot's price, accepted only when it
     splits into the shares that were logged; the snapshot must name the completion's own
     task; the group is found by `groupId` alone; and a completion more than a day old stands
     (the pop-up is open for seconds, a day covers a phone left on it overnight). The task
     gets one column written, the assignee, and only while it is where this completion left
     it. **Otherwise the credit still changes and the turn is left alone**, rather than
     refusing: the person tapping is right about who did it, and the housemate who reassigned
     is right about who is next. A deleted task's completion can be re-credited too; the
     pop-up just loses its "Next due" block. **Left alone on purpose**: Undo trusts the same
     browser-carried snapshot with no window (its comment in `services/tasks.ts` says why,
     and it can only give back what the edit sheet could set); and `splitPoints` keeps its
     1-point floor, so five people sharing a 1-point chore make 5 points. That is 4 points
     too many at the very worst, needs the whole household to tap themselves in, and the
     alternative is #277's rejected "helping scores nothing". **The pop-up reads out
     properly**: faces are `aria-disabled` instead of `disabled` (a disabled button drops
     focus, and hid the last face from screen readers), named by the visible word ("You"),
     the last one described by a hidden line; a `role="status"` line announces the redrawn
     result; the error is a `role="alert"` outside both forms. The reassign list in the task
     sheet moves focus in and hands it back. German "durch 3 geteilt" became "auf 3
     aufgeteilt", the word the expenses use.

281. **The gear answers on 44px, the legal text says its language, and an address ends where
     the writer meant** (review of #266 and #270, 2026-11-20; → SPEC §2, §13). Four low
     findings, each checked with a test first, all four kept because each fix is a few lines.
     **Tap area**: `RoundButton` stays 38px to look at (#266) and gains an invisible 3px rim
     (`::after`, `inset: -3px`), so it answers on 44px. A pseudo-element and not padding with a
     pulled-back margin (as `LegalLinks` does), because the button is a flex item on Expenses
     and absolutely placed on Home, and the rim changes neither layout. Nothing else that
     answers a tap is within 3px: on Home the raccoon starts 10px below (#266, now asserted in
     `home.spec.ts`), on Expenses the open menu starts 8px below. **Not 48px**: the raccoon's
     10px gap is the budget, and half of it would go. **`LEGAL_LANG`**: the legal text is
     never translated, so on an English screen a German Impressum inherited `lang="en"` and a
     screen reader read it with English sounds. The text now carries its own `lang`, from an
     optional `LEGAL_LANG`, **German when unset or not a language tag**: an Impressum is a
     German-language duty and the one deploy there is writes German, so it sets nothing. One
     variable for both texts, not one each: nobody writes the two in different languages. Not
     guessed from the text: a detector for a few hundred words is a dependency for something
     the operator knows. The e2e server's made-up text is English and sets `en`. **Quotes**:
     an address ends at any quote mark („ “ ” ‚ ‘ ’ « » ‹ ›), not only the straight ones, so
     an address written in German quotes no longer keeps the closing one and leads nowhere. A
     real address with a bare typographic quote in it is cut short; none is known, and it is
     written percent-encoded. **Brackets**: a closing `)` or `]` is the sentence's only when
     the address has more closing than opening ones, so `…/Datenschutz-Grundverordnung_(EU)`
     stays whole and `(siehe https://…)` still loses its bracket. **Left as it was**: email
     addresses, whose pattern already ends on a letter.
282. **A guest is a ledger person and nothing more** (plan 38 step 1, 2026-11-21; → SPEC §11.15,
     DATA-MODEL "ledger_people"). The row plan 29 prepared (`kind = 'guest'`, `memberId` and
     `userId` NULL, → #168) gains three columns in one migration (`0025`): `includeInNew`,
     `removedAt` and `shareToken`, the last unused until step 2 so the schema changes once.
     A guest's `name` and `color` are the truth, not a snapshot. **Guests and former members
     are both `memberId IS NULL`, and they are not the same**: `ExpensePerson` says `guest` and
     `removed`, and every place that read "no member" as "has left" was looked at. The roster
     is members, then active guests, then former members and removed guests. Pickable: members
     and active guests always, anyone else only while owed or owing (a removed guest is square
     when removed, so only an edit could bring them back). The "Former member" tag becomes
     "Guest" for a guest. A **series** may name an active guest (removing them stops it, as
     leaving does a member's, through the same `stopSeriesOf`), never a former member or a
     removed guest. A **removed guest** may not be named in a new expense or payment, but an
     edit of an old row that already names them keeps them (`peopleIn`'s `keep`), or the
     dinner they shared could never be corrected. Remind and the default split already read
     `memberId IS NOT NULL` and needed no change.
283. **Guests stand outside the default split, and "Include in new expenses" only adds to an
     equal one** (plan 38; → SPEC §11.5, §11.15). `setSplitDefault` and the weights only know
     current members, so a guest can never get a `defaultWeight`, and the split sheet's "Make
     this the household default" is not offered with a guest ticked in (it already required
     every ticked person to be a member). The switch is stored as set, whatever the default,
     and read only by `draftFromDefault` under an equal default (or the equal fallback): with a
     % or shares default it is disabled in the sheet and the guest is simply left out, since a
     percentage nobody agreed to would otherwise be invented. Recurring series ignore it.
284. **Who pays whom is simplified across guests too** (plan 38; → SPEC §11.6, §11.15). One
     ledger, one `settlePayments` over everyone, so the card may say "Jonas owes Elisabeth"
     although Jonas only shared costs with Lukas. The sums are right either way, and keeping a
     guest's debts with the people they shared with would be a second, pairwise rule the app
     deliberately doesn't have (#167). Open with Lukas in the plan; built as the plan assumes.
285. **A guest's name follows the member rules, compared without case, and the colour is the
     app's** (plan 38; → SPEC §11.15). Trimmed, at most `DISPLAY_NAME_MAX` (20) characters,
     refused when any member or active guest already has it in any case: two "Jonas" rows can't
     be told apart in a picker. A removed guest frees the name; adding it again makes a new
     person, never the old one. The colour is `member-colors` `leastUsedColor`: the first
     palette colour no member or active guest wears, else the least worn, ties in palette
     order, so a sixth person still gets a colour. Members renaming themselves are not checked
     against guests: a member's profile is theirs, and the clash is the household's to notice.
     At most 10 active guests (`GUESTS_MAX`).
286. **"Someone else…" is an option that never stays picked, and a guest is reached from the
     card by their name** (plan 38; → SPEC §11.3, §11.2, [G1]–[G5]). A `<select>` can't hold a
     button, so the payer picker's last option opens Add a guest and puts the select straight
     back on the current payer; only an added guest changes it, so closing the sheet changes
     nothing. Add a guest is its own sheet and form, mounted outside the add sheet's form
     (forms don't nest). On the balance card a guest's avatar and name are one button with a
     chevron to their sheet; on a one-person card about a guest, "Jonas's page" stands where
     Remind would, **in both directions** (owed and owe), not only where Remind would have been
     (owed): the sheet is where the guest's link will live, and you may want it either way.
     Removing a guest confirms in a centre modal like removing a member, naming the series it
     stops, and is disabled with a reason while a balance is open (checked again in the
     service, inside the transaction). The card's rows now **wrap**: at twice the text size an
     avatar, a name, the amount and Settle up no longer fit across 390px, which no screen had
     shown before because the visual household's card has a single payment; Settle up drops
     under the row instead of pushing the page sideways.
287. **A third e2e account, `guests`, seeded with the weekend with Jonas** (plan 38; → TESTING
     "End-to-end", `tests/e2e/accounts.ts`). The visual screens of a guest need a household with
     one, and adding Jonas to the shared seed would have changed every Expenses baseline and the
     numbers the expense journeys read. `scripts/seed.ts --guests` spends the sketch's four
     expenses (hut, groceries, dinner, fuel paid by Jonas) in place of the ordinary week and
     its series, so the card reads "Elisabeth and Jonas owe you €299.80" as in [G3]. Screens
     with `account: 'guests'` in `tests/visual/screens.ts` run under that account's session;
     nothing mutates it. The guest journey runs in `owner`'s household and removes its guests
     again, with an `afterEach` that deletes them from the database if it fails half-way.
288. **A guest's link token is stored readable, made on first use, and looked up by its index**
     (plan 38 step 2, 2026-11-21; → SPEC §11.15, DATA-MODEL "ledger_people"). 32 random bytes
     as base64url (43 characters) in `ledger_people.share_token`, unique. Readable rather than
     hashed, so any member can show and copy the same link again from the guest's sheet; a hash
     would need a new link every time someone wants to resend it. The secret it guards is a
     guest's own tally, and the household already sees it in full. It is made by the first
     Share link or Copy (`guestShareToken`), not when the guest is added, so a guest nobody
     sends a link to has none. The page finds the guest by the unique index alone
     (`guestPage`), after a shape check, so there is no compare to time. The token reaches the
     household's own pages as `ExpensePerson.shareToken`, for active guests only; the page's
     data is built field by field and carries no id at all.
289. **The guest's page knows no session, offers no install, and is kept out of indexes and
     caches** (plan 38 step 2; → SPEC §11.15, ARCHITECTURE routing map). `/g/<token>` sits
     outside `(app)`, beside `/j` and `/legal`, on `PUBLIC_PAGES` with its reason.
     `hooks.server.ts` does not look up a session on `/g/` at all: the page is the same for
     whoever holds the link, a member opening it included, so it speaks the request's language
     as for a signed-out visitor. The same hook sets `X-Robots-Tag: noindex, nofollow`,
     `Referrer-Policy: no-referrer` and `Cache-Control: private, no-store` on every `/g/`
     response, the 404 included, and leaves app.html's manifest link out, so the browser offers
     no "Add to home screen" for the household's app. The service worker is left as on every
     page: it never caches a page (network first, → #56). The theme is the device's, or the
     theme cookie if that device has one, as on every page.
290. **A dead link names nobody** (plan 38 step 2; → SPEC §11.15 [G8]). An unknown token, a
     replaced one and a removed guest's are one answer: status 404 and "This link no longer
     works", from `routes/g/[token]/+error.svelte`, with no name, no household and no hint which
     of the three it was. Whoever holds an old link, after a falling-out say, learns nothing
     from it.
291. **Share falls back to Copy, Copy to a field; the legal links lead back to the page** (plan 38
     step 2; → SPEC §11.15, §13). The first Share or Copy has to fetch the token before it can
     share or copy, and a browser may refuse either that long after the tap: Share then copies,
     and a refused copy shows the link in a field to copy by hand, rather than failing quietly.
     Closing the share sheet is not a failure. The page's Privacy · Imprint links carry
     `?from=guest-<token>` (`utils/legal`, parsed strictly to the token's shape like an invite
     code), so back from them returns to the guest's page instead of to sign-in, which a guest
     has no use for. The token then sits in that page's address too; it is the guest's own
     history, and the referrer policy keeps it from going further.
292. **Lukas's notes on the guest page, and the review of plan 38** (2026-11-21; → SPEC §11.15).
     The page's corner shows the deploy's real app icon, not the sketch's placeholder square
     (the root layout hands every page `icons`, the stage's icon folder, → #236). A quiet
     **Get the app** card under the list opens this deploy's sign-in and a **No thanks** whose answer
     lives in `localStorage`: a guest has no account to store it on, and losing it only means
     the card comes back. The German footer reads "Schreibgeschützt … verwalten diese
     Abrechnung" (my reading of Lukas's "Read-only"), the switch says what it does ("Added to
     every new expense automatically"), and the link box no longer adds "Nothing else from
     your household". The review found four things worth fixing: **one Escape closed two
     stacked sheets**, because the sheet that took it never called `preventDefault()` and the
     browser then closed the dialog underneath as well (`BottomSheet`, `CenterModal`; older than
     plan 38, which only added more stacks); **a removed guest could owe again** once an old
     row was edited, deleted or restored, and then could not be settled, so `peopleIn` now lets
     a removed guest be named while their balance is not zero, as the settle sheet already
     offered; **the first Share on an iPhone could not share**, since Safari drops the tap's
     permission across the token round trip, so the sheet now makes the token when it opens
     (amends #288's "on first use"), and Share keeps the buttons busy until the system sheet
     closes; and the guest page's error screen now tells a dead link (404) from the server
     failing. Kept as they are: a member may still rename themselves to a guest's name (#285),
     and the service worker still registers on the guest page (#289).
293. **Coming back from a holiday cuts the holiday out of the calendar** (2026-11-22; → SPEC §5.5,
     DATA-MODEL `members`; amends #33/#47/#78, which only hid overdue while away). Before, the
     day after the return date every task that fell due during the holiday was overdue with its
     old date: a wall of red and a morning of overdue nudges. Now a new `members.awaySince`
     (stamped when the pause goes from off to on, kept while the return date changes) marks the
     start, and on the first day home R (`awayUntil + 1`, or today when the pause is switched off
     early) the returning member's own tasks due in `[awaySince, R)` move to
     `R + min(dueDate − awaySince, 7)`: order kept, nothing pushed more than a week out, reminder
     flags reset as with a snooze. "Anyone" tasks don't move (the others had them all along, as
     #33 says), nor do undated one-offs, tasks already overdue when the holiday began, or tasks
     due from R on. **Where it runs:** a natural return has no event, so `settleReturns` runs
     lazily wherever a return could first be seen: at the top of `sendTaskReminders` (before any
     nudge is judged, rather than as a separate cron job that could run after it on the same
     tick) and at the start of the `(app)` layout load. That one covers the pages too: every
     task screen's load awaits `parent()`, and SvelteKit runs the layout's server load for it
     even on a client-side navigation whose response skips the layout's data (its data
     handler, `runtime/server/data/index.js`), so the page reads the settled rows on a fresh
     clock. A first build also settled again in the Home and Tasks loads on that wrong premise;
     the review removed it. It costs one small read when nobody is coming home, and it is idempotent: the
     member's columns are cleared first, conditionally on the `awayUntil` that was read, so only
     one caller ever shifts. `setAway` settles a pause that ran out before it touches the row.
     **Legacy pauses** (set before this column existed, `awaySince` NULL) have no start to measure
     from: they move nothing and are only cleared, as before. Tasks have no archived or
     soft-deleted state, so there is nothing else to exclude. Hint under the date picker: "Tasks
     that come due while you're away move to after you're back." / "Aufgaben, die in der Zeit
     fällig werden, verschieben sich auf die Tage nach deiner Rückkehr."
294. **The sign-in code mail is multipart: the same plain text, plus an HTML part** (2026-11-22;
     → SPEC §1.1, ARCHITECTURE "Email"; amends #179, which sent text only). Lukas wanted a nicer
     mail and picked the "green banner" layout: a sage band with the app icon, wordmark and
     tagline, then a white card with the code in a sage-tint box, a terracotta "works for 10
     minutes" pill and the "didn't ask for this?" line (`lib/server/sign-in-mail.ts`). The
     plain-text part is unchanged, word for word, so filters and text-only clients see what they
     saw before. **Colours are literal copies of app.css's tokens**, light and dark, since no mail
     client reads the app's stylesheet; the file is `.ts`, outside the design-token test's reach,
     and says so at the top. Tables and inline styles, because Gmail and Outlook drop most of a
     `<style>` block; that block only holds the `prefers-color-scheme: dark` overrides and the
     hidden preheader. **The icon is an inline CID attachment**, not a URL to the server: opening
     the mail loads nothing and tells no one it was opened, and it works before a deploy has a
     public address. `icon-192.png` is imported with `?inline`, so it is bundled into the server
     build and there is no path to resolve in the container. With images blocked the band still
     reads (green, white wordmark). Web fonts are only named: Fraunces and Figtree where
     installed, else Georgia and the system sans. The code's digits fall back to Palatino rather
     than Georgia, whose old-style figures make six digits hard to read off. The outbox records
     the HTML and which attachments went along (not their bytes); the dev console still prints
     the text part.
295. **New tagline: "Little helpers for every day." / "Kleine Helfer für deinen Alltag."**
     (Lukas's call, 2026-11-22; replaces "Every chore, organized", which #211 kept for the time
     being). A nod to the raccoons, and German gets its own line instead of reusing the English
     one. It shows on the login page, in the sign-in mail's band, the meta description and the
     web manifest (English: the manifest isn't localized).
296. **A household holds eight people, not five: three more member colours** (2026-11-22;
     → SPEC §1.3–1.4, DESIGN-SYSTEM "Members"; amends #186). The cap was never a number: no two
     members share a colour (`color-taken`), so the palette _is_ the household's size, and five
     was tight for a shared flat or a bigger family. Added **teal `#478A8C`, indigo `#6E70A8`,
     rose `#B9666F`** — the hue gaps between the five earthy ones, the same muted weight, white
     initials at 3.98 / 4.62 / 4.04 : 1 (sage is 3.79). Appended, so `firstFreeColor` and a guest's
     `leastUsedColor` still reach for the first five first. **Why eight and not more:** every
     screen that lists the whole household was walked at eight on a 390px phone (a new
     `fullhouse` e2e/visual account, `--full-house` now seeds six stubs). Rows and sheets
     (assignee picker, split sheet, roster, leaderboard, chore split, cook chips) take any count;
     three things broke and were fixed — the **colour picker** ran off the screen (now two rows of
     four), **"Who did it?"** squeezed names to "Elis…" (past five it wraps into rows of four),
     and the **standings strip**'s stack of eight left its text four lines tall (`AvatarStack`
     `max={5}`: four faces and "+4"). Past eight, the palette stops being tellable apart at a
     glance — blue/indigo and sage/teal are already the closest pairs — so a ninth colour would
     cost more than it gives. A **full household** now says so on the join screen and refuses
     the join as `household-full`, instead of greying every swatch and answering "colour taken".
     The podium (`tasks/Podium`, only on `/dev/kit` today) already handles any count.
     Colour names: Teal/Petrol, Indigo/Indigo, Rose/Altrosa.
297. **Keep to the schedule: a recurring task can take its dates from the calendar** (plan 39,
     asked for by Lukas 2026-11-22). Two nullable columns on `tasks`, `schedule_anchor` and
     `schedule_by`, and one pure function, `utils/dates.ts` `nextOnSchedule`. Done or skipped,
     the next date is the schedule's first date **strictly after both today and the date it
     was due**: one rule covers late (the schedule doesn't move), very late (skips ahead, no
     pile of missed ones) and early (Saturday's tick for Sunday's date doesn't make it due on
     Monday). Off by default, so every existing task and every new one behaves as before until
     someone turns it on; weekly tasks get it too (it keeps the weekday). Names: "Keep to the
     schedule" / "Fester Termin". All three were the plan's defaults; Lukas may change them.
298. **"The last Sunday", never "the fifth"**: a date in its month's last seven days anchors to
     the month's last such weekday, so the schedule has a date in every month. The 22nd–28th
     of a long month stays "the fourth". By-day schedules clamp the 29th–31st to a shorter
     month's end and go back, the way recurring expenses do (#175).
299. **Snooze moves one date, never the schedule**; the anchor changes only when the sheet is
     saved with a new date. Saving with the date untouched keeps the anchor, because a snoozed
     date sits off the schedule and renaming the task mustn't move the schedule onto it. The
     sheet reads its labels from the same anchor for the same reason. The done pop-up says "On
     schedule · {who's next}" ("Nach Plan") instead of "Rescheduled", keeping the turn half
     rather than repeating the day as the sketch had it.
300. **The colour picker fills its row: six 38px dots, then two** (2026-11-22; → DESIGN-SYSTEM
     "ColorPicker"; amends #296). Four to a row left a third of the width beside the avatar
     empty in the profile sheet and onboarding. Lukas picked six-and-two over keeping 34px dots
     (which stop 14px short of the edge) and over one row of eight (28px dots, touch targets
     overlapping). At 390px the 278px beside the avatar takes six 38px dots with 10px gaps, so
     each dot still sits in a 44px target; `space-between` lines the last dot up with the name
     field, and a `max-width` stops the gaps at 16px on wider phones.
301. **A taken colour shows who wears it, not a faded dot** (2026-11-22; → SPEC §1.5,
     DESIGN-SYSTEM "ColorPicker"). Lukas found the 30%-opacity swatch in Settings confusing: it
     looked broken rather than taken. The swatch now keeps its colour and carries the wearer's
     initial, the same 38px disc as their Avatar everywhere else, and still can't be picked
     (disabled radio, "Teal, already taken" to a screen reader). Free colours stay plain dots, so
     a letter means "somebody's". The join screen gets only each wearer's **initial** from the
     invite preview, not the name: it goes to anyone holding the code before they have joined.
302. **Recipes get a fixed tag list, a diet and a heart** (2026-11-22; → plan 40, SPEC §4.3–4.5,
     DATA-MODEL). Meal (the plan's four slots), kind (main · soup · salad · side · dessert ·
     baking) and free from (gluten · lactose) are tags in `recipe_tags`; diet is one column
     (`meat | fish | vegetarian | vegan`, NULL = not set) because a recipe has one and
     "vegetarian includes vegan" is a rule on that value, which also means a recipe nobody set a
     diet on matches no diet filter. A fixed list rather than household-made tags: fixed words
     translate, fit one row of chips and give plan 41's importer and AI something to map onto.
     Cuisine is left out to keep the sheet short; the heart is one per household, not per member.
     Those two and the quick chips (Favourites · Under 30 min · Vegetarian) were the plan's
     defaults, open to Lukas.
303. **A filter group appears once a recipe uses it; the form's Tags block folds while empty**
     (2026-11-22; Lukas). A household that never tags meals never sees a Meal question, in the
     sheet or as a quick chip (`recipeFacets` over the whole library), so tagging stays optional
     without a setting to switch it off. The form shows one row, "Tags · Meal, kind, diet", until
     something is set, and opens whenever something is: an import that brought tags or an edit
     always shows them. Lukas weighed hiding against forgetting; folding plus the groups that
     appear on use was the answer.
304. **The filters are the URL; one pure function filters the grid and counts the sheet**
     (2026-11-22; → `utils/recipe-filter.ts`). `?meal=&kind=&diet=&free=&max=&fav=&sort=` beside
     `?q=`, parsed leniently (unknown values ignored). The load filters the grid with
     `applyRecipeFilter` and also sends the searched library unfiltered, against which the sheet
     counts its draft with `matchesRecipeFilter`, so "Show 6 recipes" always opens six. The
     chips in the row are links (`Chip` gained `href`), so the row works without JavaScript; only
     the sheet needs it. The sheet's live count needed its button in sight while the groups
     scroll, so `BottomSheet` gained a `footer` snippet, sticky to the panel's edge rather than
     inside its padding.
305. **"Not cooked lately" means not planned lately** (2026-11-22; Lukas). The plan is the
     record the app has and it's never pruned: `max(meals.date)` per recipe over days up to and
     including today, a future dinner not counting, never planned first. A skipped dinner still
     counts and a recipe cooked without planning doesn't; close enough, and cook-mode opens can
     sharpen it later if it isn't.
306. **The library search also reads ingredient names, by substring** (2026-11-22; → plan 40,
     amends the plan's "same key the shopping list uses"). A `LIKE` over `recipe_ingredients.name`
     beside the name match, as a plain subquery for the reason `idsWithIngredients` gives. A
     substring is the more forgiving of the two for a search box ("lemon" finds "Lemons");
     the shopping list's `name_key` is an equality key and would have found less. A card's heart
     and leaf are drawn on the photo but read after the recipe's name ("Shakshuka, 30 min,
     Favourite, Vegetarian"), and the heart has its own token, `--heart`, warmer than
     `--danger`.
307. **Tags come from the page, the AI, or a guess, and always as a dotted suggestion**
     (2026-11-23; → plan 41, SPEC §4.3, §4.7). A link import maps the card's `recipeCategory`,
     `keywords` and `suitableForDiet` through a fixed English + German word list
     (`utils/recipe-tag-words.ts`), whole words with umlauts folded, so "Salatgurke" is no
     salad. Meat and fish are never read off a page: sites rarely say so, and "fish" in a
     keyword list is as often fish sauce. The AI import's schema gets the tag list as an enum,
     the way units already are. Whatever the source, the chips open ticked with a gold dot and
     a line naming where they came from, and only Save stores them; the dot itself is never
     stored. With Improve with AI, the page's word stands per group and the AI fills the rest.
308. **The sorting pass keeps its state in the URL and stores nothing about itself**
     (2026-11-23; → plan 41). `?total=` holds how many there were when it started, so the bar
     fills rather than shrinks; `?skip=` the ids passed over this visit. A skipped recipe is
     back next visit (the plan said "after the rest"; a URL can't remember across visits, and
     a stored skip list would be state for a convenience). Next with nothing ticked is a skip,
     since saving "no tags" would show the same card again.
309. **The diet guess is a word list, German compounds included, and only a suggestion**
     (2026-11-23; → `utils/diet-guess.ts`). Meat beats fish beats egg/dairy/honey beats vegan.
     Most stems match at either end of a word ("Rinderhackfleisch", "Lachsfilet",
     "Hühnerbrühe"); short or ambiguous ones only whole ("ei", "ham"). Plant milks and butters,
     "Fleischtomate", lamb's lettuce and shell pasta are named and taken out first; gelatine
     without meat makes no guess. Wrong guesses cost a tap, so the list stays short and
     readable rather than complete.
310. **The AI pre-fill is one button, one call, names and ingredients only** (2026-11-23;
     → plan 41). It sends the recipes still to sort (at most 50) and nothing else of the
     household's, so a household that turned AI on for imports isn't surprised by its recipe
     photos or steps leaving the house. The answer is kept in the page while the cards go by
     and saved card by card by Next. The plan sheet orders by the chosen meal's tag and never
     hides a recipe; its quick chips use the library's own filter rules in the browser.
311. **The recipe rebuild: the model structures, code verifies, screens render what was
     stored** (Lukas, 2026-11-23; → plans 42–48). A probe of 41 real recipe pages that day
     showed what rules cannot do: 25 of 36 pages show ingredient sections and no card carries
     them; 25 of 31 imports had a preparation note inside an ingredient name; 26 of 29 had a
     step naming an ingredient by another word ("Zwiebelwürfel"); on a Chefkoch lasagne the
     word matcher never linked 5 of 19 ingredients. A model reads these; a model alone is not
     trusted. So the import is one model call, a gate in plain code checks every row, amount
     and sentence against the page, and what fails becomes a thing for a person to check.
     This supersedes #127 (the matcher is now only the fallback for steps nobody has linked,
     and the editor's suggestion engine) and #149 (a scaled amount in a step comes from a
     stored phrase, not from "the number before an underlined word"). #133 and #148 stand.
312. **A dish with two ingredient lists is one recipe with parts** (Lukas, 2026-11-23;
     → plan 43, issue #176). `section` on ingredients and on steps, consecutive rows with the
     same name forming a part. Not sub-headings on ingredients only (cook mode could not say
     which part a step belongs to) and not two linked recipes (servings, the plan and the
     shopping picker would span two things for one dinner).
313. **Eight units and a free counting word** (Lukas, 2026-11-23; → plans 42, 43). g, kg, ml,
     L, pcs, pack, tbsp, tsp stay the only units the app calculates with. Whatever else a
     recipe counts in ("2 Zehen", "1 Bund", "1 Dose", "1 Prise") is kept as written in the
     same `unit` column, so the name stays the thing you buy. No longer list of named units:
     each would need a picker entry and a translation, and Lukas asked not to. In the recipe a
     Dose stays a Dose. On the shopping list a container word (Dose, Becher, Glas, Flasche,
     Beutel) becomes Packung with its number; every other counting word, and tbsp and tsp, put
     only the name on the list. Lukas left Dose-or-Packung to the session; reading the recipe
     as the site wrote it won.
314. **An ingredient's name is what you buy; the rest is its note** (Lukas, 2026-11-23;
     → plan 43). "1 Karotte, in Scheiben geschnitten" is Karotte with a note. Purposes ("zum
     Würzen"), hints ("ein Teil kann durch Gemüsebrühe ersetzt werden") and examples ("z. B.
     Paprika") are notes too, shown in the recipe and in cook mode, never on the list. One
     line naming two things is two rows. An either/or keeps the first one named with the other
     in the note, and the import's review offers the choice in one tap; alternatives are not
     modelled as data.
315. **AI is the import when a provider is set up** (Lukas, 2026-11-23; → plan 44). The
     "Improve with AI" switch of plan 22, off until turned on per device, goes: it left most
     imports at the rule-based quality. Setting up a provider is the go-ahead for one call per
     import. Without a provider, or when both fail, the rule-based import still works.
316. **The import may split and drop a site's steps, never reword them** (Lukas, 2026-11-23;
     → plan 44). Chosen over "rewrite for clarity" because it can be verified: every kept
     sentence must be found in the page word for word, and what was dropped is kept on the
     draft so a person can put it back. Chosen over "exactly as written" because 13 of 29
     pages had tips, sign-offs or teasers among the steps and two had the whole method as one
     paragraph.
317. **Austrian wording is removed** (Lukas, 2026-11-23; → plan 44; reverses #150). It
     rewrote ingredient names after the import, so "Obers" in the list stood beside "Sahne" in
     the steps and needed a synonym table to be found again. Saved recipes keep their names.
318. **The import is scored against a real model, with a key that lives in `.env` only**
     (2026-11-23; → plan 44). `npm run import:eval` runs the saved pages through the real
     pipeline and prints coverage, agreement and link numbers; `--record` keeps the answers as
     fixtures, so CI stays offline. Never a key in CI or on a deploy. Until a key exists the
     prompt is tested against the fake provider only and every handoff says so.
319. **Plan 42 as built: what the shared amount reader changed, and what it did not**
     (2026-11-23). `utils/amounts.ts` owns every spelling of a number, a unit and a counting
     word. The rules about _where_ in a line an amount may stand stay with each line's parser
     (`lists.ts`: plan 37's seven rules, 119 cases untouched; `ingredients.ts`: the amount
     leads), not in one `parseAmountLine` as the plan sketched: the two orders of rules share
     nothing but the spellings. Changes to how a recipe line reads, each pinned in the
     contract table of `ingredients.test.ts`:
     - "x" is "times", not the unit `pcs`: "1 x Backpulver" is 1 Backpulver, as on a list.
     - A word glued to its number that is no unit is a name ("7up"), and a number with a full
       stop is an ordinal ("1. Mai Kerzen"), both as on a list. #101's example of a line the
       sheet cannot escape is now "3 Musketiere".
     - A measured amount at the end is read ("Mehl 500g", "Salz, 1 TL"); a bare number or a
       counting word at the end is not.
     - "⅛" survives being stored as 0.13 (the glyph tolerance is a hair over half a cent).
     - **A counting word reaches the shopping list as written** ("Knoblauch · 2 Zehen") until
       plan 43 applies #313's rule (containers become a pack, the rest name only). The plan
       assumed tbsp and tsp were already dropped on the way to the list; they are not, the
       unit column there is free text and merges only with its own spelling.
     - `timer-parse.ts` keeps its own patterns: a duration is not an amount.
320. **Plan 43 as built: parts, notes and stored links, and what reads as before** (2026-11-23).
     `recipe_ingredients.note` / `.section`, `recipe_steps.section`, and `phrase` /
     `amount_phrase` on `recipe_step_ingredients`, unique on (step, ingredient, phrase)
     (migration 0029, plain `ALTER TABLE ADD` plus the index swap; existing rows survive, pinned
     by a migration test). Judgment calls and deviations from the plan:
     - **What picks the stored-link rendering is "the step's pins carry words", not the
       `ingredients_set` flag alone.** Steps pinned by hand in the old editor (the seeded pasta
       has two) have the flag set and pins without phrases; drawn from stored links they would
       lose every underline, which breaks "a recipe saved before this plan looks and cooks
       exactly as before". So `renderStep` (`utils/step-links.ts`, the one entry point for cook
       mode and the recipe view) draws from stored links when any pin of the step carries a
       phrase or an amount phrase, and otherwise does exactly what the screens did before:
       `readStep` plus plan 23's `scaleStepAmounts`. `readStep` itself is unchanged. Cost: a
       new-model step whose links all have no words (rare: the import stores the word whenever
       the text names it) is read by the matcher against its pinned list.
     - **The recipe view underlines only stored links.** A step read by the matcher stays
       without underlines there, as before (the matcher's underlines stay cook mode's); the
       stored ones are certain enough to show, as sketch V2 does. Mustard in the sketch is
       `--gold` here.
     - **An amount phrase is rewritten only beside its phrase** (`locateAmounts`, exported for
       plan 44's gate). First built as "directly in front of the phrase, else the first
       occurrence in the step"; review found the fallback doubling the wrong number ("Nach 5
       Min. die 5 reifen Tomaten" doubled the minutes, "Stufe 2 … 2 große Eier" the oven,
       two "100 g" links both took the first). Now, for each phrase occurrence: the nearest
       amount before it with at most three letter-words between (spaces, hyphens, commas; no
       digit, no `. ! ? ; :`), else after it by the same test with an opening bracket allowed
       ("Karotten (400 g)"); one amount to the nearest occurrence; every occurrence with its
       amount is rewritten; nothing beside any occurrence rewrites nothing. An unscaled number
       is acceptable, a wrong one is not. Bounded so "2 EL" is never read inside "12 EL".
       Every number in the run is scaled on its own (`scaleQuantity`, then `formatLike` from
       `step-amounts.ts`), so a range moves both ends. Phrases match case-blind.
     - **A link stored without words is still underlined** where the word matcher, restricted
       to those links' ingredients, finds the name, never across a run a worded link claimed.
     - **The picker groups by name across the whole recipe**, not only across parts: a flat
       recipe that names "Salz" twice also gets one row now. A line's id is its first row's id;
       the submit accepts any of the line's row ids, so a sheet opened before a deploy still
       posts something it understands. `shoppingLines` (`utils/recipe-shopping.ts`) scales each
       row first and then adds them, on both sides. The parts line appears only when a name is
       gathered from two or more parts.
     - **tbsp and tsp leave the list with no amount even on recipes saved before**, and a
       counting word other than a container too (#313 applied to every recipe, as the plan
       says; #319's interim "Knoblauch · 2 Zehen" is gone).
     - **The old editor keeps everything without showing it**: hidden `ingredientNote`,
       `ingredientSection`, `stepSection`, and the words inside `stepUses`. A row's note is
       posted only while the line still parses to the name it was opened with. Re-ticking a
       step in the ingredients sheet keeps every phrase a still-ticked ingredient was linked
       by; the sheet's share goes onto the first. `RecipeInput.ingredientDetails` and
       `StepInput.section` are optional, so the import (plan 44) keeps its contract untouched.
     - **Part headings** are Fraunces at `--fs-18` (sketch 19 px), one step under the 20 px
       "Ingredients" / "Steps" titles they sit beneath, so the hierarchy holds. The peek sheet
       heads its parts with the sheets' small uppercase label instead.
     - **A row the list takes by name alone never erases another row's amount** in
       `shoppingLines`: "2 EL Butter" + "30 g" + "50 g" is Butter · 80 g in any order (review
       found the spoon row first blanking the line).
     - **A row added in the old editor joins the part it lands in** (the row above's, the row
       below's when first; ingredients and steps alike): a new row without one split its part
       in two, each half under the same heading. **A moved row joins a part only when it lands
       between two of its rows**, and is otherwise back in the part it came with, so one arrow
       across a boundary moves it into the next part and the arrow back returns it. "Always the
       row above's" (the first rule) let a part's only row be renamed out of existence, with
       no control to set it back before plan 46 (code review).
     - **Review fixes from the code-review pass**: a link without words keeps plan 23's "number
       before the underline" rule when it has no amount phrase, and has its amount phrase
       located beside the matcher's underline when it has one; one ingredient linked twice
       shows the shares of both links added up (`stepShare`; the old editor's sheet sets the
       whole share on the first link and none on the others); an untouched line keeps its note
       whatever it parses to; "0,250" is a decimal (a leading 0 is never a thousands group).
       Left as they are: the 60-pins-per-step cap now counts (ingredient, phrase) pairs, and an
       amount in a unit that cannot be added to the line's first stays off the list, both as
       before this plan (`planAdds`).
     - **The seeded lasagne has a third part, "Schichten"** (the layering), so the Butter for
       the form shows one name gathered from two parts in the picker. It is in the base seed
       (every e2e and visual household), tagged dinner · main · meat and older than the other
       two, so "Recently added" is unchanged; the cookbook's counts move by one.
321. **A unit comes from one list: the eight, the counting words, and the household's own**
     (Lukas, 2026-11-23; → plans 44, 46; amends #313). A unit is one of the eight units (g, kg,
     ml, L, pcs, pack, tbsp, tsp), a counting word the shared reader knows (`amounts.ts`:
     "Zehe", "Bund", "Dose", "Prise", …), or a word the household added on purpose
     (`household_units`). Nothing else is a unit. The ingredient sheet gets a numbers-only
     field and a unit button that opens a panel with every unit visible (plan 46). The AI
     import picks from the same list, which is part of its prompt; a word the page counts in
     that is not on it ("Ring") becomes a question on the review screen ("New unit: Ring. Add
     it?"), and until it is answered the draft keeps the number with no unit and the word in
     the note. Lukas's reasons: a typed field has to guess what is number and what is unit, and
     an open field where anything goes overwhelms people. #313's "free counting word" is
     therefore no longer free: it is one the reader knows or one the household added.
322. **Plan 44, first PR as built: the wording goes, the readers keep parts, the corpus, and an
     honest User-Agent** (2026-11-23).
     - **Austrian wording removed** as #317 says: `utils/wording.ts`, `WordingSheet`, the
       Settings row and action, the prompt paragraph, `applyWording`, the matcher's synonyms,
       their tests; migration 0030 drops `households.recipe_wording` (a plain `DROP COLUMN`,
       pinned by `tests/integration/recipe-wording-removed.test.ts`). The quiche test in
       `step-highlight.test.ts` now reads the rows as written; its "Oberhitze is not the Obers"
       case went with the Obers.
     - **Refused fetches: the cause was ours.** The importer sent a Chrome User-Agent from a
       client that does not talk like Chrome (Node's TLS, no client hints). Cloudflare's bot
       check challenges exactly that mismatch: sallysbakingaddiction.com answered `403` with
       `cf-mitigated: challenge` to the app's request, and `200` to the same request with an
       honest client name. The importer now sends a generic `Mozilla/5.0 (compatible;
recipe-importer)` (`IMPORT_UA`): the `Mozilla/5.0 (compatible; …)` form crawlers use,
       because a bare `node` string is still refused by some sites, and no app name, so the
       project's name does not travel in requests to outside sites (coordinator, 2026-11-23). With it the
       three pages the plan names import (sallysbakingaddiction.com, budgetbytes.com,
       whereismyspoon.co), and all 18 corpus pages still do. Five sites refuse every client
       and keep the "copy the text" answer: allrecipes.com and seriouseats.com (Dotdash's pay
       per crawl), rewe.de, falstaff.com and spar.at. Nothing here gets around a challenge; the
       request only stopped claiming to be a browser.
     - **Parts are read, not dropped.** `RecipeJsonLd` gains `ingredientSections` and
       `stepSections`, one entry per line and per step. Steps: a `HowToSection`'s name, and a
       heading step names the steps after it. Before, a heading step was glued to the next
       step's text ("Orangensalat: Orangen schälen …", #159); now it leaves the text, which is
       what plan 44 asks of the model too. A heading step is a line ending on a colon (at most
       15 words, as before), or a bare title of at most four words with no digit and no
       sentence end ("Karottenkuchen", kochbar.de) but only when the card opens on one and has
       a second (code review: "Teig kneten" alone in the middle is a step). A row that ends
       its card or its `HowToSection` is a step, never a heading. Ingredients: a row ending on
       a colon, a shouted row ("KATSU CURRY SAUCE") or "Für …"/"For …" of at most five words
       with no digit and no colon inside ("Für die Form: Butter" is butter) starts a part. Names are tidied by `sectionName`: no colon, no leading "Für die" /
       "Zutaten für" / "For the", shouting lowered to sentence case (a word-by-word capital
       would make German verbs nouns), a bracketed remark dropped only when the name is over
       40 characters; "Zutaten", "Zubereitung", "Instructions" and the like are no part, and
       one part that covers every row is none ("Zubereitung" around all of chefkoch's steps).
     - **`recipe-plugins.ts` reads parts from the page, only where they agree with the card.**
       The plan named WP Recipe Maker and Tasty; the probe showed the same need on chefkoch.de
       (a table per part, the heading in its head), gutekueche.at and servus.com (a heading
       just before each table) and kochbar.de, so a third shape, "a run of tables", is read
       too. Whatever the shape, the markup is used only when its rows add up to exactly the
       card's lines and every row shares a word with the lines of its part (gutekueche.at sorts
       its card alphabetically inside each part, so order within a part is not checked). The
       card's lines stay the lines: the plan also asked for WPRM's amounts and notes, but on
       the corpus they say nothing the card's lines do not once WPRM's "(, finely chopped)" is
       unwrapped, and the import's `source` index has to point at one list.
     - **A card imported without AI keeps its parts already** (`draftFromCard` →
       `RecipePrefill.ingredientSections` and `StepInput.section`, posted by the editor's hidden
       fields of plan 43). Without this, a heading step that now leaves the text would be lost
       until the second PR. An "Improve with AI" draft gets the card's parts too, by index, when
       the model kept the card's rows one for one (always, unless household instructions let it
       change them); a page with no card read by the model has none until the second PR.
     - **Reader fixes from the probe**: `totalTime` in words ("5 hours 45 minutes",
       bonappetit.com); a card with no steps and one row over 200 characters is no card
       (cookingcatrin.at), in both readers, judged after a plugin's marked-up method has been
       added (so a long-lined card whose steps are in the markup stays a card); template
       leftovers out of steps and ingredient lines (gutekueche.at's
       `{{ link(…, "Lasagneblätter") }}`, hellofresh's `[1,5 EL | 2 EL]` variants and the
       pantry asterisk); prices, "(Note 1)", "- Note 3", WPRM's "(, …)" brackets, brackets
       doubled once a footnote is gone, and asterisks out of ingredient lines; `&Uuml;`,
       `&Ouml;`, `&Auml;`, `&Eacute;` decode to capitals (they decoded to "ü" before).
     - **The corpus**: the plan's 18 pages saved with the probe's new `--trim` (scripts other
       than JSON-LD, styles, stylesheet links, SVG, comments, `style`/`srcset`/`sizes`
       attributes out; the probe refuses to save a trim whose card, reader, image or readable
       text differ from the full page's). Most land between 45 and 180 KB; jamieoliver.com
       (241 KB), hellofresh.at (227 KB) and backenmachtgluecklich.de (203 KB) stay over the
       plan's "about 150 KB" because their markup itself is that large. Blank lines are kept:
       collapsing them changed chefkoch's readable text. `recipe-corpus.test.ts` pins each
       page's reader, name, time, line and step counts and parts.
323. **Plan 44, second PR as built: one call, the gate, the unit list, the rule-based draft**
     (2026-11-23). **The prompt is untested against a real model** (no key, #318); every
     number `import:eval` has printed so far is the fake provider's.
     - **One call, one fallback.** `extractRecipe` and `improveRecipe` are one `importRecipe`
       (`services/ai-import.ts`): a card goes in as JSON with each line's index and part, and
       the page's readable text beside it; a paste or a no-card page as text; photos as images.
       `importPage` is the link path: the model when a provider is set up, else (or when both
       providers failed) `ruleDraft` on the card. The route's "Try AI extraction" button and
       its `extractPage` action are gone: with a provider, a page with no card goes to the
       model at once; without one the screen points at Settings. `countingWord` is a free
       string in the schema, not an enum, because the list differs per household; the gate
       checks it. The output budget is 24 000 tokens (was 16 000) for the larger contract.
     - **Gate calls the plan left open**: a name "stands in" the page line when each of its
       words, plural brackets and endings aside, is a substring of the line ("Hackfleisch" in
       "Rinderhackfleisch" passes, "Schinken" for "Speck" does not). Steps are compared
       without case and with typographic quotes and dashes as plain ones; a step found
       earlier than the one before it counts as reworded. `leftOut` is kept only for pages
       with a card (a paste or a page's text holds more than its method). A part name must
       appear in what was sent; when the model names none, a row takes its card line's part,
       and steps take the card's step parts when the counts match. Household instructions
       switch the page checks off (rows and steps may then rightly differ). A model that put
       the unit into the name ("Bund Suppengrün") loses it there when the page's amount
       wins. A `newUnit` counts only when the word stands in the page line (or the text sent);
       "oder {alternative}" takes the line's own word ("oder"/"or"), else "oder". `unused` is
       info, `converted` is info, everything else the plan lists is `check`. The `servings`
       item reads the card's `recipeYield` text (new `servingsText` on the reader's card):
       1 with "Portion", "serving" or "Personen" is not asked about.
     - **Links are the import's answer**: a step's list is kept even when empty (`[]`, not
       `null` as plan 22's gate had it); the old editor still opens an empty list as "reads
       its text" until plan 46. Each link carries its `phrase` and `amountPhrase` into the
       editor's hidden fields (plan 43) and so into the saved recipe.
     - **The household's units** (`household_units`, migration 0031, `services/units.ts`):
       `parseIngredient(line, known)` reads them like counting words, plural endings allowed
       ("Ringe" for "Ring"); every recipe save of that household reads its lines with them
       (`writeChildren`), so an imported "2 Ringe Fleischwurst" keeps its unit once the word
       is added. Nothing adds a word yet: the question is plan 45's, the panel plan 46's.
     - **The rule-based draft**: brackets in what stays the name go to the note even when a
       comma also splits the line ("pancetta (Italian bacon) or slab bacon, chopped").
     - **Until plan 45**, `ImportChecks.svelte` lists the items above the editor, `check`
       items counted in its title, `info` ones quieter, left-out sentences folded. PR 1's
       `RecipePrefill.ingredientSections` and the route's `withCardParts` are gone:
       `ingredientDetails` (note and part, as `RecipeInput` has them) carries both, and
       `draftFromCard` / `plainStep` went with the old card path.
     - **Tests without loosening the fetch guard** (coordinator, 2026-11-23): the link path is
       an integration test from a saved page through `readFetchedPage` and `importPage` with
       scripted and fake answers; the e2e journey uses the pasted-text mode. `fake-ai.ts`
       echoes a card it is sent (rows by line, steps word for word, a link where a row's first
       word stands) and answers text or photos with `FAKE_PANCAKE_TEXT`'s recipe (two parts, a
       note, an either/or, links). `chefkoch-lasagne.json` in `tests/fixtures/ai-answers/` is
       written by hand as a careful model would answer; the `fake-*.json` beside it are the
       fake's recorded answers (`import:eval -- --fake --record`).
     - **The Chefkoch acceptance line** in the plan named words the saved page does not have
       ("Faschiertes", "gemischt"); it was rewritten to the fixture's own words, testing the
       same things.
     - **Review fixes from the code-review pass**: a household word matches in its plural in
       the parser, the gate and `addUnit` alike (`householdUnitKey`: "Ringe" is the "Ring" a
       household added, and cannot be added twice); an answer that kept less than half of a
       card's sentences is refused for fidelity too, since only reworded steps counted and an
       answer with no steps passed; the model leaves temperatures as the page wrote them (a step
       it converted would be a reworded one); a "Für …" / "For …" row is a
       heading only at three words or fewer ("Für die Deko Puderzucker" is sugar), and a lone
       shouted word only beside another shouted heading ("BUTTER" alone is butter, jamieoliver's
       "PICKLE" beside "KATSU CURRY SAUCE" is a part; this tightens #322); a name is checked
       against the line read both ways ("3 Ei(er)" says Ei and Eier); "oder"/"or" for a choice
       is taken from just before the alternative; check items carry the row's name from the
       gate, which knows the household's units (the client's parse does not). Left as it is:
       a card with more lines than the editor's 60 rows loses the tail without an item, as
       every import did before; with the model splitting lines the cap is reached a little
       sooner.
     - **Fahrenheit is converted by code, not by the model, and not dropped** (coordinator,
       2026-11-23; the plan's "°F → °C, as today", SPEC §4.7 since plan 22).
       `utils/fahrenheit.ts` runs after the gate on imported drafts only (AI and rule-based,
       never a typed recipe): "350°F", "350 °F", "350° F", "350 degrees F(ahrenheit)" and a
       range ("350-375°F", "350 to 375 degrees F") get Celsius in front, rounded to the nearest 5, with the page's own
       text kept in brackets: "175 °C (350°F)". (The coordinator's example said 180 °C for
       350 °F; 176.7 rounds to 175 at the nearest 5, and the rule was followed.) A bare
       "350 F", anything in °C, and a °F the page already gave right beside a °C
       ("180°C/350°F", "350°F (175°C)") are left alone; a °C further away is another
       temperature and does not stop the conversion. A step that Celsius would push past the
       editor's 600 characters keeps its °F rather than lose its tail. A converted step gets an
       `info` item (`converted`, at the step).
     - **"The page's own words" means its words** (coordinator, 2026-11-23). The step check,
       the order cursor, `reworded`, both fidelity refusals and `leftOut` compare **word
       tokens**: runs of letters and digits, lowercased, a number and a unit glued together
       split apart ("200g" = "200 g"), a number keeping what makes it that number ("1/2",
       "1,5" = "1.5"; "1-2" or "1 5" for "1/2" is a changed word). A dropped or added full stop, "erhitzen.Hackfleisch",
       typographic quotes and doubled spaces are the page's words; a changed, swapped or added
       word is not. A link's `phrase` and `amountPhrase` are found the same way and kept as
       the step writes them ("200g" for an answered "200 g"), so cook mode finds them
       character for character before `locateAmounts` is asked; where the same amount stands
       twice, the one beside the phrase is taken.
     - **A step longer than the editor's 600 characters is several**, cut at sentence ends,
       in the gate and in the rule-based draft (`splitLongStep`). Both used to cut it at 600,
       which lost a one-paragraph method's tail (bonappetit.com's steps run to 1 068
       characters, chefkoch's Schnitzel to 775); the token check showed it, because the lost
       sentences counted as left out. The pieces of a split model step take its links and its
       timer once each, on the first piece that names them, so no share is counted twice; a
       step takes the part of the card step its words were found in (not "the card step at
       the same index", which a split shifts).
324. **Plan 46's two open points, decided by default** (coordinator, 2026-11-23; Lukas may
     change either). (a) **A built-in counting word is shown in the number that fits the
     amount** ("1 Zehe", "2 Zehen", "1 clove", "2 cloves"; `countingForm` in `amounts.ts`, a
     table of singular and plural per counting word), everywhere an amount is printed
     (`formatAmount`: the editor, the recipe, cook mode, the share text), so cooking for fewer
     reads "1 Zehe" too. **A household's own word is shown as it was added.** Storage keeps one
     form: a save from the editor stores a counting word as its singular ("Zehen" → "Zehe") and
     a household word as the household added it ("Ringe" → "Ring"); rows saved before keep
     their form and read the same. (b) **"Add your own" asks for the word inside the unit
     panel itself**: a text field and Add take the button's place. It posts to Settings'
     `addUnit` action from the editor's page, so the word is the household's at once (in every
     recipe and in the reader), not only after Save.
325. **What is still suggested at Save is saved as links, for a step that had none**
     (2026-11-23; → plan 46). The plan asks both "a tap accepts" a suggestion and "an old
     recipe opens with the matcher's guesses as suggestions and saves as stored links". Built so
     both hold: a step that came without stored links (`ingredients_set` false: a recipe from
     before, a page's card, a step added in this session) is offered the matcher's reading
     (`suggestLinks`), dotted in the link sheet and in the step's Ingredients row; a tap makes
     one a link, ✕ turns it down; what is still offered at Save is saved as stored links, its
     amount and share by the same rule as a tapped word. A step that came with stored links
     (even an empty list) is offered the matcher's reading again only once its text is edited,
     and then **only a tap saves an offer**: first built as "edited steps save their offers
     too", the code review found that a link removed in one session came back unasked after a
     typo fix in the next. Saving from the editor writes `ingredients_set` with each step's
     list, and a second save changes nothing (`tests/integration/recipe-editor.test.ts`).
326. **What replaces #67, #100, #101 and #127** (2026-11-23; → plan 46, SPEC §4.4).
     - **#67** (arrows to reorder): ingredients are dragged by the grip (`svelte-dnd-action`, one
       zone per part, one shared type, so a row crosses into another part); steps move from
       their ⋯ menu (Move up, Move down, Move to part…). Up and down cross a part's edge: the
       first step of a part moves up to the end of the part above.
     - **#100 and #101** (one typed line per row, the amount chip, the "Saved as" reading):
       gone with `composeIngredientLine`. The row is its fields; the form posts
       `ingredientName`, `ingredientQuantity`, `ingredientUnit`, `ingredientNote`,
       `ingredientSection` by position (`postedFields` in `utils/recipe-editor.ts`), read into
       `RecipeInput.ingredients`. A page from before (posting `ingredient` lines) is still read
       the old way. The import, the seed and the add field keep reading lines.
     - **#127** (a step's ingredients read out of its text, chips marked "auto", "Read the step
       text instead"): replaced by stored links (#311, #320), the Ingredients row naming them,
       and #325's suggestions. `StepIngredientsSheet` is gone; the link sheet sets a share only
       through an amount in the text.
327. **Plan 46 as built: the editor's judgment calls** (2026-11-23).
     - **A unit word on no list is kept, not refused.** `storedUnit` (services/recipes.ts)
       canonicalises the eight, the counting words and the household's words; any other plain
       word (letters, at most 20) is stored as posted. The editor only ever posts a list word or
       the word a row was opened with, which is a word the row already had: a household word
       since removed in Settings must not vanish from recipes by opening and saving them. A
       unit without a number is dropped, as `parseIngredient` always did.
     - **A part's name changes over the ingredients and the steps alike** (a part is one thing
       in the recipe), from a ✎ on either heading. An emptied name dissolves the part into the
       one above; the first part, with nothing above, just loses its name.
     - **"No part" is the top of the list.** Rows without a part render with no heading, so one
       under a named part would read as that part's: "No part" moves a row to the end of the
       first nameless part, made at the top when there is none. A part named in the picker that
       a list doesn't have yet is made at its end.
     - **The ingredient sheet's Part row is chips**, as frame E2 draws it, not the radio list of
       E3b the plan says ingredients share; same behaviour (the row lands at the end of the part
       picked), no "New part" there (Add part under the list does that). **Remove ingredient**
       sits in the sheet, since the row itself is one tap target.
     - **An amount's switch is offered only where the amount could follow on its own** (its unit
       is the row's). In "Zwiebelwürfel und 200 g Karotten", the 200 g stands beside both words;
       the switch would otherwise sit on the Zwiebel row. Tapping an amount links it with the
       word it stands beside, the one whose unit it is first, also when it does not fit (the
       plan's "can be linked by hand"). Switching an amount off keeps the step's share.
     - **The link sheet's gold** is `--gold` (the sketch's mustard), and a linked amount's text
       and the switch use a new token, `--gold-deep` (the sketch's mustard-deep), light and dark.
     - **The Timer row shows only the step's own timer**, or "Add a timer"; the old "9:00 auto"
       is gone with the other "auto" marks. Cook mode still offers the duration the text names,
       and the timer sheet still opens on it.
     - **Components**: `RecipeForm` (state and the wire) split into `RecipeBasics`,
       `IngredientList`, `IngredientSheet` (rebuilt), `UnitPanel`, `StepList`, `StepCard`,
       `StepLinkSheet`, `PartPickerSheet`, `PartName`, `AddPart`; `StepTimerSheet` kept. The two
       sheets plan 45 reuses (`IngredientSheet`, `StepLinkSheet`) take plain fields and hand them
       back, so they mount on their own. No `ui/` primitive: the step's action rows live in
       `StepCard`.
     - **Settings → Household → Units** lists the household's words with ✕ (`UnitsSheet`,
       `removeUnit` action); the count stands in the row.
     - **Review fixes from the code-review pass**: "Add your own" with a word already on the
       list (a counting word the panel doesn't show, "Tasse", or a word another phone just
       added) picks that word instead of refusing it (`existingUnit`); a row whose amount or
       unit is changed in its sheet has its links checked again (`recheckLinks`: a share that
       no longer fits is dropped); a household's word is read in its plural inside a step
       ("2 Ringe" is one amount of a "Ring" row); the panel hands a redirect or a server error to
       the page (`applyAction`) instead of doing nothing; the Settings action comments sat on
       the wrong function.
328. **Plan 45's two open points, decided by default** (coordinator, 2026-11-23; Lukas may
     change either). (a) **The review does not ask "1 Dose or 800 g".** A row keeps the amount
     the gate produced, the other measure stays in the note as the import wrote it; the sketch's
     R1 amount question is not built. (b) **Tips and other sentences the import dropped go to
     the folded "Left out of the steps" list with "Put back"**; they are not shown as notes
     under a step.
329. **The review is a state of the import route, `?draft=<id>`, and the draft lives in the
     tab's `sessionStorage`** (2026-11-23; → plan 45). The plan left "a route or a state" open.
     A state keeps one save action and one page for every way in; the id in the address is what
     survives a reload, and the draft itself (`StoredImport`: the gate's draft, the server's
     line, the page's site, and the review once opened) is written back on every change. The
     import page goes to the review with `replaceState`, so Back never lands on a shared link
     that fetches itself again. Without JS (no storage, no `goto`) an import still opens in the
     ordinary editor. **The review works on the editor's own state** (`EditorState`, plan 46):
     "Edit everything" (`&edit=1`) opens `RecipeForm` on it (`opened`), reports every change
     back (`onchange`), and Save posts what `postedFields` posts. Keys get a random prefix per
     opening (`freshKeys`), because a reload restarts the counter while the stored keys remain.
     An item names its row or step by that key, not by the draft's index, so it stays put while
     rows are edited, removed or put back. `ImportChecks` (the list at the top of the editor,
     plan 44) is gone.
330. **The recipe view's rows are components the review shares** (2026-11-23; → plan 45).
     `RecipeIngredientRow` and `RecipeStepRow` (and `viewRuns` in `step-links.ts`, the view's
     `stepRuns` moved out) draw both the saved recipe and the review, with the same classes and
     styles, so "the saved recipe looks like the review did" holds by construction. In the
     review a row is a button and its question stands under it (`children`).
331. **What the gate now hands the review** (2026-11-23; → plans 44, 45). An `amount-differs`
     item keeps the model's amount (`answer`), so "Use 50 g" can offer it. A `servings` item
     says what the page wrote (`page`, "1 Kuchen"). A left-out sentence says where it goes back
     (`leftOut[].after`: the last draft step a kept sentence before it stood in, -1 before the
     first), so "Put back" restores the page's order. A reworded step offers **every** sentence
     of the page it most likely was, one per sentence of the step (plan 44 offered only the
     closest single sentence, so "Use the page's text" on a two-sentence step would have lost
     the second). Those sentences stay under "Left out" until a step holds them (a weak match must
     not hide a tip for good: the code review's finding).
332. **How each item is answered, where the plan left it open** (2026-11-23; → plan 45).
     Every item's first answer is what the draft already has, so an item left alone saves
     exactly that, and Save never waits for one. Choosing the other of an either/or names the
     row after it and writes "oder {the first}" into the note in place of the gate's
     "oder {the other}", the rest of the note kept. "Add it" on a new unit posts the word to
     Settings' `addUnit` (the one thing the review stores before Save, on that tap only) and
     answers every row asking about the same word. Editing a row in its sheet answers whatever
     was asked about that row; editing a step's text, whatever was asked about that step; "Use
     the page's text" clears a link's words that are no longer in the text and keeps the link.
     `reworded` also offers **Keep**, `no-steps` **Save without**, and `shares-exceed` (not in
     the plan's table) **Keep**: the steps can be fixed by tapping them. The servings stepper
     stays on screen once answered, so a count can be stepped through. A put-back step joins
     the part of the step it follows and is open to link suggestions, like a typed one;
     removing it from its sheet lists the sentence under "Left out" again.
333. **The sketch's R3 suggestions are not built** (2026-11-23; → plan 45). R3 also draws "Is
     'Möhren' the Karotten?" and "No ingredient is linked to this step". The gate makes no such
     items and the plan's table does not list them; the no-AI import's steps are open to the
     matcher's suggestions anyway (DECISIONS #325), which save with the recipe, and the step's
     link sheet shows them. The banner says "Links are a guess" for such an import.
334. **Plan 45 as built: the smaller calls** (2026-11-23). The count's number sits on `--gold`
     in a new token, `--on-gold` (dark ink in both themes: both golds are light, and white on
     the light one fails contrast). The name line ("100 min · Serves 4 · chefkoch.de") is one
     button that opens a small sheet for name, time and servings; a step opens a sheet with its
     text, **Link ingredients** (plan 46's link sheet) and **Remove step**. A Save with no name
     opens that sheet instead of failing. The header (Discard · Check recipe · Save) stays at
     the top while the page scrolls. The quiet items (`converted`, `unused`) fold under "Notes
     from the import", beside "Left out". **Tests**: the drafts the journeys and screenshots
     open are the gate's own output for the Chefkoch fixture page, saved in
     `tests/fixtures/review-drafts/` and held to the gate by
     `tests/integration/review-drafts.test.ts`, because a link import cannot reach a page the
     test run serves (the fetch guard refuses local addresses and is not loosened for tests);
     the pasted-text journeys go through the fake AI end to end. **Review fixes from the
     code-review pass**: a row or step opened and closed unchanged answers nothing (looking is
     not deciding); the editor's empty step to type into does not come back into the review
     after "Edit everything"; a new unit word reads a step's share of the row again
     (`recheckLinks`), as an edit in the sheet does; "Use 1" on a model that wrote its unit
     into the name ("Bund Suppengrün") gives that name back (`answer.name`); a word Settings
     refuses says why under the question; "Edit everything" and its Cancel replace each other
     in history; the banner focuses the first button that can take focus; and "Link
     ingredients" in the step sheet no longer reads the closed step (it threw, found by the
     hand walk).
335. **Plan 47: Get ready is position 0 of cook mode, and only exists when there is something
     to set out** (2026-11-23; → SPEC §4.6). No `?step=` (how the recipe screen's button opens
     cook mode) or `?step=0` is Get ready; `?step=n` is still step n, so every timer, dock bar
     and notification link (all built as `?step=stepIndex + 1`) keeps pointing at a real step.
     Going back to Get ready drops `step` from the address rather than writing `step=0`, so
     the bare link and the screen agree. A recipe with no ingredients has no Get ready and opens
     on step 1, as before. A timer set from the header on Get ready has no step (`stepIndex`
     null, named "Timer"); a running timer shows there as a bar that leads to its step. A
     timer without a step links to cook mode without `?step=`, which is now Get ready rather
     than step 1: the only such timers are the ones set on Get ready, so that is where they
     belong.
     **Get ready is reached again from the ingredients sheet** ("Back to Get ready"), not from
     the Ingredients chip itself, because the chip's sheet still answers "how much of that?"
     for the step on screen; Get ready opened that way says **Back to step {n}** and returns
     there. Prev from step 1 also lands on it.
336. **Get ready's ticks live in `localStorage`, per recipe, for twelve hours** (2026-11-23;
     → plan 47 "kept on the device for this cook"). `sessionStorage` would lose them when a
     phone kills a backgrounded PWA, which is the reload a kitchen sees. A cook is over at
     **Finish** (which clears them) or twelve hours after the last tick (`readTicks` drops
     older ones), so tomorrow's lasagne starts clean. Wrapped in try/catch: in a private window
     the ticks last as long as the screen. A tick is kept by the row's part and name
     (`tickKey`), not its id, because saving a recipe writes its rows anew and a housemate's
     typo fix mid-cook would otherwise clear the counter (code review). Get ready's stepper
     field may hold a half-typed value; only a count `readServings` accepts moves the amounts
     and the address (code review: an emptied field or a 0 wrote `?serves=0`).
337. **The step's text steps down in four sizes, not two, and one more while a ring runs**
     (2026-11-23; → plan 47, deviation). The plan said "33 px, and about 26 px past 220
     characters"; the sketch (which Lukas accepted) draws ordinary steps at 27 px; and the
     acceptance wants a 400-character step and its list on a 390 × 844 screen. Measured in the
     running app, 26 px leaves the seeded 428-character risotto step (five ingredients) about
     a third of a screen too tall. So `stepTextSize`: up to 100 characters `--fs-36` (today's
     33 px), up to 220 `--fs-30` (the sketch's 27 px), up to 320 `--fs-24`, longer `--fs-18`
     (16 px design, still a size up from body text). The two smaller sizes also get a tighter
     ingredient list (`compactList`: 18 px rows, the share on the amount's line) and the two
     chips on one row. While the step's timer ring runs, the text goes one size down, because
     the ring takes the lower half and the list must stay in view [7h]. Every size is a type
     scale step, so the reader's text size still moves it (#201).
338. **What the step needs: cook mode's own rows, amount-less ingredients on one line, and a
     part named only when there are two** (2026-11-23; → plan 47). `CookStepIngredients` is not
     `RecipeIngredientRow` (plan 45): that one is a light card row with the amount on the right;
     here the amount leads in amber on the dark screen, as in C2. Rows with no amount and no
     note share the last line ("Salz · Pfeffer", C3); one with a note keeps its own row so the
     note is not lost. The share is "of 400 g" under the amount, `peekShare`'s words, so the
     list, the bubble and the peek say it alike. **"A recipe with one part never shows a part
     name"** is `showsParts`: two or more distinct sections (a run of unnamed rows counts as
     one). It applies to the step's eyebrow, the progress bar's gaps, Get ready's headings and
     the peek sheet; the recipe view and the editor are left as plans 45 and 46 built them. The
     header says "Lasagne · for 8" on a step, as C2 draws it.
339. **The long step is screenshotted in its own household, and the running timer is not
     screenshotted** (2026-11-23; → plan 47, TESTING.md; deviation). A new e2e account, `cook`,
     seeded with `--long-step` (a risotto whose second step is 428 characters, with Butter in
     two halves so a step shows "20 g of 40 g"), so the base seed's recipes and every other
     screenshot stay as they are. The visual `cook-long-step` is taken there. Get ready
     (`cook-get-ready`) and step 5 for 8 (`cook-mode-part`, was step 2) use the lasagne in
     `visual`; all three are walked in German at 200 % too. **The plan's fourth shot, a step
     with a running timer, is left out**: with a ring running, `settle`'s wait for an idle
     network timed out every time, and the timer the shot left behind spoiled the long step's
     shot that ran after it. The e2e journey covers it instead (a running timer on step 5: the
     list keeps its three rows and stays in view), and so did the hand walk's screenshot. The
     e2e journey also checks that the 400-character step's body does not scroll.
340. **Plan 48: a saved recipe is tidied as a page's card, with the household's hand work kept**
     (2026-11-24; → SPEC §4.5). `tidyRecipe` sends each saved row as the line it reads as
     (`savedCard`: "500 g Hackfleisch, gemischtes", a stored note after a comma), its part and
     the steps as stored, after its own lead ("A recipe the household saved earlier …"), and
     holds the answer with the import's gate unchanged, so a dropped row comes back as
     `line-added` and a reworded method is refused. Three judgment calls: **the household's
     standing instructions are not sent**, because instructions switch the gate's page checks
     off and a tidy must never change rows or steps; **no rule-based fallback**, because the
     saved recipe already is what rules made of it, so a failure is said under the menu row
     and nothing changes; **no Fahrenheit pass**, the saved words stand. What the household made
     by hand stays (`keepSaved`): a step saved with its own links (`ingredients_set`) keeps them,
     carried to the rows its saved line became (a line split into two rows, "Salz und Pfeffer",
     links both by the same word; the first keeps the share); only steps that read their own
     text get the model's links; a saved timer goes to the piece of a split step that states
     its duration (else the first piece), and the other pieces get no timer of the model's; a
     step the gate kept as reworded is matched to the saved step it shares the most words with,
     so its links and timer stay too (both from the code review); a step that holds the words of
     two saved steps (the model merged them, `stepCovers`) carries both steps' hand links. The
     link items (`unused`, `shares-exceed`) are counted
     again on the kept links. **A sentence the model left out of a saved recipe is a thing to
     check** (coordinator's call, 2026-11-24; Lukas may change it): an import's page is still
     there, but a saved step is the household's own with no other copy. So for a tidy only, each
     one counts in the banner (`openLeftOut`, `openCount`), and the list stands open at the end
     of the steps, not folded: "The AI left this out. It is removed when you save." with **Put
     back** (it goes back at its place) and **Leave it out** (answered, it goes on Save; Put back
     stays). The second answer is ours: without it a tidy that rightly drops a teaser could never
     read "Nothing left to check". Imports keep their folded list, unchanged.
341. **An added line joins the part the model gave its neighbours** (2026-11-24; → plan 44's
     gate, fix). A page line no row came from took the card's part name ("Sauce
     (Bolognesesoße)") while the model named the same part "Bolognesesoße", so one part showed
     under two headings in the review. Now the rows that came from the same card part vote: the
     added line takes the part most of them are in (the first seen on a tie); with none, or no
     card part at all, it keeps the card's (or none). `tests/fixtures/review-drafts/kinds.json`
     changed with it (its Thymian line), and with it the review's "kinds" journey's picture.
342. **The review names what the draft was read from** (2026-11-24; → plan 45, fix). Every
     line that said "the page" (the banner's "Everything else matches the page", the check items'
     "The page says …", "Use the page's text", "This page has no method") now takes the draft's
     source: page, pasted text ("your text"), photos, or a saved recipe ("the saved recipe").
     The import page writes `source` on each draft it stores; a draft kept before that is read by
     `sourceOf` (a site → page, a `from-photo` item → photos, a recipe id → recipe, else text).
343. **The tidy's review lives under the recipe, `/cooking/recipes/<id>/tidy?draft=<id>`**
     (2026-11-24; → plan 48). The draft is kept like an import's, in the tab's `sessionStorage`,
     with `recipeId` and `source: 'recipe'`, so the address survives a reload. The route loads
     the recipe by the address's id through `getRecipe` (another household's is a 404), and Save
     posts to that route, which calls `updateRecipe` with the address's id, never one from the
     draft. The review opens a draft only under the recipe it names, so a tidy cannot be saved
     over another recipe of the household. The review posts the recipe's own tags and diet and no
     photo (the photo stays); "Edit everything" opens the editor with the recipe, so its photo,
     tags and diet are the recipe's and can be changed there as in Edit.
344. **The recipe rebuild's check-up** (2026-11-24, after plans 42 to 48). Three small things
     the walk through the running app and the repeated test runs turned up. **A test that
     failed about one run in six** (`tests/integration/expense-guests.test.ts`, "tells the
     guest's own payment from their side") expected the payment at the top of the guest's page.
     The dinner and the payment share a day, the ledger then orders by the millisecond a row was
     made and last by its random id, and the test makes both in the same millisecond, so the
     order was a coin toss. The test now finds the payment by its kind; the ledger's order is
     unchanged (two rows made in one millisecond do not happen by hand). **The link sheet's
     quote marks** were written in the component, so a German link row read “Zwiebelwürfel”
     under a heading that said „Topf“ verknüpfen mit: they are the catalog's now
     (`cooking.form.links.linkedWords`). **Dragging an ingredient into another part** (plan 46)
     had no test; `tests/e2e/cooking.spec.ts` now carries a row by its grip from one part into
     the other and checks it is saved there. While a row is carried, the gap the list opens is
     a hidden row, so a test counts it in the DOM, not by role.

345. **The recipe view's actions, after Lukas used it** (2026-12-08). Three changes to [7a]:
     the **way into cook mode moved to the top**, beside Add to plan as the other half of one
     row, because you open a recipe to cook it and the dark button sat under the last step;
     its label is **Cook / Kochen**, since "Kochmodus starten" wraps at half a 390px row. The
     row wraps (`flex-basis` in `em`), so at a large phone text size the two stack rather
     than squeeze. The **basket beside Add to plan is gone**: it opened the same picker [3e]
     as "Add to list" one line below, so two identical doors sat on top of each other; the
     link by the Ingredients heading stays, because it is labelled and stands beside what it
     picks from. Being the only door now, it got the **basket in front and a 44px
     tap area** (negative margins, so the heading row keeps its height): as a bare text link
     it was an 80 × 17 px target. It stays text: a tinted pill made a third button that
     competed with the two above it. The meta row **no longer says who added the recipe** — a household of a
     few people knows, and it crowded the line a cook reads. The design's [7a] still shows
     all three; the screen deviates from it on purpose.
346. **Cook mode: long steps stay at 24 px and scroll, and a step has two tabs, Step and
     Ingredients** (2026-12-08; Lukas's cook-mode feedback, sketch
     `design/sketches/cook-long-step.html`; replaces #337's two smallest sizes and plan 47's
     "fits without a scroll"). Plan 47 shrank a long imported step to 18 px so the text, its list
     and the chips fitted a 390 × 844 screen; at the counter that was too small to read. Now
     `stepTextSize` has three sizes, the last one (`--fs-24`) for anything over 220 characters,
     and a running ring takes no size off: the text scrolls in what is left. To give the text the
     room, the ingredients moved: a dark `SegmentedControl` (new `tone="dark"`, and a `count`
     badge on an option) under the progress bar, outside the scroll, switches between **Step**
     and **Ingredients** — every ingredient, the step's on top as one amber block, the rest
     below in recipe order (`CookAllIngredients`). It replaces the Ingredients chip and the
     peek sheet, whose highlighted rows had lost their inner padding to a CSS specificity slip
     (`.list li` beat `.here`). A short step (≤ 220) keeps its own list under the text as
     before (`listsUnderStep`); a long one shows only its text. Every step opens on Step. Get
     ready has no switch. Weighed and dropped, all four drawn in the sketch: a folded strip under
     the text (below the fold on exactly the steps it was for), pills pinned above Next (a new
     row on every step), amounts inside the sentence (Lukas preferred the tabs), and plain text
     tabs in the eyebrow (Lukas and I found the segmented switch clearer, and bigger for a wet
     hand). **The fade at the scroll's bottom edge now shows only while there is more below**:
     drawn always, it greyed out the timer chip of a step that just fitted on a slightly shorter
     phone. The e2e journey that held the list in view under a running ring now holds that the
     edge fades and a scroll reaches it.
347. **Every underline in cook mode answers a tap** (2026-12-08; amends #133). #133 left an
     amount-less underline as plain text, "nothing for a tap to reveal". In use, "Pfeffer" was
     underlined, ignored the finger, and never said that the row is "Salz und Pfeffer": an
     underline that does nothing reads as broken. Now every one is a button; the bubble shows the
     amount when there is one, the row's full name, and its note. A screen reader hears the name
     beside the word only when it says more than the word does.
348. **Finish stops the recipe's timers** (2026-12-08; amends #103 for one case). Timers belong
     to the app, not to cook mode, so walking out leaves them running in the dock — right for ×
     and for a timer bar's jump, wrong for Finish, which says the cook is over: the timer kept
     counting above the tab bar. `cookTimers.stopRecipe` cancels this recipe's running and paused
     timers and dismisses a rung one (its notification with it); another recipe's, or one set on
     no recipe, runs on. No confirmation: a timer still running at Finish is one the cook has
     already decided about.

349. **The done pop-up gets a raccoon, a Done button, and loses the standings** (2026-12-08;
     amends #277 and #299, deviates from the design's [4d]). Lukas found the pop-up crowded
     and without a real way out: six blocks in three container styles, and the only button
     was Undo. Three sketches, then three raccoon variants; he picked [R2] of
     `design/sketches/task-done-sheet.html` and asked for the points alone.
     - **A raccoon instead of the check badge**: new art, `task-done` (clipboard with a tick,
       fist up), perched on the card's top edge. It is a screen raccoon like `tasks`: listed
       in `mascots.json` with `perched` (so the flat-cut test holds it) and no album number.
       The modal is `bare` and draws its own card, because the panel's scroll would clip a
       raccoon standing above it. The raccoon's height is what the card leaves of the
       panel's 88dvh, 148px at most, and it is left out under a 750px viewport: a pop-up
       that scrolls to reach its buttons is worse than one without the picture.
     - **Done closes, Undo undoes**: a primary button, and Undo as a quiet link with an icon
       under it (44px tall). Before, the bottom of the pop-up read as "the way out is to take
       it back".
     - **Only the points**: the standings line ("5 points ahead of Elisabeth") is gone, with
       `memberStanding` and its copy. Home's strip and History say how the month stands.
     - **One line for what comes next**: "Due again 15 Dec · Lukas". The grey box, "Next due",
       and the "Rescheduled / On schedule" word (#299) are gone; the date itself is the
       answer, and the task row and sheet still say "monthly, first Sunday". Also gone:
       "logged to history", "{points} points shared by {n}" (the chip says "+10 points
       each"), "Tap to change", and the outline around the faces.
350. **Every step's ingredients are on the Ingredients tab, and a long step is 27 px, not 24**
     (2026-12-08; Lukas, after trying #346; replaces #346's list rule and its 24 px floor, and
     retires #338's list). #346 kept a short step's list under its text and moved a long one's
     to the tab, so walking through a recipe the list appeared and disappeared from one step to
     the next. Lukas: always in the tab, for consistency, and bigger text for long steps too;
     people can scroll if one is really too long. So the Step tab is the text and the timer
     chip, nothing else, and `stepTextSize` has two sizes: up to 100 characters `--fs-36`,
     anything longer `--fs-30` (the sketch's 27 px). `CookStepIngredients`,
     `stepIngredientLines` and `listsUnderStep` are gone; the tab's "For this step" block
     already lists every ingredient the step uses, including ones the text never names, with
     the step's share. "Salz · Pfeffer" on one shared row (#338) went with the list: on the
     tab each is its own row, as in the recipe's own list.
351. **The recipe editor: one way to make a part, an explicit way to drop one, Save at the
     bottom** (2026-12-08; Lukas's feedback on the rebuilt editor, plan 46; amends #326's
     editor layout). Parts stay stored per list (an ingredient's and a step's `section` each),
     because pages really have one side only: chefkoch, gutekueche and servus group the
     ingredients ("Für den Teig") and give the steps as one block. The screen makes them one
     idea instead:
     - **"Add part" only under the ingredients.** The one under the steps looked exactly like
       "Add step", which is added far more often. A step joins a part through ⋯ → "Move to
       part…", which lists "No part · at the top, above the parts" first, because rows without
       a part always stand above the first heading.
     - **Naming a new part can be backed out of**: ✕ beside Add, Escape, or leaving the field
       empty. Before, only Escape, which a phone has not got.
     - **Dissolve part is a button**, under the field the ✎ opens; an emptied name puts the old
       name back. "Leave it empty to join the part above" was a removal nobody would guess.
     - **The only step has no Delete** (it only emptied the step, since there is always one to
       type into); a ⋯ menu with nothing left in it is not drawn.
     - **The ➕ opens the ingredient sheet** for a new row, with the typed line already read
       into it; "New ingredient", Add, no Remove; closed, nothing is added.
     - **The add field's focus is the ➕ dot filling sage**, not an inset ring: the card's
       rounded corners clipped the ring's.
     - **Save is a sticky bar at the bottom** (`ui/ActionBar`), in the editor and the import
       review alike; the header keeps Cancel/Discard and the title. No other screen has its
       primary action top right, and the editor already had a second Save at the bottom.
352. **The import review claims nothing it did not check** (2026-12-08; Lukas; amends #342's
     banner lines). "Nothing to check · All 22 ingredients and 10 steps match the page" also
     showed when nothing was compared at all: without AI, or from photos, where "Nothing to
     check" stood right above "Check it against the cookbook". With nothing asked, the banner
     now says "Imported automatically · Have a quick look that everything was read right." (a
     tidy: "Tidied up automatically"), in a neutral box; the gold count and the sage "Nothing
     left to check" stay for when there were questions. "Links are a guess", "Everything else
     matches …" and "All … match …" are gone, and with them the banner naming its source.
     Two more small ones from the same feedback: the Tags block no longer dots an import's
     tags or says where they came from (the whole draft came from the same page), and Diet
     lost its "pick one" (one chip or none says so by itself). The sorting pass keeps its
     dots, where a guess sits next to tags somebody chose.
353. **A recipe keeps its link to the original** (2026-12-08; Lukas, on the import). The import
     showed the page's host in the review and lost it on Save. Now `recipes.source_url`
     (migration 0032) holds the page a link import fetched, `page.finalUrl` (where the
     redirects ended, so a shortened share link is stored as the recipe page), carried as
     `RecipePrefill.sourceUrl` through the review (`Review.sourceUrl`, posted as a hidden
     field) and "Edit everything" (`EditorOpening.sourceUrl`). The editor's last basics field,
     "Link to the original recipe" (`type=url`), adds, changes or (emptied) removes it for any
     recipe. **Only an http(s) link is ever stored** (`readSourceUrl`): the form reader refuses
     anything else on its own field (`RecipeFormField` gains `sourceUrl`), the service stores
     anything else as NULL, and the read path runs it once more, because the value lands in an
     `href`. A link typed without its scheme is read as https; credentials in it are refused;
     2000 characters at most. **Absent leaves it be**, as with tags: a page open from before
     the field, or a tidy draft kept before drafts carried it, posts no field and keeps the
     link (`reviewSourceUrl` falls back to the saved recipe's). The recipe view puts it at the
     end of the meta row as "Original on chefkoch.de ↗" (host without `www.`, new tab,
     `noopener noreferrer`, the meta row's grey and an underline), metadata rather than a third
     button beside Add to plan and Cook; the review shows the same link in its meta line,
     outside the name's button (a link inside a button is neither). Duplicate copies it, the
     tidy action puts the recipe's own into its draft, Share ends the text with
     "Original: {url}". Paste and photo imports have none.
354. **The AI import cleans the recipe name; the page's title stays one tap away** (2026-12-08;
     Lukas: "Julies feine Gemüselasagne von CookingJulie" should be "Gemüselasagne"; amends the
     gate's "the card's name, or the model's when it only shortens it"). The prompt asks for
     the dish only, taken from the title by leaving words out: no author, blog, site or brand,
     no possessive person, no praise about the cook, every word about the dish kept. The gate
     used to accept the model's name only as a **prefix** of the card's, which threw away
     exactly this kind of cleaning; it now accepts any name whose every word stands in the
     card's title (`cleansName`: lower-cased, a word may be part of a longer one, "Lasagne"
     from "Gemüselasagne"; three letters at least), and refuses one with a word of its own
     ("Crêpes" for "Palatschinken" still gets the card's). Where the kept name differs from
     the title (not just in case or spacing), the gate adds an **`info`** item, `renamed`, with
     the title. The review shows it as a quiet grey line under the name, "On the page:
     „…“" / "Auf der Seite: „…“" with **Use that** / **Den nehmen**, gone once taken or once
     the name reads as the title. Not a `check`: it does not raise "N things to check", because
     a cleaned name is not a doubt about the recipe, and the title is never lost. A tidy (#340)
     runs the same prompt and gate on the saved name, so "Julies feine Gemüselasagne von
     CookingJulie" saved before this is cleaned too, with "Saved as „…“" / "Bisher: „…“" and
     the same one tap back; a name the household gave ("Omas Apfelstrudel") can lose words
     there, and that line is how it gets them back. Considered a
     second name field in the basics sheet (hidden), and a `check` item (it would make every
     blog import look unsure). An instructed import ("vegan, please") keeps the model's name
     as before and offers nothing. The fake AI echoes the card's name, so its drafts and the
     recorded answers are unchanged; the review's saved drafts gained the item (the Chefkoch
     answer leaves "von Callista" out).
355. **An amount has one owner, any amount can be linked by hand, and what the matcher
     recognises arrives linked** (2026-12-08; Lukas; amends plan 46's link sheet and #325).
     Lukas saw "2 TL" linked to both Schmand and Käse, a "150 g" he could not link to Käse
     because a line break and four words stood between them, and suggestions he had to
     confirm one tap at a time, though Save stored them anyway.
     - **One owner** (`ownsAmount`): an amount is taken by the word it stands before over one
       it stands after, then by the nearer word; an exact tie goes to nobody, and an amount
       another link holds is never taken again. The matcher's words compete with each other
       and with the step's links (`offeredLinks`). A line break was not the cause: `\s`
       matches it.
     - **Tapping an amount asks which ingredient** ("“150 g” belongs to"), the step's own
       first, and links it wherever it stands. Cook mode finds it by `placeAmounts`: beside its
       words as before, else its one place in the step. An amount said twice, neither beside
       the word, is refused: which one would be a guess. A text edited later so that the digits
       only stand in a time ("5 Minuten") rewrites nothing. The import's gate keeps the strict
       rule: the model's amounts must stand beside their words.
     - **Suggestions are links**, solid, with ✕, materialized as the sheet opens; the dotted
       underline, "Link … to …?" and the Suggested list are gone. The editor's Ingredients row
       names them as linked, in the ingredient list's order. A saved step whose text was edited
       still saves its new words only when its sheet is closed with Done: a word a household
       left unlinked is not linked behind its back by editing the step.
356. **The review's step sheet reads like the editor's step, and can be walked** (2026-12-08;
     Lukas: editing a step in the review looked nothing like the editor). The text, then the
     editor's two rows, **Ingredients** and **Timer** (the editor's timer sheet; the review's
     `setStepTimer`), each sheet coming back to the step when closed. **Go through** beside
     the Steps label opens step 1 with **Next**, step by step to the last, which says Done;
     removing a step on the way goes on to the next one. Lukas asked for a step-by-step check;
     a separate mode would have been a second review, so it is the same sheet with Next.
357. **The review splits "Salz und Pfeffer" into two rows** (2026-12-08; Lukas). The AI import
     already does (SPEC §4.7); a page read without AI kept one row that no step could link
     twice. `splitPair`: two single words joined by "und", "and" or "&", with no amount and no
     note, and no check asked about the line (the check stands on its row); each half is
     linked where a step's link names it, both without words where it names neither. "Rot-
     und Weißwein", "Mac and Cheese Sauce" and "Salz oder Pfeffer" stay one row, and a tidy
     keeps the household's rows as they are. Linking two words to one row already worked.

358. **A meal holds several dishes** (2026-12-08; Lukas: "a salad and a main dish for dinner").
     The `UNIQUE(household, date, slot)` from #126 is gone (migration 0033); a row is a dish.
     `planMeal` adds unless it was given the dish being edited, so the plan sheet's "Replaces
     {name}" became "Served with {names}" and nothing on a day is overwritten any more. Defaults
     chosen with Lukas: a cook per dish (one makes the salad, the other the main); the first
     dish planned leads — Home's card shows "Schnitzel + Salad" with its photo, link and cook,
     and "+N more today" counts other meals' dishes only; a meal of several dishes is tagged
     once in the week, and a dinner-only day stays untagged. A new dish opens on dinner from an
     empty day, on the tapped dish's meal from "Add another dish", and on the recipe's tagged
     meal from "Add to plan" (`slotForRecipe`, replacing `nextFreeSlot`), so a salad joins
     dinner rather than landing on a free lunch. The shopping pick stays one per dish; cook mode
     stays one recipe.
359. **At most one legendary raccoon a day** (2026-12-15; Lukas met two surprise visitors in one
     day; → SPEC §2, `services/raccoons` `metLegendaryToday`). Each slot rolls on its own (#257),
     so a day could bring two, and the midnight raccoon one more. Now a surprise visitor stays
     away once the member has met any ★★★ raccoon that day; the slot shows its everyday pose.
     - **Met, not drawn**: it reads the album's sightings. Capping the rolls alone would let a
       visitor nobody saw, or a midnight raccoon on one night in three, use up the day, and cut
       the visitors' odds by a third. For someone who looks in all three slots they barely move.
     - **The slot still holds still**: the current slot's own sighting doesn't count, so a
       reload keeps the visitor. The night before counts as today, because it is dated by the
       evening it began and the midnight raccoon is met after 00:00.
     - Two in a row on either side of midnight (thief at 20:00, midnight raccoon at 00:30) are
       two days, and stay possible.
360. **A started timer says when it rings and when it may not** (Lukas 2026-12-15, after one stayed
     silent during a YouTube video; → SPEC §4.6, `components/cooking/TimerWarningSheet.svelte`,
     `lib/timer-warning.ts`, sketch `design/sketches/timer-warning.html`).
     - **No way to the phone's own alarm, checked again.** Chrome opens only activities that declare
       the `BROWSABLE` category; AOSP's clock doesn't for `SET_TIMER`, and asks for the `SET_ALARM`
       permission, which Chrome doesn't hold. Notification Triggers was ended, and
       `navigator.audioSession` is Safari's alone. What would work is a small Android app of our own,
       or an Apple Shortcut each person builds by hand (untried). Neither is worth it for this.
     - **Why the video won is not proven.** Chrome asks Android for the sound only once a track can
       be heard, so the wait holds nothing; refused at the ring, it pauses the track. Android 17
       also silences background apps more strictly, and a video can push the app out of memory.
     - **Over the running timer, not before it**: a question first would cost the seconds the timer
       is for. The title says it runs because the sheet covers the ring.
     - **One sheet, sorted by phone.** `canTrack`, the test the track itself starts by, decides
       which group a locked phone is in, so the list follows if iPhones ever get the track. One
       list for everybody would be wrong for one of them.
     - **"Swiped away", not "closed"**: leaving the app on Android keeps the track, swiping it away
       doesn't. Lukas read the first draft's "closed" as the former, rightly. The swipe is how the
       track works, not something heard on a phone yet.
     - **Remembered per device**, like the push prompt: what it says depends on the phone.
     - **Nothing about notifications being off** (Lukas, the same day, on seeing it): the line
       "you won't hear about it at all" is gone, and so is the promise of one on such a device.
361. **The owner decides which tabs there are, every member their order** (2026-12-15; Lukas). First
     proposed as one personal setting (hide and order your own bar). Lukas asked how a tab then
     ever goes for everyone, and it couldn't: each member would have to hide it, and a housemate
     could still put you in an expense on a tab you don't see. So on/off is the household's and the
     owner's, like the name and the AI keys; only the order is yours. What that costs: you can't
     hide a tab your housemates use, only drag it to the end.
     - `households.tabsOff` stores what is **off**, so a tab the app gains later is on for everyone;
       `members.tabOrder` is null until touched and keeps switched-off tabs in their place
       (`$lib/utils/tabs`, migration 0034).
     - Closed in one place: `requireMember` knows the route, so it sends every load and action under
       an off tab Home. The sweeps (`reminders`, `holidays`, `expense-recurrences`) ask `isTabOff`.
     - Turning Expenses on skips the occurrences missed, and turning Tasks on marks what slipped as
       nudged: a backlog of rents or a burst of pushes is nobody's wish.
     - The album still counts the two reminder raccoons, which a household without Tasks can't
       meet; not worth an album size per household.
     - "Features" / "Bereiche", not "Tabs": it turns off more than a tab. The onboarding step for
       it comes later, at Lukas's request (→ #362).
362. **Creating a household asks which tabs it needs** (2026-12-15; Lukas, on a picture of it). The
     step sits between "Set up your home" and the invite, so there are three now, and has no frame
     in the design.
     - **After the household is made, not before:** the answer needs somewhere to be stored, and
       whoever closes the app halfway simply has everything on.
     - **No "Skip":** Continue with nothing touched does the same thing (cf. #28, one way out).
     - **No "Home is always there" line here**, on Lukas's word. Settings → Features keeps it.
     - `setTabs` stores the whole choice in one go and shares its rules with `setTab`; the rows are
       one component, `shell/TabSwitches`.
     - The invite step and the invite landing no longer name the shopping list, tasks and meal
       plan: the household may not have them. The landing also stopped saying "with Google", since
       an email code works too (#178).
363. **The timer warning promises the open app and nothing more** (Lukas 2026-12-15, after his
     phone paused the track during a timer; replaces #360's "one sheet, sorted by phone"). #360
     listed a locked phone and another app under "Normally rings" on Android, because the track had
     rung there. A track the system can pause is not a promise, so both moved down, every phone
     gets the same list, and "swiped away" is "closed" again: with no case that rings in the
     background, the difference no longer matters. The track stays, since it often does ring;
     the line under the group says "perhaps only the notification" for that reason.
364. **A track the phone paused catches up with the clock** (2026-12-15; found while looking into
     Lukas's paused track; → `AlarmTrack` `#catchUp`). A paused track resumed where it stood, so a
     three-minute call made the ring three minutes late, even with the app open: the live alarm
     saw a playing track and stood down. On resuming it now jumps to where the clock is, past zero
     straight to the ring, and more than 10 minutes past it stays quiet. Once the live alarm has
     rung in its place the track is dropped, so it can't ring again later.
     - **Not resumed by force.** What paused it is unknown, and restarting a track from a hidden
       page is what Android 17 restricts. Coming back to the app and tapping still starts a new one.
365. **The test environment can fill, empty and restart a household** (2026-12-15; Lukas, who wanted
     to see every part empty, with data, and from onboarding). SPEC §12 "Test environment".
     - **Two locks, both on the server:** admin mode, and a server whose data is there to be thrown
       away (`hasTestTools`: `APP_STAGE=test`, a dev server, or the browser tests). On the
       household's deploy the group is not drawn and its actions are a 404, for an admin too.
       `test-tools-guard.test.ts` holds that.
     - **The demo data moved into the app**, `server/demo/`, one function per tab, because the
       image ships no `scripts/`. `npm run db:seed` writes the same rows through it; every flag's
       database was compared before and after the split, row for row.
     - **Fill replaces, the script adds.** A button should give the same screen every time; the
       script still never touches what is there (#25).
     - **Empty means "as onboarding leaves it"**: the three first lists come back, the default
       split is equal, and guests go with the expenses.
     - **Start over deletes the household for everyone in it.** Accounts stay, so joining can be
       tried again as well as creating. The demo housemates' accounts go: nobody can sign in to
       them. The browser's own memory (`localStorage`) is cleared too, or the install and
       notification hints dismissed the first time would be missing from the second.
     - **The AI keys come along** (Lukas): they wait up to 30 days in `verification`, Better Auth's
       table for things kept per account that expire, and move to the next household the same
       person creates. A column or table of their own would be a migration on the household's
       database for something only the test one uses. Only the keys and their models: the AI
       instructions are the household's, and start over with it.
     - The raccoon album is left alone by Fill and Empty (it belongs to no tab) and starts over
       with the membership.
366. **Installing is asked once at the end of onboarding, and the browser's offer is caught
     app-wide** (2026-12-15; Lukas, after the card on Home came and went). Chromium fires
     `beforeinstallprompt` once per page load, and only `InstallPrompt` on Home listened: an offer
     made on the login page or another tab was lost, and leaving Home forgot it.
     - **A page can't force an install.** Chromium's dialog needs its offer and a tap; Safari and
       Firefox have no dialog at all, so they get steps to follow. `navigator.install()` and the
       `<install>` element were still origin trials when this was built.
     - **At the end, not the start:** an installed iPhone app keeps its own cookies (→ #178), so
       installing first would mean onboarding twice, and losing the invite code.
     - **Outside the "step x of 3"**, since joining has no count and the installed app skips it.
       The invite's button is "Continue" now; "Move in" (#28) moved to the end of this step.
     - **"Later" holds for the visit, "Not now" on Home for good**, and Settings → This device has
       the way back from both. Installing no longer counts as "Not now", so a browser whose app
       was removed may ask again.
     - **An iPhone gets no card on Home.** Three steps are too much for one; onboarding and
       Settings have them.
     - **"Already installed" can't be told from "can't install"** in a browser tab: both simply
       make no offer. The note under the menu steps says both.
367. **Housemates are reminded of a birthday the day before, or on the last shopping day**
     (2026-12-15; Lukas, on `design/sketches/birthday-reminders.html`; SPEC §15). One push and a
     card that stays until the birthday is over, to everyone but the birthday person.
     - **The last shopping day** because the day before a Monday is a Sunday, when a present or a
       cake can no longer be bought. `utils/holidays.ts` already knew which days those are.
     - **Amends #216**, which never sent a birthday to housemates. They still never get the column,
       only the name and the day once the reminder is due. Birthdays entered before this count too.
     - **No note under the birthday fields** (Lukas): the old one about the raccoon is gone, and
       none says that the others are told.
     - **The push is claimed per birthday person, not per day**, so members can share a day and one
       who adds theirs at noon is still announced.
     - **Away members are told**: the pause is about chores (#60), and you can congratulate from
       anywhere. No push on the day itself, and no way to dismiss the card: it is up for two or
       three days a year per housemate.
     - **The shopping list gets no "add a cake" shortcut**: the birthday person reads that list.
368. **Offline shows what was there, read only** (Lukas 2026-12-15; replaces #56's "never pages").
     #56 had two objections to keeping pages: a household believing yesterday's list, and data left
     on the phone after signing out. The bar with the time answers the first, deleting the copies
     on sign-out the second.
     - **No ticking off offline**, on Lukas's word. It was offered as a second step (ticks kept on
       the phone and sent later) and the answer was read only. So the list can be read in the shop and
       ticked once there is signal.
     - **The main tabs and what was opened, not the whole cookbook**: people mostly cook at home
       with Wi-Fi, and it would need a download of its own.
     - **Whole documents rather than data.** After a tap inside the app the browser has only the
       part of the data that changed, so a copy is fetched again in full. One small extra request
       per screen, and offline there is nothing but ordinary pages to open.
     - **Changes are refused in one place**, a capture listener on the window, not in fifty forms:
       a form added later is covered without knowing about it. Buttons are faded, not `disabled`,
       so a tap can say why.
     - **Asking first on coming back.** `refetchOnFocus` used to refetch blindly, and a failed
       refetch makes SvelteKit load the page again: unlocking the phone with no signal replaced the
       recipe on screen with "You're offline". Now `/api/health` is asked first.
     - **Timers are noted on the phone** (`localStorage`, by when each ends). Offline every change
       of screen is a new document, and the list in a copy could bring back a stopped timer.
       Stopping one offline is noted too (`timer-client`) and sent on later. Before, the DELETE
       was simply lost, and the stopped timer came back with the next load. It is noted before
       the server is asked, so closing the app right after loses nothing, and sent on the next time
       the app opens with a connection. Paused timers are noted as well: they exist on no server.
     - **Old copies are renewed only by the worker of the build the server runs.** Two deploys in a
       row otherwise had the worker in between fetch them all again on every screen, and file them
       where it didn't look.
     - **Copies survive a deploy**: they are fetched again from the new build before the old goes.
       A copy whose build's scripts aren't on the phone yet is never opened: it would be a page
       without a script or a style.
     - **No deadline on data requests.** The first version failed one after 3 seconds in the
       service worker. On a slow line that looped (the copy's own catching-up was cut off, which
       loaded the page again), or ended on SvelteKit's error page. Now the page itself opens the
       copy after 3 seconds, and the catching-up takes as long as it takes.
     - Recipe photos are not copied: `/api/uploads` is already cached by the browser for a year.
369. **Onboarding asks which notifications you want, then for the permission** (2026-12-16; Lukas, on
     `design/sketches/onboarding-notifications.html`; SPEC §1.5b). Until then only a card on Home
     asked, and it promised "A nudge the morning a task is due. Nothing else.", which had stopped
     being true with expenses, birthdays and shop closing days.
     - **The switches come with the question** rather than staying in Settings: they say what you
       would be agreeing to. That matters because "Block" can't be asked again, only undone in the
       browser's settings.
     - **Before installing, not after.** The install step ends in another window or, on an iPhone, in
       another app; what comes after it would not be seen.
     - **An iPhone is asked in the installed app**, by Home's card: Safari has no push before that.
       The card opens the same screen instead of the bare dialog, so there is one place that asks.
     - **The dialog is opened while the form is on its way**, not after it: a browser only opens it
       straight from a tap.
     - **All switches off counts as "no"** on this device, so Home's card doesn't ask again.
     - **"Later" is for the visit**, like the install step's (#366).
     - **The e2e server got a public VAPID key** without its private half: the browser side can be
       tested, and nothing can be sent.
370. **The whole grip drags, and the tab order has arrows** (Lukas 2026-12-16: "schwer zu erreichen
     weils zu klein ist"). The grip was 44px wide and looked fine in the code, but
     `svelte-dnd-action` refuses a press on a form control (anything with a `value`), and every
     grip was a `<button>`: only the 18px icon inside it answered. A list's items and a recipe's
     ingredients had it too, and from the keyboard none of the three worked at all.
     - **One `ui/DragGrip`**, a `<span role="button">`, instead of three copies.
       `tests/conventions/drag-grip.test.ts` keeps `use:dragHandle` in it. The tests that existed
       pressed the exact middle, which was the one spot that worked.
     - **In the tab order the whole row is the grip**, since there is nothing on it to tap, and
       arrows do the same without dragging. They are Manage lists' arrows (#44), now shared as
       `ui/MoveArrows` and 44px wide there too, up from 36.
     - **No arrows on a list's items or a recipe's ingredients**: those rows are full and long, and
       their trouble was the grip.
     - Putting a row down from the keyboard sends `consider` and never `finalize`, so whatever
       notes a drag in hand has to read the trigger.
371. **"Always at home" can be seen and entered** (Lukas 2026-12-16; adds to #123, which only
     learned). He asked how the app knows and whether he could set it. Nothing showed what had
     been learned, so a wrong guess could only be undone by meeting it in a recipe.
     - **Entered names stay when they are bought** (`pinned`); learned ones go, as before. Somebody
       who writes "olive oil" has made a statement, and one empty bottle doesn't take it back.
     - **The sheet marks what was learned**, because the two behave differently.
     - **The field offers the recipes' own names.** The match is the exact name, so "Öl" does
       nothing for a recipe that says "Olivenöl". No looser match: "Öl" would then also leave off
       the sesame oil nobody has.
     - **Every member, not only the owner**: anyone could teach it before by unticking.
372. **Gemini thinks at `low`, and a model that refuses the setting is asked without it** (#214,
     2026-12-19; Lukas: every import, photo and link, ended in "Gemini took too long"). Nothing in
     the code had changed. `gemini-flash-latest` had moved on to a Gemini 3 model, and those think at
     `high` unless asked otherwise. Measured with a real key and the import's exact request: a pasted
     recipe took 31 s, a photo of it 38 s, and the Chefkoch lasagne page 133 s. On that page the model
     thought for ~23 000 of the 24 000 output tokens, ran out of room (MAX_TOKENS) and still produced
     nothing. The 120 s budget (#146) cut it off first.
     - **`thinkingConfig.thinkingLevel: 'low'`** (`providers/gemini.ts`): 9 s, 11 s and 24 s for the
       same three. Four harder pages took 21–37 s (the goose roast, 36 rows and 39 steps, was the
       slowest), and every draft passed the gate. Copying lines into a strict schema needs little
       thought, and each thought token is time spent watching a spinner. `minimal` is refused by the
       current Flash.
     - **Refused → asked again without it.** The 2.5 family takes a `thinkingBudget` and no level,
       and future models may refuse one. A 400 the setting causes reads as `model-unsupported` or
       `failed`, so on either code the adapter sends the request once more without `thinkingConfig`.
       The 400 comes back at once, so the retry costs no time. A real refusal (no images) simply
       repeats.
     - The budget stays 120 s, because the wait was the model's thinking, not a budget that was too
       short. The Settings connection test (1 024 tokens) benefits too: a high-thinking model could
       spend all of it before answering.
373. **An input is measured before it is read** (2026-12-30, from the input audit). The app is one
     process on one thread, so a post that takes ten seconds to refuse stops every household for
     ten seconds, and anyone can sign up. `maxlength` in the markup is no limit: a post needs no
     form. So the server checks a text's length, and a list's, before a pattern, a loop or a
     query sees it. The first three: an expense's amount (40 characters; 60,000 took 1.7 s in a
     pattern whose time grows with the square), a split's people (100), "Always at home" (the 200
     its field allows; one post had written 200,000 rows).

374. **`npm audit fix`, and a check that warns** (2026-12-30, the security audit). The production
     advisories that attacker-controlled bytes could reach are cleared without a major version:
     sharp (every photo), Kit (the `Accept` header, unauthenticated), node-html-parser and its
     selector libraries (every imported page), zod, nanoid, devalue. Better Auth went to 1.7 with
     them; its tables are unchanged, so there is no migration.
     - **What stays open** needs Kit 3 or a downgrade, and none of it reaches the app: remote
       functions (a flag we don't set), prerendered pages (none), a catch-all page with a form
       (none), cookie names from user input (ours are constants), and an old esbuild inside
       drizzle-kit, which only runs on a developer's machine.
     - **`npm run check:audit` in CI warns about new high and critical ones and never fails.** An
       advisory appears on a random day, and a red gate would then hold back an unrelated fix. Not
       Dependabot: its security PRs always target the default branch, `main`, and no agent or bot
       opens a PR there (#161).
375. **Every answer carries security headers, and a page runs only its own scripts** (2026-12-30).
     There were none: the app could be framed by another site, and an injected script would have
     run. One function wraps every answer of `handle`; the page's policy is Kit's own.
     - **A nonce for `app.html`'s install script, not its hash.** Kit fills in
       `%sveltekit.nonce%`, so editing the script can't silently stop the app from being
       installable, which a forgotten hash would do. The tests' clock script borrows it.
     - **`style-src` keeps `'unsafe-inline'`**: Svelte writes `style="…"` attributes, and a nonce
       can't cover those. Injected style can't read or send the household's data here, since
       pictures and requests only go to ourselves.
     - **Pages are `no-store`.** The offline copies are untouched by it: the service worker fetches
       and stores them itself. A copy now keeps the policy it was sent with, nonce included.
     - **HSTS without `includeSubDomains` or preload**: other things live on that domain, and
       preload is close to irreversible.
     - **`Referrer-Policy: same-origin`**, because an address can hold an invite code. A guest's
       page stays at `no-referrer` (#289). The whole app can't: a form's `Origin` would be `null`,
       and Kit's cross-site check refuses that.
     - The browser tests watch for refusals in every context they open, because a refused script or
       picture says nothing in the app.

376. **An imported page can't hold the server up** (2026-12-30; adds to #109). The server reads a
     page somebody else wrote, in the one process that answers everybody. A 3 MB page made for it
     kept that process busy for minutes: 27 of 103 hostile pages took over ten seconds, the rest up
     to five. Now the slowest of 153 takes a third of a second, and all 22 fixture pages read
     exactly as before.
     - **No pattern may start over at every `<`.** The JSON-LD is found by a plain scan, tags are
       only looked for up to the last `>`, and the patterns for a site's leftovers stop at the next
       opening bracket.
     - **The page is parsed once instead of up to four times, and only its content.** Scripts,
       styles, drawings and comments go first, in a linear scan. What is left ends after 1 MB,
       30,000 elements or 200 levels; real recipe pages have at most 250 KB, 2,300 and 32. It ends
       there rather than being refused, because the recipe comes before the comments.
     - **A card is at most 500 rows and 30,000 characters.** The import keeps 60 ingredients and 40
       steps, and the longest real method has 5,800 characters.
     - **The download cap stays at 3 MB.** Real pages reach 2 MB, nearly all of it script.
     - **No worker thread with a time limit.** It would stop anything, but it needs a second bundle
       that works in the dev server, the tests and the container, and the goal is met without.

377. **The import connects to the address it checked** (2026-12-30; ends #109's exception for DNS
     rebinding). #109 was written for two people. Sign-up is open now, so anybody could point a
     name at a public address for the check and at `169.254.169.254` or the database next door a
     moment later, for the connection. The check now sits in the connection's own name lookup
     (`publicLookup`), on every hop, for pages and photos: one lookup, one answer, used for both.
     - **`node:http` instead of `fetch`.** `fetch` can only be told how to look a name up through
       `undici`, which would be a new dependency for one callback. The answer is still handed on as
       a `Response`, unpacked and counted while it arrives, so the size cap holds for a small
       download that unpacks into a huge one. Seven live recipe sites answered byte for byte as before.
     - **Every connection is its own** (`agent: false`): a kept one may have been opened by other
       code, without the check.

378. **Ten wrong invite codes in ten minutes, and one answer to "who is asking"** (2026-12-30;
     `server/invite-limit.ts`, `server/client-address.ts`). Finding a code opens a household, and
     nothing stopped anybody from trying them all: 31^6 is 887 million codes, and our server
     answers about 500 a second, so with 100 households one was found in about five hours.
     - **Per address, and only failures count.** Every door asks through `lookUpInvite`: the link
       `/j/<code>`, its button, and the join screen's address, form and submit. A household
       joining from one Wi-Fi never gets near the limit. One address now needs 17 years for the same.
     - **An IPv6 address counts by its /64**, which is what one home or one rented server has to
       itself, and its /48 has 30 tries.
     - **After 300 wrong codes from everybody within the window, an address has 3 tries instead of
       10** and the log says that somebody may be guessing. That slows a thousand addresses down to
       weeks. It never reaches zero, because then anybody could stop everybody from joining.
     - **Codes keep their six characters and don't expire.** The design has six boxes, and people
       read codes out to each other. A code can be replaced or revoked in Settings.
     - **The address is the last one in `X-Forwarded-For`** (`ADDRESS_HEADER` and `XFF_DEPTH=1` in
       the Dockerfile), because the proxy writes that one itself. A client can put anything before
       it. Without the header it is the connection's own address, so a missing header is neither a
       500 nor a shared limit.
     - **Better Auth reads the same address**, from a header `hooks.server.ts` sets on every request
       and drops when a client sent it. Before, it read `X-Forwarded-For` itself and put everybody
       into one bucket as soon as that held two addresses (→ #178).
     - **In memory**, for the reasons in #183. All addresses share one window that is thrown away
       whole, so there is nothing to clean up.

379. **A push when somebody joins, without a switch** (2026-12-30; `joinHousehold`, SPEC §1.5).
     Whoever has the code is in, so the people already there should notice if it isn't who they
     expected; the push opens Members, where the owner can remove them. No switch: it comes a
     few times in a household's life, and one that is off would be off on the day it matters. It
     also waits a week for a phone that is switched off, where a nudge waits twelve hours (→ #58).

380. **GitHub Actions run at a fixed commit** (2026-12-30; all eight workflows). `@v6` is a tag its
     owner, or whoever takes their account, can move to other code, and that code would run with
     our tokens and the key for the agents. Each `uses:` names the commit now, with the version
     beside it for people; `tests/conventions/ci.test.ts` refuses anything else. The price is that
     updates no longer come by themselves: raising one is looking up the commit of its tag
     (→ TESTING.md "The audit"). Nothing is built for that, a stale action still runs.

381. **Removing someone closes what they knew** (security audit 2026-12-30). Losing the membership
     was enough for every page, and not for what works without one: the invite code, a guest's
     link, a stream already open, a timer already set.
     - **The invite code is replaced on every departure**, leaving included: whoever has gone knew
       it, and could walk back in as a new member. A revoked code stays revoked.
     - **Guest links are cleared only on a removal.** Somebody who leaves by choice is no reason to
       break the links a household has sent to its friends. The confirm names the guests whose link
       stops, since somebody has to share it again.
     - **Guest links are no longer part of any page's data** (supersedes the last sentence of #288):
       the token was in every load that lists people. The sheet asks for the one it shows.
     - **The live stream checks at its one door**, before every write, that the session and the
       membership it was opened with still exist. The alternative, closing streams from the code
       that removes a member, would need the same call in every way out there is or will be
       (leaving, starting over, signing out). An idle stream notices at its next heartbeat, 25 s.
     - Running cook timers of the one who left are deleted; they would have gone on ringing.
382. **A device's notifications belong to whoever is signed in on it** (2026-12-30). Signing out left
     the subscription alive, so a handed-on phone kept showing the household on its lock screen.
     - **Signing out lets go in two halves**: the server's row first, because deleting it needs the
       session, and the browser's own subscription only after the sign-out worked, so one that
       failed doesn't cost anybody their notifications. Two seconds for each, then it goes on.
     - **Every app start posts an existing subscription once**, and the upsert moves the row. This
       is for sessions that ran out, where nothing signed out. It never asks for permission.
     - Leaving a household changes nothing here: pushes go to a household's members.
383. **Push goes only to the push services browsers use** (2026-12-30). The endpoint comes from the
     browser and the server later posts to it, so any address would do as a way to make the
     server call hosts of somebody's choosing. `server/push-services.ts` lists Google, Mozilla,
     Apple and Microsoft, from their own documentation; https, the default port, no credentials.
     A refused host is logged by name only: that is how a browser with a new service shows up.
     A row from before the list is dropped, not called, the next time something would be sent to
     it. At most 20 devices a person, the oldest goes.

384. **One copy of every shared part, and the podium is gone** (the code review of 2026-12-29; adds
     to #75 and #296). Forty-three sheets each told their page they had closed, thirty wrote out the
     same submit callback, sixteen files hid text from the eye under four names. A fix to any of
     them had to be found and made as often.
     - **The homes:** `ui/dialog.svelte.ts`, `ui/ConfirmModal`, `ui/FormError`, `ui/RichText`,
       `ui/ToastShell`, `cooking/WordField`, `lib/form-submit.svelte.ts`, `lib/copy.svelte.ts`,
       `lib/remembered.ts`, and the classes `.sr-only` and `.micro-label` in `app.css`.
       `tests/conventions/shared-parts.test.ts` refuses a second copy.
     - **A refused form is always announced** (`role="alert"` in FormError). Half of them were and
       half were silent, and one part can't do both.
     - **Features keeps a confirm of its own**: it is drawn larger and without red.
     - **The podium is deleted**, component, types and copy. The points board replaced it in the
       app long ago, and only the design gallery still drew it. #75 stays as the record of how it
       ranked, in case it is wanted again.

385. **A household has room for a lot, not for everything** (security audit 2026-12-30). One account
     could write tasks, items or expenses until the disk was full, and each feedback report became
     a public issue. `server/limits.ts` holds one table of numbers no household reaches by living
     with the app, and every insert a member can cause asks it first.
     - **Only adding is refused**, with one sentence. A household already over a number keeps every
       row and can edit and delete; an undo and the next expense of a running series never ask.
     - Bought items, and deleted expenses until their purge, count: they take the same space.
     - **A full "Always at home" learns nothing new** but refuses only names typed in by hand, so
       putting a recipe on the list never fails over it.
     - **Live streams make room instead**: the eleventh of a member closes their oldest and tells
       that browser to wait ten minutes, or its reconnect would close the next one in a circle.
     - **Still open**: finished tasks and the names the add field remembers have no number.
       Somebody who adds and deletes in a loop can grow them, slowly and for themselves only;
       cutting them would cost points or suggestions.

386. **A form is read by one small set of readers, and a wrong value is refused** (2026-12-30; adds
     to #373). Every action had its own way to read a field and its own idea of what a wrong one
     means: an impossible return date ended a holiday, "1,5" points became 10, a repeat with an
     impossible interval was saved without repeating. Now `lib/server/form.ts` has a reader per
     kind of field: not posted is the default, posted and unreadable is a 400 with a sentence.
     `tests/conventions/form-readers.test.ts` keeps `form.get` out of the actions, and
     `tests/integration/input-fuzz.test.ts` posts some forty odd values into every field.
     - **`BadField` is thrown, not returned**, and `formAction` turns it into the answer. Forty
       actions would otherwise each check forty results. An action still starts with its guard.
     - **`readId` answers '' for none**, not null: every caller wrote `?? ''`, and '' finds no row.
     - **A name is cleaned of what nobody can see** (`utils/text.ts`): control characters,
       zero-width spaces, marks that turn text round. The zero-width joiner stays between two
       characters, since family emoji are made of it. What the AI's instructions had, for all.
     - **Every name's length is counted like the field's `maxlength`**, in UTF-16 units. Guest
       names counted whole characters in the action, so 20 emoji fitted a guest and not a member.
     - **A recipe's rows are still cut to fit**, not refused: a form has dozens, and no place to
       say which one. The editor's own fields stop at the same lengths.
     - Not merged: Members' own words for the household's refusals, since they say more there.
387. **A task's date is within a year back and ten years ahead** (2026-12-30). Any year up to 9999
     was taken, and the schedule then ran off the calendar: "due 10000-01-05", and nearly three
     seconds of looking for the next date. Snooze keeps the same range; a holiday ends within a
     year, a meal is a year away at most. The date a task already has always stays, or a chore
     that is years overdue couldn't be renamed. `nextOnSchedule` stops at 9999-12-31 by itself,
     for rows from before.

388. **The focus is kept in one place** (2026-12-30; `lib/focus-keeper.ts`, in the root layout).
     Around twenty actions take away or switch off what was just pressed: ticking an item, deleting
     a row, Next turning into Finish, a switch that saves. The browser then drops the focus to the
     top of the page. A keeper watches the page and hands it on: to the same control once it is
     back, else the same control in the row that took its place, else the nearest one.
     - **Only after a key.** After a finger or a mouse it does nothing, so no ring appears and no
       phone keyboard opens.
     - The alternative, a line in every screen, is what the code had in four places and forgot in
       the others. Where the next step is known better than by nearness (the code field after the
       address), the screen says so itself.
389. **The focus ring shows whole, and under no bar** (2026-12-30). A block that cuts its corners off
     (`overflow: hidden`) cut the ring too, on nearly every card: it wears `.clips`, which draws the
     rings 2px inside, and `tests/conventions/focus-ring.test.ts` asks for it. The tab bar, the
     timer dock and a screen's button are `scroll-padding` of the page, so what is tabbed to stops
     above them. `tests/e2e/keyboard.spec.ts` tabs through the screens and looks.
390. **Low and narrow windows** (2026-12-30). 400% zoom on a laptop is a window of 320 × 256, where the
     bars left nothing to read.
     - **Up to 320px high** the tab bar and a screen's button aren't fixed: they stand at the end of
       the page. No phone is that low, lying down included.
     - **Cook mode up to 450px high** scrolls as one page; that does include a phone on its side.
     - **The manifest no longer asks for portrait.** It was there from the first plan with no reason
       given, and it kept a phone fixed to a wheelchair or a stand from turning the installed app.
391. **Plain buttons where a widget was promised** (2026-12-30). `tab`, `radio` and `menuitem` tell a
     screen reader that the arrow keys work, and none did. The switches and the pickers are groups
     of buttons with `aria-pressed`, the ••• menus a button with `aria-expanded` and what it opens
     (`lib/pop-menu.ts`). Building the arrow keys instead would have been more code for a list of
     two to eight. The expense description is the exception: it truly is a field with suggestions,
     so it got the arrows Lists already had (`lib/item-suggest.svelte.ts`).
392. **Sorting without dragging, in the row's sheet** (2026-12-30; adds to #370). Manage lists and the
     tab order have arrows in the row. A list's items and a recipe's ingredients don't: two 44px
     arrows would take a quarter of a phone's width from the names, on the screens used most. Their
     sheet has a row "Place in the list" with the arrows, two taps away for whoever needs them.
     - Moving is saved at once, as a drag is; the sheet's Save is for its fields.
     - Dragging with the keyboard on the grip stays. What `svelte-dnd-action` says about it was
       English only and is replaced by our own words (`lib/drag-list.svelte.ts`).

393. **One place says what happened** (accessibility audit 2026-12-30; `lib/announce.svelte.ts`,
     DESIGN-SYSTEM "Said aloud"). Fifteen components had a `role="status"` of their own and most
     saves had nothing.
     - **A region has to be there before its words.** One that arrives together with them is often
       read by nobody, and nearly all of ours did. So there is one, and it is filled.
     - **Every open sheet has its own**, and the innermost speaks: a modal dialog makes the page
       behind it inert, its live region included. The words wait 150 ms, so what a closing sheet
       has to say comes from the page.
     - **`sheetSubmit` asks for the sentence** (`said`), so a new form can't forget it. `null` is
       an answer, for a form whose result is heard some other way.
     - **Rows lose their `aria-label`.** "Edit Milk" hid the amount and the note from a reader, and
       from voice control what is on the screen. The content speaks, "Edit" follows it.
394. **Error pages of our own, and none of them says why** (2026-12-30; `shell/ErrorPage`). An
     unknown address was SvelteKit's bare "404 Not Found": no title, no way back, in English.
     There are two texts, gone and broken, since that is all a reader can act on; the error's own
     message is for the log. One `+error.svelte` in `(app)` keeps the tab bar, one at the root
     serves the rest, and `src/error.html` has both languages because it can't know which.
395. **axe-core on every screen, with the known contrast listed** (2026-12-30; a development
     dependency, nothing of it ships). It runs in the visual project because that has the table of
     screens. The design's greys, sage and terracotta miss AA in many places, and changing them is
     Lukas's decision; until then each failing pair of colours is written down in
     `tests/visual/known-contrast.ts`, by colour and not by screen, so that a new bad pair fails
     and an old one on a new screen doesn't hold up work.
396. **A body is measured and read before anything parses it** (second security review,
     2026-12-30; `server/request-body.ts`, `hooks.server.ts`). Better Auth parses the whole body
     before its own limits and ours look at the request: enough 19 MB sign-in
     requests, from nobody with an account, ran the process out of memory.
     - **16 KB for signing in, 1 MB for a form, 20 MB only under `/cooking/recipes/`**, where the
       photos go, and 200 MB for everybody together. Past that it is a 413 or a 503.
     - **The membership is looked up once the body is there.** The guard used to run on what was
       true when the request began, so somebody removed while their form was still arriving could
       act in the household for minutes, a new guest link included.
     - **Better Auth's other endpoints answer 404.** Nobody chose them: `update-user` stored a name
       of 15 MB, `delete-user` knows nothing of our rules for owners. A new sign-in method needs its
       path in `AUTH_ENDPOINTS`.
     - **The three tries at a code are counted before it is compared** (`send-limit.ts`). The plugin
       counts after, so sixty wrong ones that came together all passed as the first.
397. **A picture is pixels, in one of five formats, two at a time** (2026-12-30; `uploads.ts`,
     tightens #72). sharp opens anything libvips can, SVG among it, and 4 KB of SVG filters stopped
     every request for 49 seconds.
     - **JPEG, PNG, WebP, GIF and HEIF/AVIF**, the rest blocked in sharp itself. Up to 70 megapixels
       (a phone's own photo has 50 at most) and ten seconds.
     - **A household fetches 60 links an hour** (`import-limit.ts`): each leaves a photo on the disk
       until the nightly sweep.
     - **The importer opens public addresses only** (`public-address.ts`): for IPv6 that is
       `2000::/3` without the tunnels, not everything but a list of private ranges.
398. **The palette is dark enough to read** (2026-12-30, decided by Lukas from before/after
     pictures; supersedes the waiting list of #395 and the member hexes of #30 and #296). Most
     small text in the light theme was between 2:1 and 3.8:1, where WCAG AA asks for 4.5:1. The
     same hues, only darker: the greys, sage, terracotta and a touch of the reds, so
     `design/*.dc.html` is no longer the truth for these values, `app.css` is.
     - **The three light greys nearly meet.** Nothing paler passes on the paper, so a label and a
       detail differ by size and weight. Icons need only 3:1 and keep a paler `--icon-soft`.
     - **Member colours moved too**, for the white initial: amber from mustard to ochre, terracotta
       to rust, indigo not at all. The hex is stored, so migration 0037 moves every member, guest
       and departed housemate. Words in a member's colour are mixed towards the ink, as `Chip` does.
     - **`--control-border`** is the edge of what is there and off: an open tick, a switch, a radio.
       Text fields keep theirs invisible: a label names them, and an outline round every one is a
       look Lukas hasn't been shown.
     - **`--focus-ring`** is sage, and light where the surface is dark in both themes.
     - axe has no exceptions any more, and `colour-copies.test.ts` holds the hexes that live
       outside `app.css` to their tokens.
399. **The test environment has a list of who may sign in** (2027-01-02, asked for by Lukas;
     `ALLOWED_EMAILS`, `allowed-emails.ts`). Sign-up is open, and the address of a test server is
     easy to find.
     - **In the app, not a password in front of it.** Basic Auth at the proxy would answer the
       smoke test with 401, and get between the installed app, its manifest and its push.
     - **Checked under every way in**, before Better Auth stores a user or a session, so a new
       method can't forget it. Before a code is mailed as well, so a stranger costs no mail, and on
       every request and every push, so taking an address off ends its session and its
       notifications.
     - **Verified addresses only**, as for `ADMIN_EMAILS`: Google can hand over an address nobody
       has proved is theirs.
     - **It says why.** That tells a stranger whether an address is on the list. For a test server
       that is worth less than a friend who knows what went wrong.
     - **Unset is everybody, a list without an address in it is nobody.** The household's deploy
       doesn't set it.
