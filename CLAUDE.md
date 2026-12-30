# Haushaltsheld — Agent Guide

Household PWA for two (shopping list, meal plan + cook mode, recurring chores with points,
shared expenses).
SvelteKit + SQLite, single process, single container. Tagline: _Little helpers for every day._ (de: _Kleine Helfer für deinen Alltag._)

## This is an agent-built repo, and you own the git history

**Every line here was written by an agent session**, working from the plans and specs in
`docs/`. Lukas describes what he wants; the session designs it, builds it, verifies it in the
running app, writes down why, and **ships it**. Nobody comes along behind you to tidy up, so the
docs are the only memory the next session has — a change that isn't in SPEC/DATA-MODEL/DECISIONS
did not happen.

You are also in charge of the repository. A piece of work is not finished when the code compiles:

1. **Build it** on a branch off `dev` — conventions below, docs updated in the same pass, and
   **a test that fails without the change**, in the layer [docs/TESTING.md](docs/TESTING.md)
   prescribes (unit beside the module · integration for a service · convention for a rule ·
   Playwright for a screen).
   **Raise the version** if the app changed: a fix → next patch, a feature → next minor,
   measured against the last `v*` tag, not `dev` (`npm version <x.y.z> --no-git-tag-version`;
   already high enough → leave it). `1.0.0` is Lukas's call → TESTING.md "Versions".
2. **Verify it**: `npm run verify` (lint, types, migration drift, every Vitest suite, the build,
   the Playwright journeys) and `npm run test:visual` when a screen changed — then walk the
   acceptance criteria in the running app (see "Definition of done"). If the environment truly
   can't verify something, say so in the handoff.
3. **Review it** — re-read your own diff as a reviewer would (`/code-review` is there for this),
   and fix what it turns up before shipping, not after.
4. **Ship it**: commit with a message that says what changed and why, push the branch, open a PR
   against `dev`, wait for CI, merge. Coolify deploys `dev` to the **test environment** and the
   smoke workflow checks it. **A finished step ends as working code on `dev`, listed in the
   release PR.** Branch protection requires the three CI checks on both branches, so the PR is
   the only road; a direct push is refused.
   **No agent opens, edits or merges a PR against `main`** — not a session, not the build lane.
   `.github/workflows/release.yml` keeps the one `Release vX.Y.Z: dev → main` PR open and its
   description current on every push to `dev` (every PR since the last release, a `Closes #N`
   per `fixed-on-dev` issue). Lukas tries the test environment and merges it; the household's
   deploy follows `main`, and `tag-release.yml` tags and publishes the version. In the handoff, say "merged into `dev`, in the release PR".
5. **Leave the checkout clean**: GitHub deletes the merged branch, but nothing deletes your local
   copy. After the merge, `git switch dev && git pull`, delete the branch (`git branch -d`), and
   `git worktree remove` the worktree if you worked in one. Anything older:
   `git fetch --prune && git branch -vv | awk '/: gone]/{print $1}' | xargs -r git branch -d`
   (`-d` refuses an unmerged branch). Never delete a branch or worktree with uncommitted work or
   an open PR; it may be another session's.

Don't ship a step that fails its own acceptance criteria; leave it on its branch and say what's
left.

## Start here

1. **[docs/plans/README.md](docs/plans/README.md)** — the work queue. Pick the next `todo`
   plan whose dependencies are `done`, set it `in progress`, build it, set it `done`. Work also
   arrives as **GitHub issues** (the inbox, `/inbox`): triage labels each one, and `agent:build`
   hands a `size:s`/`size:m` issue to the build workflow, which opens a PR that merges itself
   into `dev` (→ TESTING.md "The flow", plan 18). A desk session takes `size:l` — a screen
   with no frame in the design — and the `WIP:` drafts the agent left red.
2. **[docs/SPEC.md](docs/SPEC.md)** — behavior ground truth, screen by screen.
3. **`design/Hearth.dc.html`** (+ `design/Expenses.dc.html` for SPEC §11) — visual ground
   truth. _Open it in a browser_ and build to the pixels. Anchors like [3a] in docs are
   element ids in these files.
4. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DATA-MODEL.md](docs/DATA-MODEL.md) ·
   [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md) · [docs/DECISIONS.md](docs/DECISIONS.md) ·
   [docs/TESTING.md](docs/TESTING.md) — the layers, the fixtures, the flow to `main`.
   [docs/BACKUP.md](docs/BACKUP.md) — Litestream to B2, restoring, the Coolify variables.

The DB schema is `src/lib/server/db/schema.ts`. Read DATA-MODEL.md before touching it; schema
changes require `npm run db:generate`.

## Commands

```bash
npm run dev            # dev server (http://localhost:5173)
npm run verify         # lint · check · check:version · test (incl. migrations) · build · test:e2e — the gate
npm test               # Vitest: unit · integration (in-memory SQLite) · conventions — seconds
npm run test:e2e       # Playwright journeys against the production build (builds first;
                       #   once per machine: npx playwright install chromium)
npm run test:visual    # screenshots vs the Linux baselines, in Docker; -- --update-snapshots
npm run check          # svelte-check — must be clean before finishing
npm run build          # production build — must pass before finishing
npm run check:migrations  # schema.ts edited without a migration? (also run by `npm test`)
npm run check:version  # version raised since the last release tag? (in verify and CI)
npm run check:audit    # known vulnerabilities in what production installs; warns only (in CI)
npm run db:generate    # new migration after editing schema.ts
npm run db:seed -- you@example.com   # demo data for a signed-in user (idempotent)
npm run db:seed -- you@example.com --full-house   # …plus stub members up to the max (8)
npm run db:seed -- you@example.com --cookbook     # …plus 13 tagged + 3 untagged recipes (filters, sorting)
npm run db:seed -- you@example.com --history      # …plus ~14 months of older expenses
npm run db:seed -- you@example.com --guests       # …the week's expenses with a guest, Jonas, instead
npm run db:seed -- you@example.com --long-step    # …plus a risotto with a 400-character step (cook mode)
npm run db:seed -- you@example.com --full-house --birthdays  # …plus two birthdays today, one tomorrow
npm run db:studio      # inspect the DB
npm run import:probe -- <url> [--save <name> [--trim]]  # what the recipe importer reads on a page
npm run import:eval -- [--fake] [--record]  # the import scored on the fixture pages (key in .env)
npm run icons          # app icons + raccoon AVIFs from artwork/raccoon/ (+ mascots.json)
npm run raccoons -- <folder>  # check + cut a batch of new raccoon art (`/raccoons` wraps it)
npm run format         # prettier
```

Env: copy `.env.example` → `.env`. Google OAuth + VAPID keys are required for auth/push work
(generation commands are in `.env.example` comments); DB works with no env at all
(`./data/choreganized.db` auto-created, migrations run on boot via the init hook).

## Hard conventions (deviations = bugs)

- **Svelte 5 runes** — `$props()`, `$state()`, `$derived()`, `$effect()`, snippets. Never
  legacy `$:`, `export let`, or stores (unless a library demands one).
- **Design tokens only** — every color/radius/shadow is a `var(--…)` from `src/app.css`. A
  hardcoded hex outside `app.css` is wrong. Component inventory: DESIGN-SYSTEM.md — extend
  `lib/components/ui`, don't fork one-off variants.
- **Type goes through the scale** — every `font-size` is a step, `var(--fs-<px>)`, never a
  bare px: the steps are `rem`, so they follow the reader's phone text size (Android, iOS Dynamic
  Type), capped at 2× and 48px. A design px × 1.1 → the step at or just above it. Text in a box
  that can't grow stops lower with `min(var(--fs-N), <px>)`; everything else must survive 200%
  (`tests/visual/text-size.spec.ts`) → DESIGN-SYSTEM "Type scale", DECISIONS #201.
- **Both themes, one line** — a colour token that differs by theme is
  `light-dark(<light>, <dark>)`; splitting one across two `:root` blocks is how they drift.
  A bare value is correct **only** when the colour is deliberately theme-independent — the
  member palette, `--on-member`, cook mode's text ramp — and those say so in a
  comment. Don't "fix" them. Dark isn't an inversion: stay warm, depth reads as elevation,
  brand hues lift but member colours never do. → DESIGN-SYSTEM "Light & dark", SPEC §10,
  DECISIONS #119–#121.
- **No user-facing string in a component or a service.** Copy lives in
  `lib/i18n/messages/en.ts` (the schema) and `de.ts` (typed against it, so a missing key is a
  `check` failure). In a component: `const m = messages()` at init, then `m.tasks.title`. On
  the server: `catalog(event.locals.locale)`. Anything with a number, a name or a plural in it
  is a **function**, so each language writes its own agreement. `utils/` keeps values with a
  `key`; the catalog keeps their names. Household content (task names, recipes, stores) is
  never translated. → ARCHITECTURE "Language", SPEC §9, DECISIONS #93–#98.
- **Household scoping** — `(app)` loads/actions start with `requireMember(event)`; every
  service function takes `householdId` first and filters by it. No exceptions, including
  uploads.
- **Load + form actions** with `use:enhance`; services (`lib/server/services/*`) own logic
  and transactions; actions stay thin. JSON endpoints only where a form can't do it (push,
  timers, uploads, the live stream, `/api/health`); every one is guarded unless it is on the
  `PUBLIC_ENDPOINTS` list in `tests/conventions/guards.test.ts`, with a reason.
- **A form is read through `lib/server/form.ts`** — `readText`, `readId`, `readNumber`, … inside
  `formAction`: not posted is the default, posted and unreadable is a 400 with a sentence. Never
  `form.get()` in an action. → ARCHITECTURE "Server patterns", DECISIONS #386.
- **What happened is said through `lib/announce.svelte.ts`** — `announce()`, or `said` on
  `sheetSubmit`. No `role="status"` or `aria-live` of your own. → DESIGN-SYSTEM "Said aloud",
  DECISIONS #393.
- **Dates**: calendar dates are household-local `YYYY-MM-DD` strings (`lib/utils/dates.ts`) —
  never round-trip them through UTC. Timezone and language are separate axes: render them
  through `m.date.*`, never `formatShortDate` directly.
- Mobile-first at 390px, max-width 480px shell, tab bar–aware padding.
- **Tests ship with the change**, and the house rules above are themselves tests
  (`tests/conventions/`): a hardcoded colour, a bare `font-size`, a route without
  `requireMember`, a schema edit without a migration, all fail `npm test` — the first three
  with a `path:line`, the last by running `scripts/check-migrations.ts`. An exception goes on
  the allow-list in that test **with its reason**, never around it.
- **Verifying by hand needs no Google account and no edit to `auth.ts`**: the `verify` entry in
  `.claude/launch.json` runs with `E2E_MODE=true`, which enables password sign-up
  (→ TESTING.md "E2E mode"). Never set that flag on a deployed instance.
- New dependency or judgment call → one line in DECISIONS.md.

## Definition of done (every plan)

`npm run verify` clean · `npm run test:visual` clean, or its baselines refreshed and committed
when a screen changed on purpose · a test that fails without the change · acceptance criteria in
the plan file walked through in the running app (`npm run dev`, seeded data) · status table
updated · deviations logged in DECISIONS.md. If dev-server verification is impossible for the
environment, say so explicitly in the handoff — never claim untested things work.

## Repo map

`src/lib/server/` db + auth + services + push + cron · `src/lib/components/` ui / shell /
feature · `src/routes/` see ARCHITECTURE.md routing map · `tests/` integration · conventions ·
e2e · visual (+ `helpers/`, `fixtures/`) · `scripts/` seed, e2e server, visual runner, smoke, migration check, import probe, icons + raccoon intake, agent run summary, release PR, triage verdict/apply/issue probe, fixed-on-dev, version check, audit check, import eval, fake AI, fixed clock ·
`.github/workflows/` ci · smoke · update-snapshots · triage · build · merged · release · tag-release · `design/` mockups · `artwork/raccoon/` mascot + icon masters (`npm run icons`) · `docs/` specs
& plans · `static/` icons · `Dockerfile` single-container deploy (SQLite volume
at `/data`, started by `scripts/docker-entrypoint.sh`, replicated by `litestream.yml`).
