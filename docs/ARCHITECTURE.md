# Architecture

Single SvelteKit app, single process, single deploy. No separate backend, no separate DB
server. Everything a feature needs — UI, server logic, DB, cron, push — lives in this repo.

## Stack (installed & pinned in package.json)

| Concern   | Choice                                    | Notes                                                 |
| --------- | ----------------------------------------- | ----------------------------------------------------- |
| Framework | SvelteKit 2 + Svelte 5 (**runes**)        | Runes mode is forced in `vite.config.ts`              |
| Adapter   | `@sveltejs/adapter-node`                  | Long-running Node server (cron, push)                 |
| DB        | SQLite via `better-sqlite3`               | WAL, `busy_timeout`, FKs on — see `db/index.ts`       |
| ORM       | Drizzle (`drizzle-orm` + `drizzle-kit`)   | Schema-as-code, generated SQL migrations              |
| Auth      | Better Auth (`better-auth`)               | Google OAuth only in v1                               |
| Push      | `web-push` (VAPID)                        | Hand-written service worker handlers                  |
| Scheduler | `node-cron`                               | In-process, 1-min tick, started in server `init`      |
| Dates     | `date-fns` + `Intl`                       | Calendar math; `Intl` for timezone rendering          |
| Images    | `sharp`                                   | Recipe photos → ≤1200px WebP (→ [#62](DECISIONS.md))  |
| AI        | plain `fetch` (no SDK)                    | Gemini · OpenAI · Anthropic · OpenRouter (→ #146)     |
| HTML      | `node-html-parser`                        | Import: Microdata cards, page → readable lines (#148) |
| Fonts     | `@fontsource-variable/{fraunces,figtree}` | Self-hosted (PWA/offline friendly)                    |
| Icons     | `@lucide/svelte`                          | Matches design's stroke style; bespoke logo SVGs      |
| Styling   | Vanilla CSS + custom properties           | **No Tailwind** — tokens in `src/app.css`             |

## Directory layout

```
src/
  app.css                      # design tokens (single source of styling truth)
  app.d.ts                     # App.Locals: { user, member, locale }
  hooks.server.ts              # auth handler + locals + <html lang> + init (migrate, cron) [plan 00]
  service-worker.ts            # push/notificationclick + minimal precache     [plan 05]
  lib/
    assets/                    # logo svgs, placeholder art
    refetch.ts                 # refetchOnFocus(): visibilitychange → invalidateAll [plan 02]
    scroll-lock.ts             # ref-counted body lock shared by the dialogs     [plan 02]
    push-client.ts             # permission/subscribe state for the browser      [plan 05]
    ai.ts                      # AI providers + slots, key/model shape checks     [plan 20]
    i18n/                      # locale.ts (negotiation), context.ts (per-request catalog),
                               # messages/en.ts (the schema) + messages/de.ts       [i18n]
    components/
      EnablePush.svelte        # "notifications on this device" (Settings) [plan 05]
      PushPrompt.svelte        # Home's card that leads to /onboarding/notifications [§1.5b]
      AwayControl.svelte       # the holiday pause (snooze sheet + Settings)      [plan 10]
      HolidayNotice.svelte     # "the shops are shut on Monday" (Home + Shopping)  [SPEC §3.6]
      ui/                      # dumb primitives: Button, Card, BottomSheet, Chip,
                               # Avatar, SegmentedControl, Toggle, EmptyState, FAB…
      shell/                   # Screen (onboarding), TabBar, PageHeader
      icons/                   # the 4 tab icons + crown, drawn in the design file
      shopping/ tasks/ cooking/ home/ …   # feature components (created per plan)
    server/
      db/                      # index.ts (client+migrate), schema.ts, migrations/
      auth.ts                  # Better Auth instance                          [plan 00]
      guards.ts                # requireUser / requireMember helpers           [plan 00]
      push.ts                  # sendToUser/sendAll/sendToMembers, prune, payload types [plan 05]
      github.ts                # the one module that talks to api.github.com     [plan 16]
      version.ts               # appVersion(): package.json's version + the commit [plan 16]
      uploads.ts               # recipe photos: sharp → WebP, store/copy/read  [plan 07]
      recipe-import.ts         # SSRF-guarded fetch of a recipe page + its photo [plan 12]
      limits.ts                # how many rows a household may make, checked beside each insert (#385)
      client-address.ts        # who a request is from, for every limit (#378)
      invite-limit.ts          # lookUpInvite: the only way to an invite code (#378)
      public-address.ts        # which addresses that fetch may open (#109, #377)
      security-headers.ts      # on every answer (#375)
      ai/                      # provider adapters (plain fetch), run.ts (primary → backup),
                               # schema.ts (strict JSON Schema + Gemini dialect)  [plan 20]
      backup.ts                # nightly SQLite online-backup + 14-day rotation [plan 11]
      cron.ts                  # registerCronJobs(): reminders, timers, cleanup, backup,
                               # recurring expenses [plan 05+, 30]
      services/                # domain logic: household.ts, home.ts, shopping.ts, tasks.ts,
                               # away.ts (the holiday pause), history.ts, reminders.ts,
                               # holidays.ts, recipes.ts, meals.ts, cook-timers.ts,
                               # feedback.ts, ai.ts (connections), ai-import.ts,
                               # units.ts (household unit words), expenses.ts,
                               # expense-guests.ts, expense-recurrences.ts,
                               # expense-notify.ts, push-devices.ts
    utils/                     # dates.ts (household-local helpers), holidays.ts (Austrian
                               # shop closures), ingredients.ts, invite-code.ts, timer-parse.ts,
                               # recipe-jsonld.ts + recipe-microdata.ts (the import's page
                               # readers), recipe-plugins.ts (parts from plugin markup),
                               # recipe-draft.ts (the import's gate), rule-draft.ts (the
                               # import without a model), recipe-review.ts (the import's
                               # review: answers to the gate's items, the stored draft)
  routes/                      # see routing map below
static/                        # icons/ (placeholders [05]), manifest.webmanifest [plan 11]
design/Hearth.dc.html          # the design mockups (open in a browser)
docs/                          # this documentation + plans/
```

## Routing map

```
/                               → redirect: no session → /login · no household → /onboarding · else /home
/login                          [5a]  public
/j/[code]                       [5e]  public invite landing (sets cookie, → login → join)
/legal/[page=legal]             —     public Impressum / Datenschutz: imprint · privacy; 404 unless its LEGAL_* is set; ?from= [§13]
/g/[token]                      [G6]  public, read-only page of one guest from their link; no session looked up, noindex/no-referrer/no-store; 404 [G8] [§11.15]
+error (root · (app))           —     an address that leads nowhere, or a failure: `shell/ErrorPage`, without and with the tab bar (#394)
/onboarding                     [5b]  create-or-join chooser        (authed, no household)
/onboarding/create              [5c]  household + profile
/onboarding/tabs                [§1.3a] which tabs the household uses; owner only
/onboarding/join                [5e]  code entry + profile
/onboarding/invite              [5d]  invite screen after create
/onboarding/notifications       [§1.5b] which notifications, and the permission; after create and after join, or from Home's card (?from=home)
/onboarding/install             [§1.5a] install the app; after that
(app)/                          layout: session + membership guard, tab bar shell
  home                          [02/8b]
  shopping                      [L1]   lists overview; sheets: add/edit item [3a], New list [L6]
  shopping/[listId]             [L5]   one list opened (plan 36); a foreign id is a 404
  shopping/stores               [7g]   Manage lists
  cooking                       [04]   sheet: plan meal [3d]
  cooking/recipes               (browse all)
  cooking/recipes/new           [3c]
  cooking/recipes/import        link · photo · text import [plans 12–14]; ?draft=<id> the review [R1–R3], &edit=1 the editor [plan 45]
  cooking/recipes/[id]          [7a]   sheet: ••• [7c]
  cooking/recipes/[id]/edit     [3c]
  cooking/recipes/[id]/cook     [7b/7h] cook mode (hides tab bar)
  tasks                         [05/4a] sheets: new/edit [3b], detail [4b], snooze [4c], done [4d]
  tasks/history                 [8a]
  expenses                      [9a]   sheets: add/edit [9b], split [9c], settle up [9d], settings  [plan 29]
  expenses/[id]                 [9e]   edit opens [9b] / [9d]; delete returns to the tab's undo bar
  expenses/history              [9f]   ?q= ?category= ?person= ?mine=1 ?payments=1 ?from=YYYY-MM-01
  expenses/recurring            [9h]   sheets: one series [9h-stop], edit series (the [9b] sheet)  [plan 30]
  settings                      [6a]
  settings/members              [6b]   sheet: manage member [6c]
  admin                         —      stats + households; 404 unless admin mode (`requireAdmin`) [plan 34]
dev/kit                         component gallery — 404 unless `dev` or E2E_MODE [plan 02, 17]
api/
  auth/[...all]                 Better Auth handler (GET/POST)
  health                        GET { ok, version, commit } — public, for the smoke test [plan 17]
  push/subscribe                POST/DELETE subscription            [plan 05]
  timers                        POST create · DELETE cancel         [plan 08]
  live                          GET SSE stream, ?topics=shopping     [plan 15]
  uploads/[...path]             authed recipe images                [plan 07]
  e2e/recurring-expenses        POST run the 06:00 expense sweep now — 404 unless E2E_MODE [plan 30]
```

`[5a]`-style anchors reference `design/Hearth.dc.html`; `[9a]`–`[9h]` reference
`design/Expenses.dc.html`. The expense form actions live once in
`lib/server/expense-actions.ts` and are mounted by the tab, the detail and Settings, so the
same form means the same thing wherever it is posted from. The recipe form's Save is the
same story in `lib/server/recipe-actions.ts` (new, import, edit, a tidy's review).

## Server patterns

- **Load + form actions, progressively enhanced.** Data via `+page.server.ts` `load`;
  mutations via named form actions + `use:enhance`. No client-side fetch layer, no remote
  functions (experimental). JSON `+server.ts` endpoints only where forms don't fit (push
  subscribe, timers, uploads).
- **Guards** (`lib/server/guards.ts`):
  `requireUser(event)` → session user or redirect `/login`;
  `requireMember(event)` → `{ user, member, householdId }` or redirect `/onboarding`; for a route
  under a tab the household turned off it redirects to `/home` (→ SPEC §14), so no route checks
  that itself. `requireTab` is the same question for an action that writes into another tab.
  Every `(app)` load/action starts with `requireMember`; **every service function takes
  `householdId` as its first argument**. That convention is the multi-tenancy boundary.
- **Services own logic, actions stay thin.** Form actions parse/validate input, call one
  service function, return. Anything touching more than one table (complete task, join
  household, plan meal + shopping add) is a service function using a transaction.
- **An action reads its form through `lib/server/form.ts`** (→ [DECISIONS #386](DECISIONS.md)):
  `readText`, `readId`, `readIds`, `readRows`, `readNumber`, `readDate`, `readOneOf`, `readJson`.
  Each looks at the size first. A field that isn't there is `null` and gets the action's default;
  one that is there and can't be read throws `BadField`, which `formAction(run, key)` around the
  action answers with a 400 and a sentence under `key` (a row past `limits.ts` with a 409). A switch is `form.has(name)`. The guard
  comes before the form is read. A JSON body goes through `readJsonBody` (`json-body.ts`).
- **An action that several screens post exists once**, in `lib/server/*-actions.ts`: tasks and the
  holiday pause, the shop-closure banner, lists, meals, recipes, expenses. A route mounts them by
  name. Settings' subjects live there too (`ai-actions.ts`, `test-tools-actions.ts`).
- **hooks.server.ts** wires: Better Auth handler (`svelteKitHandler`), locals population
  (session → user → member, one query; then `locale`, → "Language"), the `<html lang>`
  substitution, and the `init` hook: `runMigrations()` + `registerCronJobs()` (guarded against
  dev-HMR double registration via a `globalThis` flag).
- **Security headers** (→ [DECISIONS #375](DECISIONS.md)). `withSecurityHeaders`
  (`lib/server/security-headers.ts`) wraps everything `handle` answers: no sniffing, no framing,
  no referrer to other sites, the browser features the app doesn't use switched off, HSTS on
  HTTPS, and `no-store` for every page. A page's **content security policy** is Kit's (`csp` in
  `vite.config.ts`), because it names a nonce per answer. A new inline script in `app.html` needs
  `nonce="%sveltekit.nonce%"`; anything loaded from another host needs a directive there. A
  refusal is silent in the app, so `tests/e2e/test.ts` fails any browser test that sees one.
  Files in `static/` and the build's assets come from adapter-node and carry none of this.
- **Tests are part of the change** (→ [TESTING.md](TESTING.md)). Pure functions get a
  `*.test.ts` beside them; a service gets an integration test against a migrated in-memory
  SQLite (`tests/helpers/db.ts`); a house rule gets a convention test; a screen gets a Playwright
  journey and a visual baseline. `E2E_MODE=true` (`lib/server/e2e-mode.ts`) is the production
  build's one test door: password sign-in and `/dev/kit`. Never on a deployed instance — the
  smoke test asserts it is off.
- **Freshness:** actions naturally invalidate; plus a small shared `refetchOnFocus` helper
  (visibilitychange → `connection.refresh`, which is `invalidateAll` once the server has
  answered) in the app layout. That is the whole story for every
  screen but one.
- **The live channel (SSE)** is the upgrade this always pointed at, and it landed where it said
  it would — in one place (→ [DECISIONS #135](DECISIONS.md)). `lib/server/live.ts` is a hub of
  `Map<householdId, Set<listener>>` behind a `Symbol.for` (the cron trick, for the same HMR
  reason); services `publish` after the transaction, fire-and-forget, beside their
  `notifyShoppingAdd`. `routes/api/live/+server.ts` streams one household's events to a
  `requireMemberApi` caller, filtered by `?topics=`, with a 25 s heartbeat and a 30 min cap
  (the reconnect is the re-auth). Before every write it also asks the database whether the
  session and the membership it was opened with are still there, and closes if not
  (→ [DECISIONS #381](DECISIONS.md)). A member holds ten streams at most; one more closes the
  oldest (→ [DECISIONS #385](DECISIONS.md)). In the browser
  `lib/live.ts` owns the `EventSource` — open only while the screen is mounted _and_ the tab
  visible — and `lib/live-shopping.svelte.ts` turns an event into a debounced
  `invalidate('app:shopping')` plus the animation.
  **An event is a hint, never the data**: it says what changed and who did it, and the page
  re-runs its own load for the list. So there is no history to replay, no `Last-Event-ID`, and
  a client that misses one catches up by refetching — which every reconnect does anyway. Only
  works because the deploy is one container, one process; more than one node would need a
  broker. Shopping is the only subscriber today.
- **The one piece of live client state between loads** is `lib/cook-timer.svelte.ts`, which
  exports the `cookTimers` singleton (→ [DECISIONS #103](DECISIONS.md)). Cook timers outlive the
  screen that started them, and the `(app)` layout load reads no `event.url` and so does not
  re-run on a client-side navigation — so the dock is driven by the store rather than by load
  data. The server list is a **seed and a merge**, not a replacement: `sync()` adopts rows it
  doesn't know, and only drops one that is confirmed, running, unlisted and more than the claim
  lead from zero. `refetchOnFocus`'s `invalidateAll` re-seeds it. Being a module singleton it is
  shared between requests on a server, so every write refuses outside the browser and `sync` is
  only ever called from an `$effect` — inside `untrack`, because it reads the state its own
  200ms ticker writes. Still no polling; the SSE channel above is a separate thing and the
  timers do not ride on it.

## Language

English and German, from typed catalogs — no i18n library (→ [DECISIONS #93](DECISIONS.md),
[SPEC §9](SPEC.md)). Three rules hold it together:

1. **Resolved once per request, in `hooks.server.ts`**: `members.locale` → the `locale` cookie
   → `Accept-Language` → English, into `event.locals.locale`. A NULL column is the "System"
   option, not an absence, which is what makes the fall-through happen. The root
   `+layout.server.ts` passes it to the browser and the root layout puts the matching catalog
   into Svelte context.
2. **In a component**, `const m = messages()` at init, then `m.tasks.title` — context, not a
   module global, because the server renders many households at once. The catalog is a snapshot;
   changing language is a _document_ reload, never a data update (→ #95).
3. **On the server**, where there is no component, `catalog(event.locals.locale)`. Anything that
   returns copy as data takes the language with it: `TaskContext` has a `locale` beside
   `today`/`timezone`, `getPlan` takes one, and the form readers in `utils/` take the catalog so
   a refusal comes back in the language the form was filled in.

`utils/dates.ts` stays pure calendar + `Intl` and takes a `Locale`; the formats that mix a date
with words of our own ("due today", "Today · 17 Jul") live in the catalogs, one per language.

## Notifications

Two delivery paths, one send module (`lib/server/push.ts`):

1. **Event-driven** (someone did something): called fire-and-forget from the action/service —
   `void sendToMembers(...)` — never awaited in the request path, errors logged, 404/410 prunes
   the subscription row.
2. **Time-driven** (reminders, shop closures, birthdays, recurring expenses, timers, cleanup): `node-cron`
   minute tick scanning
   the DB with idempotency flags and an effective lookback (see DATA-MODEL.md → "Reminder
   time-sweep"). Cook timers additionally get a precise in-process `setTimeout` at creation; the
   cron sweep is the restart-safe fallback. The shop-closure notice (→ SPEC §3.6) and the
   birthday reminder (→ SPEC §15) are the time-driven sends whose _occurrence_ has no row at all:
   it is computed from the calendar, and only the flag lives in `holiday_notices` and
   `birthday_notices`.

Payload contract (`PushPayload` in `push.ts` ⟷ the SW `push` handler):
`{ title, body?, tag, url, renotify?, vibrate? }`. **`title` carries the message** — the
platform prints the app name itself (→ [DECISIONS #55](DECISIONS.md)). `url` is the deep link
`notificationclick` focuses/opens, `tag` dedupes (e.g. `task-due-{taskId}`, `timer-{timerId}`),
and the SW supplies a default vibration pattern and our icon/badge.

The API 06 and 08 build on (all of it never throws, all of it returns a delivered count):

```ts
sendToUser(userId, payloadFor, { ttlSeconds? })                       // one person, every device
sendToMembers(householdId, payloadFor, { except?, pref?, ttlSeconds? })  // the household
sendAll([{ userId, payload }, …], { ttlSeconds? })                    // what a sweep collected
```

`payloadFor` is `(m) => PushPayload`, not a finished payload: this is the one place the app
addresses somebody who isn't making the request, so each device gets its recipient's language
(→ "Language", [DECISIONS #98](DECISIONS.md)).

`pref` is a `members.notify*` column and `except` a member id (the actor). TTL defaults to 12 h
— a nudge that arrives two days late is worse than one that never arrives
(→ [#58](DECISIONS.md)). A 404/410 from the push service deletes the subscription row.

Service worker: hand-written `src/service-worker.ts` (SvelteKit builds/registers it):
`push` → `showNotification`; `notificationclick` → focus existing client & navigate, else
`openWindow(url)`; precache of build assets + `static/`; navigations go to the network first.

**Offline copies** (→ [#368](DECISIONS.md), SPEC §8). What is kept is the whole HTML document of
a screen, data and all, so a copy is opened like any page and needs no second way to render.

- `lib/utils/offline.ts` — which screens (an allow-list) and the key each is kept under, shared
  by both sides. A new `(app)` screen that is worth reading offline is added there.
- `lib/offline-copies.ts` — the page asks for copies whenever `page.data` changes.
- `service-worker.ts` — fetches them with `x-offline-copy`, and keeps one cache per build
  (`haushaltsheld-pages-<version>`, the build from the `x-app-build` header), because a copy only
  opens with its own build's scripts. After a deploy the old ones are fetched again one by one
  before they and their assets go. Serving one, it stamps `data-saved-at` on `<html>`.
- `lib/connection.svelte.ts` — the `connection` singleton: offline or not (`/api/health` decides,
  `navigator.onLine` only when it says no), refusing changes in one capture listener, and opening
  links. A change that isn't a POST form's button calls `connection.refuses()` first or carries
  `data-online-only`.
- **A load that writes** must not do so for a copy: check `COPY_HEADER`, as Home does for the
  raccoon it records.

Browser side: `lib/push-client.ts` (permission → subscribe → POST `/api/push/subscribe`) and
`components/EnablePush.svelte` (the state machine: unsupported / unconfigured / denied /
prompt / subscribed). `/onboarding/notifications` asks for both at once, which notifications and the
permission, and `components/PushPrompt.svelte` on Home leads there; `lib/push-prompt.svelte.ts`
remembers a "no" on this device. **The notifications there are** stand in one list,
`lib/utils/notifications.ts` (column, catalog key, tab): Settings and the step both draw it.

## PWA

- `static/manifest.webmanifest` (linked from `app.html`): name/short_name Haushaltsheld,
  `display standalone`, no orientation lock, `theme/background_color #F5F3EE`, start_url `/home`, 192/512
  `any` + maskable icons.
- **Icons and mascots are scripted from one source.** `npm run icons` (`scripts/icons.ts`)
  renders every launcher / tab / lock-screen asset and every raccoon a screen shows from the PNG
  masters in `artwork/raccoon/` (→ DECISIONS #211, #215), which are never shipped (`.dockerignore`):
  `any` + apple-touch from the opaque store icon on #74A585, maskable from the transparent bust
  pulled inside the 80% safe circle, 32/96px favicons and the notification badge (the bust's head
  only, and its silhouette); every icon is laid out from the trimmed art so the bust stands on the
  bottom edge (→ DECISIONS #235, `tests/conventions/app-icons.test.ts`), plus the test deploy's
  copy of each but the badge with a TEST label in `static/icons/test/` (→ DECISIONS #236) — all 256-colour palette PNGs — and the mascots as AVIF at 3× their display height
  in `src/lib/assets/mascot/`, with a generated `index.ts` of their pixel sizes that
  `ui/Mascot` reads to reserve each image's box. Re-run after a master changes; outputs are
  committed.
- `app.html` carries the static head (manifest, apple-touch, favicons, apple/mobile web-app
  metas, and `viewport-fit=cover` — which is what makes the app's `env(safe-area-inset-*)`
  padding resolve at all). `theme-color` is the one dynamic head tag and lives in the root layout
  so cook mode swaps it dark (→ DECISIONS #92).
- Installing: Chromium fires `beforeinstallprompt` once per document, on whatever page that is.
  An inline script in `app.html` catches it before the app's code has loaded, and
  `$lib/install.svelte.ts` (listening from the root layout) keeps it for the whole visit.
  `install.way` says what this browser can do (`offer` · `ios` · `menu` · `installed`, the rules in
  `utils/install.ts`), `install.ask()` opens the dialog. Read by Home's card
  (`InstallPrompt`, offer only, remembers "Not now"), `/onboarding/install` and Settings → This
  device; `InstallSteps` is the way by hand (→ DECISIONS #366).
- Wake lock in cook mode; `navigator.vibrate` on timer completion in-page.

## Deployment (Coolify)

- **Two instances, one image.** Coolify deploys `dev` to the **test environment** and `main` to
  the household's instance, each on push. CI (`.github/workflows/ci.yml`) is the gate in front of
  both branches and the smoke workflow checks what came up afterwards (→ [TESTING.md](TESTING.md)
  "The flow", [DECISIONS #141](DECISIONS.md)). `dev` is therefore always deployable-in-principle:
  a change that is not ready stays on its branch. Branch protection requires the three checks on
  both branches; agent-built PRs (`.github/workflows/build.yml`) merge themselves into `dev` on
  green, and `main` is always a human PR (→ [plan 18](plans/18-agent-build.md),
  [DECISIONS #143](DECISIONS.md)).
- **The test instance looks like one.** `APP_STAGE=test` (set on the test environment only)
  gives it the name "Haushaltsheld Test" ("HH Test" under the icon) and the TEST-labelled icon set
  in `static/icons/test/`, so the two installed apps can't be mixed up on one phone. Anything else,
  unset included, is the household's look. `$lib/server/stage` decides; `hooks.server.ts` fills
  `app.html`'s icon folder and names, the manifest takes the rest, and the service worker doesn't
  precache the test set (→ [DECISIONS #236](DECISIONS.md)). It also unlocks the test tools in
  Settings, which overwrite or delete a household (`requireTestTools`, → SPEC §12,
  [DECISIONS #365](DECISIONS.md)): **never set it on the household's deploy.**
- **One Dockerfile, one container** (see `Dockerfile`) — SQLite is embedded, so a separate DB
  image would only add failure modes. Answering the open question in the brief: no separate DB
  container.
- Persistent volume mounted at `/data` (DB + WAL files + uploads + `backups/`). Nightly backup
  is an **in-process** `better-sqlite3.backup()` to `/data/backups/YYYY-MM-DD.db`, 14-day
  rotation (`lib/server/backup.ts`, registered in `cron.ts`; restore procedure in
  [plan 11](plans/11-pwa-deploy.md)). No `sqlite3` CLI dependency.
- **Off-site: Litestream to Backblaze B2.** The image starts through
  `scripts/docker-entrypoint.sh`. With the six `LITESTREAM_*` variables set, it restores an
  empty volume from the replica, then runs `litestream replicate -exec "node build/index.js"`.
  With none set, the app starts alone, as in dev and the tests. Config in `litestream.yml`,
  runbook, Coolify variables and B2 request budget in [BACKUP.md](BACKUP.md)
  (→ [DECISIONS #160](DECISIONS.md)). Recipe photos (`/data/uploads`) are files, not rows,
  and are not replicated.
- **Graceful stop.** On SIGTERM adapter-node closes HTTP (`SHUTDOWN_TIMEOUT=3`), then
  `hooks.server.ts` stops the cron tick, closes the database and exits. Without that, the
  tick keeps Node alive until Docker's SIGKILL.
- Migrations run automatically at boot (`init` hook) — safe with a single instance.
- Required env (see `.env.example`): `ORIGIN`, `DATABASE_PATH`, `UPLOADS_DIR`,
  `BODY_SIZE_LIMIT`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID/SECRET`,
  `PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- **Never set on a deployed instance:** `E2E_MODE` (→ "Server patterns", `.env.example`).
- Optional env: `GITHUB_FEEDBACK_TOKEN` (a fine-grained PAT scoped to this repo, _Issues: read
  and write_) mirrors feedback to GitHub issues — without it reports still save and the cron
  sweep mirrors them once a token appears (→ [DECISIONS #136](DECISIONS.md)).
  `LITESTREAM_ACCESS_KEY_ID`, `LITESTREAM_SECRET_ACCESS_KEY`, `LITESTREAM_S3_ENDPOINT`,
  `LITESTREAM_S3_BUCKET`, `LITESTREAM_S3_REGION`, `LITESTREAM_REPLICA_PATH`: all six or none,
  one prefix per instance (→ [BACKUP.md](BACKUP.md)).
  `GITHUB_FEEDBACK_REPO` only redirects them. AI keys are **not** env: each household brings
  its own in Settings (→ [DECISIONS #146](DECISIONS.md)); `AI_<PROVIDER>_BASE_URL` points a
  provider at `scripts/fake-ai.ts` and is honoured only under `E2E_MODE`. **Build-time**: Coolify's `SOURCE_COMMIT`, baked by the
  Dockerfile into `APP_COMMIT` so a report can name its build; the version is `package.json`'s,
  bundled by the build (→ [DECISIONS #137, #209](DECISIONS.md)). No build variable to set.
- **Who a request is from** (→ `server/client-address.ts`, [DECISIONS #378](DECISIONS.md)): the
  limits on sign-in and invite codes count per address, read from the last entry of
  `X-Forwarded-For`. The image sets `ADDRESS_HEADER=x-forwarded-for` and `XFF_DEPTH=1`, which is
  right behind Coolify's Traefik as it comes. Two setups need a hand: a **second proxy** in front
  (Cloudflare's orange cloud) needs its ranges in Traefik's `forwardedHeaders.trustedIPs` and
  `XFF_DEPTH=2`, or everybody shares its address; a container whose port is **open to the internet
  without a proxy** needs `ADDRESS_HEADER` set to nothing, or a client can write its own address.
- **`BODY_SIZE_LIMIT` is not optional once recipe photos exist.** adapter-node caps a request
  body at **512K** by default and answers 413 before the form action runs; a phone photo is
  several MB. The Vite dev server applies no limit at all, so this is invisible until the
  built server is deployed (→ [DECISIONS #72](DECISIONS.md)).
- HTTPS is mandatory for push + install (Coolify/Traefik handles certs).

### Running the production build (verified 2026-07-22)

```bash
# A) Local prod-mode, no Docker
npm run build
node --env-file=.env build/index.js     # → http://localhost:3000

# B) Docker — mirrors what Coolify does
docker build -t haushaltsheld .
docker run --rm -p 3000:3000 -v haushaltsheld-data:/data \
  -e ORIGIN=http://localhost:3000 -e BETTER_AUTH_URL=http://localhost:3000 \
  -e BETTER_AUTH_SECRET=… -e GOOGLE_CLIENT_ID=… -e GOOGLE_CLIENT_SECRET=… \
  haushaltsheld
```

Two gotchas, both hit in practice:

1. **The built server does not read `.env`.** adapter-node ships no dotenv — only the Vite dev
   server loads it. Use `node --env-file=.env` (Node ≥20), or supply real env vars. In Coolify
   set them in the UI; no `.env` file is deployed (`.dockerignore` excludes it).
2. **Don't pass `--env-file .env` to `docker run` as-is.** `.env` sets `DATABASE_PATH=./data/…`
   and `UPLOADS_DIR=./data/uploads`, which override the image's `/data` defaults — the DB then
   lands _inside the container_ and dies with it. Pass env explicitly, or override both paths
   back to `/data/…`.

`ORIGIN` must equal the URL you actually browse or form actions fail; the built server listens
on `PORT` (default 3000) while dev runs on 5173, so a local prod test with Google sign-in also
needs `http://localhost:3000/api/auth/callback/google` added to the OAuth client.

### Secrets per environment

- `BETTER_AUTH_SECRET`: generate a **separate** one for production, straight into Coolify's env
  UI at deploy time (`openssl rand -base64 32`). Freely rotatable — rotating only signs
  everyone out.
- **VAPID keypair: generate once for production and never change it.** Push subscriptions are
  bound to the public key; replacing it invalidates every stored subscription and each device
  must re-subscribe. Dev may use its own throwaway pair.

- **SMTP** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`): the sign-in code
  mail (→ `lib/server/mail.ts`, DECISIONS #179). Optional. Without it the login page offers
  Google only. Set SPF/DKIM/DMARC for `MAIL_FROM`'s domain at the provider, or the codes land in
  spam. Test and production may share a provider but should send from their own address.

- **Legal pages** (`LEGAL_IMPRINT`, `LEGAL_PRIVACY`): the operator's Impressum and
  Datenschutz text (→ `lib/server/legal.ts`, SPEC §13, DECISIONS #270). Optional, each on its
  own. Unset, its page is a 404 and its links hide. Multi-line values, or `\n` on one line.
  `LEGAL_LANG` (optional, `de` when unset) is the language they are written in, set as `lang`
  on the text (DECISIONS #281).

## Email

One message: the sign-in code (→ `auth.ts`'s `emailOTP` plugin, DECISIONS #178).
`lib/server/mail.ts` picks a route per send: the `MAIL_OUTBOX` file (E2E/dev only), SMTP, the
terminal (dev), or off. `mailEnabled()` is how the login page knows whether to show the email
form. The message is multipart: a plain-text part and an HTML part (`lib/server/sign-in-mail.ts`:
tables, inline styles, colours copied from the tokens, the app icon as an inline `cid:` attachment,
→ DECISIONS #294). Its text is in the catalog (`auth.mail`), in the language of the login page that
asked for it. `lib/server/send-limit.ts` limits how often one address is mailed a code (one a
minute, five an hour, in memory); `auth.ts` checks it in a before-hook (→ DECISIONS #183).

## Conventions that keep the codebase coherent

- **Svelte 5 runes only**: `$props()`, `$state()`, `$derived()`, `$effect()`; snippets over
  slots; no legacy `$:` or stores unless a library demands it.
- **Tokens only**: never hardcode a hex/radius/shadow — use `var(--…)` from `app.css`
  (see DESIGN-SYSTEM.md). Scoped `<style>` in components; no global utility classes.
- **Mobile-first, one column, max-width 480px** centered shell; the app must look right at
  390px (the design's frame width).
- IDs `crypto.randomUUID()` via schema defaults; never client-generated.
- Keep sheets as components on their owning page (state-driven), not routes — except cook mode
  and recipe form which are real routes (deep-linkable).
- New dependency? Note it + why in DECISIONS.md first.
