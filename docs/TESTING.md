# Testing

How a change proves itself before it reaches the test environment (`dev`) or the household
(`main`). This is the reviewer that is always there: agent sessions build most of what ships,
and a test that fails with a `path:line` is a better memory than a paragraph in CLAUDE.md.

**One command runs everything CI runs, except the screenshots:**

```bash
npx playwright install chromium   # once per machine — the browser `verify` drives
npm run verify      # lint · types · unit/integration/conventions (incl. migration drift) · build · e2e
npm run test:visual # the screenshots, in Docker — only when a screen changed (see "Visual")
```

## The layers

| Layer           | Where                         | Runner                       | What it catches                                                                                                | Command                                    |
| --------------- | ----------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Static          | —                             | prettier · svelte-check      | formatting, types, unused names, a `de.ts` key missing against `en.ts`, `$props()` misuse                      | `npm run lint` · `check`                   |
| Migration drift | `scripts/check-migrations.ts` | drizzle-kit, run by Vitest   | `schema.ts` edited without `npm run db:generate` — compiles, passes every test, fails in production            | `npm test` (or `npm run check:migrations`) |
| Unit            | `src/**/*.test.ts`            | Vitest                       | the pure functions beside the module they pin: parsers, calendar maths, amounts, the i18n negotiation          | `npm test`                                 |
| Unit (tooling)  | `scripts/**/*.test.ts`        | Vitest                       | the repo's own scripts: run summary, version check, release PR, import probe …                                 | `npm test`                                 |
| Integration     | `tests/integration/`          | Vitest + in-memory SQLite    | services against a migrated database: the household boundary, points and undo, invite codes, feedback receipts | `npm test`                                 |
| Conventions     | `tests/conventions/`          | Vitest + `fs`                | the house rules from CLAUDE.md as tests: tokens only, type scale, runes, guards, form readers, workflow drift  | `npm test`                                 |
| End-to-end      | `tests/e2e/`                  | Playwright, production build | user journeys on a 390px phone: sign-in doors, onboarding, shopping, chores, cook mode, language, feedback     | `npm run test:e2e`                         |
| Visual          | `tests/visual/`               | Playwright, Linux container  | a screen that changed when it shouldn't have — light and dark, every tab, the component kit                    | `npm run test:visual`                      |
| Accessibility   | `tests/visual/a11y.spec.ts`   | Playwright, axe-core         | WCAG 2.2 A and AA on every screen: names, roles, labels, target size, contrast in light and dark               | `npm run test:visual`                      |
| Smoke           | `scripts/smoke.ts`            | plain `fetch`                | the deploy that came up: right commit, sign-in page, guards, manifest, `E2E_MODE` off                          | `npm run smoke -- <url>`                   |

The first six are what `npm test` and the `static` / `unit` CI jobs run; they take seconds.
The two Playwright layers run against **the production build** — `node build/index.js`, the
server Coolify runs — on a throwaway database under `data/e2e/`, so adapter-node's body limit,
the baked env and the real migration path are all in the loop.

## The flow

```
branch ──PR──▶ dev ──Coolify──▶ test environment ──PR──▶ main ──Coolify──▶ the household
          │                          │                     │
         CI                        smoke                  CI + smoke

issue ──probe·Triage·apply──▶ dispatch / `agent:build` ──Build──▶ agent/issue-N ──PR + auto-merge──▶ dev ──merged.yml──▶ `fixed-on-dev`
```

1. Work on a branch off `dev`. Tests ship with the change (→ "Writing tests").
2. `npm run verify` locally; `npm run test:visual` if a screen changed.
3. Push, open a PR against `dev`. CI runs the three jobs; the `e2e` job uploads a Playwright
   report (and the visual diffs) as an artifact when something fails.
4. Merge when green — **branch protection requires all three checks** on `dev` and `main`, so a
   merge is a green run and a direct push is refused (admins excepted). Coolify deploys `dev` to
   the test environment; the **Smoke** workflow waits for `/api/health` to report the merged
   commit and checks the doors.
5. **The release PR** (DECISIONS #161). No agent opens a PR against `main`. Every push to `dev`
   runs `.github/workflows/release.yml`, which opens the one `Release vX.Y.Z: dev → main` PR when
   `dev` is ahead, or rewrites the open one's description (`scripts/release-pr.ts`): every PR merged
   since the last release, and one `Closes #N` line per `fixed-on-dev` issue — closing keywords
   only act on the default branch, so that line is what closes them. The code needs no updating:
   the PR's head _is_ `dev`, and its checks are the ones CI ran on the push. Lukas tries the
   test environment and merges it; the household's instance follows, and the issues close with
   it. Actions → Release PR → Run workflow rewrites it by hand. The merge into `main` runs
   `.github/workflows/tag-release.yml`, which tags the version and publishes its GitHub Release
   (→ "Versions" below).

**Versions** (DECISIONS #209). [SemVer](https://semver.org), kept in **`package.json`** alone:
the app reads it there (`server/version.ts`), and Settings, feedback reports and `/api/health`
show it. While the app is in pre-production it stays `0.MINOR.PATCH`; **`1.0.0` is Lukas's call**,
made by hand when the MVP is done.

| The change                                                                    | Bump      | Example         |
| ----------------------------------------------------------------------------- | --------- | --------------- |
| A new feature, a visible change in behaviour, a schema migration              | **minor** | `0.3.0 → 0.4.0` |
| A bug fix, polish, a copy change                                              | **patch** | `0.3.0 → 0.3.1` |
| Docs, tests, CI, tooling, a refactor nobody can see                           | none      | —               |
| After 1.0: something the household relied on breaks (data, a removed feature) | **major** | `1.4.2 → 2.0.0` |

`dev` always carries the version of the **next** release, so a PR measures against the newest
`v*` tag (the last release), not against `dev`: the first feature after `v0.3.0` sets `0.4.0`; a
fix after it sees `0.4.0` already covers it and changes nothing; a feature after a fix raises
`0.3.1` to `0.4.0`. Two PRs making the same bump make the same edit and merge cleanly. To bump:
`npm version <x.y.z> --no-git-tag-version` (edits `package.json` and `package-lock.json`
together), and `git fetch --tags` first so the check below can see the last release.

`npm run check:version` (in `verify`, and CI's static job) holds the floor: plain `X.Y.Z`, the
lockfile agreeing, and — when `src/` (not its tests) or `static/` changed since the tag — a
version exactly one step above it. Patch or minor is the author's judgement; the release PR's
title shows the result before Lukas merges. A merge to `main` whose version already has a tag
(docs only) tags nothing. The test environment shows the upcoming number (`0.4.0+abc1234`)
before it is released; the dev server says `0.4.0-dev`.

**The audit** (DECISIONS #374). `npm run check:audit`, in CI's static job, prints a warning for
every high or critical advisory in what production installs. It never fails the job. To clear one:
`npm audit fix` (never `--force`), then the whole gate. If it can't reach the app, add it to
`ACCEPTED` in `scripts/check-audit.ts` with the reason.

**The workflows' actions** (DECISIONS #380) are pinned to a commit with the version as a comment.
To raise one: `gh api repos/<owner>/<action>/commits/<tag> --jq .sha`, then the same commit in every
workflow that uses it.

**The agent lane** (→ [plan 18](plans/18-agent-build.md), DECISIONS #143,
[plan 26](plans/26-agent-reproduce-review.md), DECISIONS #164). Triage runs as three jobs, and
the agent decides while the workflow acts:

- **`probe`** has no Claude and no secrets. It runs `npm run import:probe` on every page the issue
  links to, and hands the report to triage as a file.
- **`triage`** reads the issue, the code and that report, posts its one comment, and returns a
  verdict through `--json-schema` (`scripts/triage-verdict.schema.json`). It has no
  `gh issue edit`.
- **`apply`** has no Claude. It sets the labels and the title from the verdict
  (`scripts/triage-apply.ts`). It dispatches `build.yml` itself only for a `bug` of `size:s`
  whose cause triage **found**, with no open questions and nothing on `dev` that fixes it
  already. That condition is the step's `if:`. Triage reports whether the probe
  **reproduced** it, but doesn't require it (DECISIONS #165): the build's first step is the
  reproduction. A `plausible` cause, an open question or `size:m` waits for a person.

A person adds `agent:build` to anything `size:s` / `size:m`; a label a bot adds starts nothing.
Build branches `agent/issue-N` off `dev` and commits a **`Reproduce #N`** test that fails on
`dev` for the reported reason ("Writing tests" below). It answers triage's open questions with
evidence, fixes the bug, and has the read-only `reviewer` subagent (`.claude/agents/reviewer.md`)
read the diff. It decides each finding itself, runs `npm run verify`, opens the PR (red output,
green output, a Review section) and enables auto-merge. With no reproduction it leaves a
`needs-info` question or a `WIP:` draft, never a fix on a guess. Green CI merges the PR. Then
**`.github/workflows/merged.yml`** labels each `Closes #N` issue `fixed-on-dev`, for agent and
desk PRs alike, and only when the PR has merged. The label stays until the release PR closes
the issue, and merging that PR is always a person. A PR that fell behind `dev` shows `BEHIND`
and needs `gh pr update-branch`; a `WIP:` draft is a build that stayed red and waits for a desk
session. `/inbox` lists both.

**Every agent run leaves a receipt** (→ [plan 25](plans/25-agent-evidence.md), DECISIONS #157).
Build runs in `--permission-mode auto` with a deny list for the hard nos, triage on an allow-list
with no web access at all (DECISIONS #163); both pin their model. After each action, `scripts/agent-run-summary.ts`
writes the run's summary page: model, turns, duration, cost, **every denied tool call**, every
Bash command, and every `npm run verify` with its exit code — no message text. So a PR's ticked
"verify clean" can be checked against the run that opened it (Actions → the run → Summary), and
a refusal is a line on that page, not a silent guess. For a report that links a recipe page,
`npm run import:probe -- <url>` is the app's own importer on the real page. It prints the reader
that matched, the steps and the ingredients, and `--save <name>` keeps the page as a fixture in
`src/lib/utils/fixtures/` for the test (`--trim` drops what no reader reads, and refuses a trim
that reads differently). Triage's `probe` job runs it for triage, since the agent has no web;
the build agent runs it itself.

**How good the import is** (→ plan 44, DECISIONS #318): `npm run import:eval` runs every fixture
page through the real pipeline with `EVAL_AI_PROVIDER`, `EVAL_AI_MODEL` and `EVAL_AI_KEY` from
`.env` (never committed, never in CI, never on a deploy) and prints one row per page: lines
covered, rows invented, amounts agreeing, names clean, parts found, steps word for word,
ingredients linked, check items. `--fake` runs it against the fake provider's answers instead
(only the plumbing is measured then), `--record` keeps each answer in `tests/fixtures/ai-answers/`
for the gate tests. `tests/fixtures/import-expected.json` holds what a person expects per page.

**Branch protection makes the gate real.** It was applied on 2026-09-14 with the command below
(once, as the repository owner — re-run it to change the required checks). Both branches are
strict: a PR must be up to date with its base before it merges. `main`'s history is merge
commits of `dev`, so a `dev → main` promotion often opens as `BEHIND` — `gh pr update-branch <n>`
merges `main` back into `dev`, CI runs once more, and the PR merges.

```bash
for branch in dev main; do
  gh api -X PUT "repos/lukas-jungwirth/choreganized/branches/$branch/protection" \
    --input - <<'JSON'
{ "required_status_checks": { "strict": true,
    "contexts": ["Lint · types · migrations", "Unit · integration · conventions", "End-to-end · visual"] },
  "enforce_admins": false, "required_pull_request_reviews": null, "restrictions": null }
JSON
done
gh api -X PATCH repos/lukas-jungwirth/choreganized -F allow_auto_merge=true -F allow_update_branch=true
```

The smoke workflow needs the deploy URLs as repository **variables** (not secrets):
`TEST_ENV_URL` for `dev`, `PROD_URL` for `main`. Without them it says so and passes.

## Writing tests

**Where a test goes** follows what it needs. No database → a `*.test.ts` beside the module.
A service → `tests/integration/`. A rule about the source tree → `tests/conventions/`. Something
only a browser shows (a sheet, a redirect, a screen) → `tests/e2e/`. The look of a screen →
`tests/visual/`. Assertions are `node:assert/strict`, as they always were; `describe`/`it`
come from `vitest`.

**A bug is reproduced before it is fixed** (→ plan 26). The regression test is built from the
reporter's artefact: the page the probe saved, their own input, or seeded data driven by
Playwright for a screen. It asserts what they observed, in their terms ("Schritt 4 contains
'glattrühren'"), not the shape of the code you expect to change. Run it on the untouched branch
and read the failure: it must fail _for the reported reason_. Then commit it alone as
`Reproduce #N: …` before the fix. A test that encodes a guess at the cause also "fails without
the change", and issue #31's wrong fix passed every gate with one.

### Integration

`tests/helpers/db.ts` is the fixture. Every test **file** gets its own in-memory database
(Vitest isolates module graphs, and `vite.config.ts` forces `DATABASE_PATH=:memory:` under
`test` — a shell or `.env` cannot override it, and the fixture refuses anything else, so
`npm test` can never touch a real file or a real GitHub token), migrated from zero on first use. `makeHousehold({ housemates: ['Elisabeth'] })` builds a household through
the real `createHousehold` / `joinHousehold`, never through inserts, and stamps join times a
minute apart so "join order" is deterministic. Create a **fresh household per test**; the
household boundary is then exercised by every test that runs after another.

```ts
const { householdId, owner } = makeHousehold();
const item = addItem(householdId, owner.id, { name: 'Tomatoes' });
assert.equal(setChecked(otherHousehold.householdId, item.id, …), false);
```

**Three files hold the whole app to the household boundary**, and find new code by themselves:

- `signed-out.test.ts` calls every load, action and endpoint signed out and as an account
  without a household. There is nothing to add for a new one; it passes once the guard is there.
- `tenancy-services.test.ts` and `tenancy-routes.test.ts` build two full households and call every
  service function, action, page and endpoint that takes an id as one of them with the other's
  ids. Nothing of the other may change, nothing of it may turn up in the answer or in the
  caller's rows, and the outcome has to be the one there would be if the other household didn't
  exist. Every table is compared, found through the schema. A function or action the files don't
  know fails with the line to add; an exception gets its reason beside it. The machinery is
  `tests/helpers/tenants.ts` (the households) and `tests/helpers/crossing.ts` (the comparison).

**`input-fuzz.test.ts` posts nonsense into every field of every action** (→ DECISIONS #386): some
forty values each, from an invisible name to 40,000 rows of JSON. A refusal is fine; a 500, more
than 200 ms, a changed row next door, or a screen that no longer opens is not. A new action fails
until it has a good form in `GOOD`, or a reason there why it can't be posted. It takes about 12
seconds. To see what each field does with each value:
`FUZZ_REPORT=1 npx vitest run --silent=false --reporter=verbose tests/integration/input-fuzz.test.ts`.

`tests/helpers/request.ts` is how a test calls a load, an action or an endpoint without a server.

Push and the GitHub mirror are off (`TEST_ENV` in `vite.config.ts` blanks the keys and the
token) and the tests for those paths assert exactly that.

### Conventions

`tests/helpers/source.ts` reads the tree the way `grep` does. A rule is a test that lists
offenders as `path:line  <the line>`; an exception is an allow-list entry **with a reason** in
the test file (see `PROPORTIONAL_TYPE` in `design-tokens.test.ts`, `PUBLIC_ENDPOINTS` in
`guards.test.ts`). A new house rule in CLAUDE.md gets a test here in the same commit.
`docs-paths.test.ts` holds the docs to the repo: a path, a `ui/` component or an `npm run` they name
has to exist (not DECISIONS.md and the plans, which are history).

### End-to-end

`playwright.config.ts` runs three projects: `setup` signs up the test accounts through Better
Auth's own `/api/auth/sign-up/email` and seeds each with `scripts/seed.ts` (the same demo
household a developer looks at); `e2e` runs the journeys as the `owner` household and may
mutate it; `visual` screenshots the `visual` household, which nothing mutates. A third
account, `guests`, is seeded with `--guests` (the weekend with Jonas, a guest, → plan 38,
DECISIONS #287) and screenshotted, unmutated, for the screens a `visual/screens.ts` row marks
`account: 'guests'`. A fourth, `fullhouse`, is seeded with `--full-house` (a member per
colour, eight, → DECISIONS #296) for the screens marked `account: 'fullhouse'`; only
`e2e/full-house.spec.ts` touches it, and it undoes what it does. A fifth, `cookbook`, is
seeded with `--cookbook` (the recipe-filters sketch's tagged library and three untagged recipes
for the sorting pass, → plans 40, 41) for the screens
marked `account: 'cookbook'`; `e2e/recipe-filters.spec.ts` only reads it — a filter is a URL —
and does its writing on `owner`. A sixth, `cook`, is seeded with `--long-step` (a risotto
with a 400-character step, → plan 47, DECISIONS #339) for the cook-mode screens marked
`account: 'cook'` (the long step), and read by `e2e/cooking.spec.ts`. A seventh,
`fewtabs`, has Cooking and Tasks turned off by the setup (→ SPEC §14, DECISIONS #361) and is
screenshotted only. An eighth, `birthdays` (`--full-house --birthdays`), has two housemates'
birthday today and a third's tomorrow (→ SPEC §15); `e2e/birthdays.spec.ts`
only reads it. No screenshot has a
running timer: `settle` waits for an idle network and timed out with a ring running. Tests are
serial (`workers: 1`) because they share a server and, within `e2e`, a household.

Specs import `test` and `expect` from `tests/e2e/test.ts`, not from `@playwright/test`: it also
fails a test whose pages were refused something by the content security policy (DECISIONS #375).

Find things the way a user does — `getByRole`, `getByLabel`, `getByPlaceholder` — with the
English copy from `en.ts`. A test that switches language switches it back in a `finally`. The
seeded names live in `tests/e2e/accounts.ts`, the rows in `src/lib/server/demo/`. Anything a test leaves on every screen of the
shared household is undone in an `afterEach`, passed or failed: a cook timer left running puts
its bar over later specs' pages (→ DECISIONS #263).

Debug a failure with the report: `npx playwright show-report`, or the trace CI uploaded
(`npx playwright show-trace test-results/<test>/trace.zip`). Every failure also leaves an
`error-context.md` with the page's accessibility tree — usually enough to fix a selector without
opening a browser.

```bash
npm run test:e2e                              # builds, then runs the e2e project
npx playwright test --project=e2e -g shopping # one file, against the last build
npx playwright test --ui                      # step through with the inspector
```

### Fake AI

AI features (→ plan 20) are tested without a key and without a network: `scripts/fake-ai.ts`
answers all four providers' wire formats on one port, each under its own prefix (`/gemini`,
`/openai`, `/anthropic`, `/openrouter`). `scripts/e2e-server.ts` starts it on `FAKE_AI_PORT`
(4174) before the app and hands the app `AI_<PROVIDER>_BASE_URL` — which the app honours **only
under `E2E_MODE`** (→ `src/lib/server/ai/index.ts`), so no deploy can be redirected by a stray
variable. The behaviour is picked by what a test types, with no setup call:

- a key containing `bad` → that provider's "key refused";
- a model containing `busy` → `429` (a full free tier), `down` → `503`;
- anything else → a recipe named after the provider that answered ("Claude pancakes"), in the
  shape the request's schema asked for.

`GET /__requests` lists what each call asked for, so a test can check what reached the model. By
hand: start the `fake-ai` launch entry (port 5199) next to `verify`, which already points every
provider at it. Below the e2e layer, each adapter is unit-tested against canned answers with an
injected `fetch` (`src/lib/server/ai/providers/providers.test.ts`), and the backup logic against
fake adapters (`run.test.ts`).

**Import review drafts** (→ plan 45, DECISIONS #334). A link import cannot reach a page the
test run serves: the fetch guard refuses local addresses, and is never loosened for tests. So
the review's journeys and screenshots open drafts the real gate made of the Chefkoch fixture
page and a hand-written answer, saved in `tests/fixtures/review-drafts/` and put where the
import page puts a fresh draft (the tab's `sessionStorage`, then `?draft=<id>`).
`tests/integration/review-drafts.test.ts` holds the files to the gate; after a gate change,
write them again with `UPDATE_REVIEW_DRAFTS=1 npx vitest run
tests/integration/review-drafts.test.ts`. The pasted-text journeys go through the fake AI end to
end. `tidy.json` is a saved recipe's tidy (plan 48), made by `savedCard` and `keepSaved`; the
visual shot `recipe-tidy` opens it under the seeded curry, whose id it takes then. The tidy's
own journey (`tests/e2e/tidy.spec.ts`) goes through the fake AI end to end: the fake reads a
saved recipe's card by its lead and moves what follows a comma into the note.

**A live provider is never in the loop**, in CI or in a session's own checks. One live call per
provider needs a real key in the running app, and only Lukas has those. A handoff says plainly
whether that happened.

### Mail outbox

No test sends a real mail. `scripts/e2e-server.ts` gives the server
`MAIL_OUTBOX=data/e2e/outbox.jsonl`. Every mail is appended there as one JSON line
(`to`, `subject`, `text`), and `tests/e2e/email-sign-in.spec.ts` reads the code from it. The
`verify` launch entry writes to `data/verify-outbox.jsonl`. With no outbox, `npm run dev`
prints the mail to the terminal. The outbox works only in E2E mode or dev (→ DECISIONS #179). A
mail to an address at `mail-fails.test` throws instead of landing in the outbox, so a journey
can check what the login page says when the mail server refuses (→ DECISIONS #178). The e2e
server also sets `SIGN_IN_CODE_COOLDOWN_SECONDS=3` (honoured in E2E mode only), so a journey can
watch "Send again" count down and come back without waiting the real minute (→ DECISIONS #183).
The
integration test mocks `sendMail` and drives Better Auth's own endpoints
(`tests/integration/email-sign-in.test.ts`).

### E2E mode — and verifying by hand

The server has one door for tests: `E2E_MODE=true` enables password sign-in, `/dev/kit` and
`POST /api/e2e/recurring-expenses`, which runs the 06:00 recurring-expense sweep for the
caller's household now (→ `src/lib/server/e2e-mode.ts`, DECISIONS #139, #177). It is refused outright on any `ORIGIN` that
is not localhost, so it cannot be left on a deploy by accident. `scripts/e2e-server.ts` sets it
for the production build the tests drive; the `verify` entry in `.claude/launch.json` (checked
in) sets it for a **dev server** on port 5180 with its own, initially empty database at
`data/verify.db` — which is how a session walks acceptance criteria without a Google account:

```bash
# 1. start the `verify` launch entry (dev server on 5180, empty data/verify.db, E2E_MODE on)
# 2. mint a session — the jar then holds the signed cookie Better Auth set:
curl -c jar -H 'Origin: http://localhost:5180' -H 'Content-Type: application/json' \
  -X POST http://localhost:5180/api/auth/sign-up/email \
  -d '{"name":"Verify","email":"verify@example.test","password":"verify-password"}'
# 3. seed it:  DATABASE_PATH=./data/verify.db npm run db:seed -- verify@example.test
# 4. in the preview browser, sign in from the page — the browser stores the httpOnly cookie:
#    fetch('/api/auth/sign-in/email', { method:'POST', headers:{'Content-Type':'application/json'},
#           body: JSON.stringify({ email:'verify@example.test', password:'verify-password' }) })
```

**Push in the browser tests**: headless Chromium blocks notifications, so by default every screen
behaves as if they were blocked. `canGetPush(page, answer)` (`tests/e2e/push-device.ts`) stands in
for the permission dialog and the push service. The e2e server has a public VAPID key and no private
one, so subscribing works and nothing is ever sent.

No more editing `auth.ts` with a `TEMP-VERIFY` marker. The server warns on its first line
whenever the flag is on, and `scripts/smoke.ts` asserts it is **off** on every deploy.

### Visual

`tests/visual/screens.ts` is a table of every screen and how to reach it, and
`screens.spec.ts` takes one screenshot per row at 390px, light and dark where the theme matters.
Add a screen by adding a row, with the `route` it shows: **every page must be in the table or excused** — `tests/conventions/visual-coverage.test.ts`
fails `npm test` for a page in `src/routes` that is neither, and an excuse there carries its
reason (→ DECISIONS #156). The onboarding screens sign up a fresh account per test, since every
seeded account already owns a household. The calendar is part of the picture, since every run
happens on the same afternoon (next section). Masks are only for what is **random** (an invite
code) or stamped at **the minute the seed ran**, and **a mask must cover a box that doesn't
follow the text**: a box as wide as a weekday diffs on every other day (→ DECISIONS #144).

#### Twice the text size

`tests/visual/text-size.spec.ts` walks the same table with the root font size at 200% — what a
phone set to large text does once the app opts in (→ DECISIONS #201) — and takes no
screenshots, so it runs on a Mac too. The screens a URL reaches run again in German, whose
words are the longest. Each screen must double its body text (17 → 34px), not
scroll sideways, and not cut one-line text off without an ellipsis (visually hidden text is
skipped). A failure names the screen and the clipped element; the fix is a layout that wraps,
or — for a box that genuinely can't grow — a capped step (DESIGN-SYSTEM "Type scale").

#### Accessibility

`tests/visual/a11y.spec.ts` walks the same table with axe-core (→ DECISIONS #395): every rule for
WCAG 2.2 A and AA, on each screen as it stands, open sheets included. A new row in `screens.ts`
is covered without doing anything. Each screen is opened once: all rules in light, then the
theme is switched in place and only the colours are measured again, so a `-dark` or a language
twin of another row is skipped. That is about a second a screen, a minute and a half for all of
them on the one worker. No pixels, so it runs on a Mac:

```bash
npx playwright test --project=visual visual/a11y
```

- A failure names the theme, the rule, the element and what is wrong with it.
- **Contrast has no exceptions** (→ DECISIONS #398): a word that fails gets another token, not a
  place on a list. axe measures text only; for the edge of a control and for icons it is 3:1, and
  `--control-border` and `--icon-soft` are made for that.
- axe can't hear. That something is said when it happens, that an error belongs to its field and
  that a wrong address has a page are in `tests/e2e/reader.spec.ts`, and the rules for the code
  in `tests/conventions/announce.test.ts`.

#### The fixed clock

Every Playwright run — e2e and visual — happens on **Wednesday 18 June 2036, from 14:00 in
Vienna** (→ DECISIONS #184). `playwright.config.ts` sets `FIXED_CLOCK` (the instant),
`FIXED_CLOCK_ANCHOR` (the real time the run began) and a `NODE_OPTIONS` preload of
`scripts/fixed-clock.ts`, so the workers, `scripts/e2e-server.ts`, the build it starts and the
seed all start their `Date` at that instant and share one clock that still ticks. The server
hands the same shift to the browser: in E2E mode with `FIXED_CLOCK` set, `hooks.server.ts`
puts `$lib/fixed-clock`'s `installFixedClock` first in `<head>`. `tests/e2e/clock.spec.ts`
checks that all of them agree.

- A test that needs "today" reads `new Date()` like the app does. It gets the run's
  afternoon.
- The year is far ahead on purpose. The browser's cookie jar runs on the real clock, and a
  session cookie stamped with an expiry in the past would be dropped.
- `PLAYWRIGHT_BASE_URL` (your own server) turns it off, because that server keeps the real
  clock and the tests must share their server's clock.
- `npm run dev` and every deploy never see it: the hook checks E2E mode, and nothing else
  sets the variables.

**Baselines are Linux-only** (→ DECISIONS #140): a macOS Chromium rasterises text differently
enough to fail every comparison, so `tests/visual/__screenshots__/*.png` are made in the
Playwright container at the version package-lock pins — the same image the CI job runs in.
The test skips itself anywhere else.

```bash
npm run test:visual                       # compare, in Docker (first run: ~3 min for npm ci)
npm run test:visual -- --update-snapshots # a screen changed on purpose: new baselines
git add tests/visual/__screenshots__      # commit them with the change that caused them
```

No Docker? Push, and run **Actions → Update visual baselines** on the branch (a PR branch —
the workflow pushes with its own token, which protected `dev`/`main` refuse); it commits the
PNGs. Its push does not restart CI (GitHub never triggers a workflow from the workflow token),
so `gh workflow run ci.yml --ref <branch>` afterwards. Either way: **look at the new PNGs in
the diff** — a baseline update is a claim that the new look is right, and the diff is where
that claim gets reviewed.

Tolerance is `maxDiffPixels: 30` — sub-pixel antialiasing, nothing more (a ratio would let a
changed word through). A diff that fails is a screen that changed; the report artifact shows
expected, actual and the diff.

Each pixel also has a colour tolerance (`threshold: 0.2`), and a brand colour one shade darker fits
inside it: the comparison passes and a refresh keeps the old picture (46 of 127, → DECISIONS #398).
After changing a colour token, delete the baselines before refreshing them.

### Smoke

`scripts/smoke.ts <url> --commit <sha>` polls `/api/health` (public, household-blind: `ok`,
`version`, `commit`) until the deploy reports the commit (a deploy that reports none at all is checked as it is
after two minutes, with a warning), then checks `/login`, the redirect and 401 guards, the
manifest, and that `E2E_MODE` is off: password sign-in answers `EMAIL_PASSWORD_DISABLED` and
`/dev/kit` is a 404. Run by
`.github/workflows/smoke.yml` after every green CI run on `dev` or `main`, or by hand:

```bash
npm run smoke -- https://test.example.com --commit $(git rev-parse HEAD)
```

## When CI is red

- **static** — `npm run lint` (run `npm run format`) or `npm run check`.
- **unit** — a convention test prints `path:line` (a schema edit without `npm run db:generate`
  fails the migrations test with drizzle-kit's diff); an integration test names the service.
  `npx vitest run tests/integration/tasks.test.ts` reruns one file; `npx vitest` watches.
- **e2e** — download the `playwright-report` artifact and open `index.html`; a visual failure
  shows expected / actual / diff side by side. If the screen change was intended, refresh the
  baselines (above) and push them.

## Definition of done, restated

`npm run verify` clean · `npm run test:visual` clean or baselines refreshed and committed when a
screen changed · a test that fails without the change, in the layer that fits it · the walk
through acceptance criteria in the running app that the plan asks for.
