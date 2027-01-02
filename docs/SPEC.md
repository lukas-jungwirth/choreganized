# Haushaltsheld — Product Spec

> Household app for two (Lukas & Elisabeth, works for N members). Warm/minimal design
> (sage + terracotta, Fraunces + Figtree). Tagline: **Little helpers for every day.** (de: **Kleine Helfer für deinen Alltag.**, → DECISIONS #295)
>
> Ground truth for visuals: [`design/Hearth.dc.html`](../design/Hearth.dc.html) — open it in a
> browser. Screens are referenced below by their anchor badges (e.g. **[5a]** = `#5a` in that file).
> This document is the ground truth for _behavior_. Where the two conflict, see
> [DECISIONS.md](DECISIONS.md).

The app is an installable PWA (Android-first) with five tabs — **Home, Shopping, Cooking,
Tasks, Expenses** — plus onboarding and settings. No message board. Expenses, the
household's shared tally, came after v1 (§11, → plans 29–30, [DECISIONS #167](DECISIONS.md)).
A household can turn off any tab but Home, and each member orders their own bar (→ §14).

The mascot is a raccoon in a green apron. Each tab's title line has its own pose beside the title
— Shopping holds a grocery bag, Cooking a bowl, Tasks a checklist (History too), Expenses a
calculator — and the login and join screens show its head where the logo was. Decorative only:
no alt text, no tap target ([DECISIONS #211](DECISIONS.md); Home's comes separately).
Under every one of those titles sits one short live line — what that tab has for you right now —
and the title, the line and the header's buttons all stand on the raccoon's feet
([DECISIONS #212](DECISIONS.md)). Short, no emoji, one line (a long recipe name ends in "…").

---

## 1. Onboarding & household

### 1.1 Log in [5a]

- Logo + wordmark + tagline, then sign-in.
- **Email code, then Google** (Better Auth, plan 31 → [DECISIONS #178](DECISIONS.md)). The
  design's **Email** field, then **Get a sign-in code** (de "Anmeldecode anfordern"). The page
  then says "We sent a 6-digit code to {email}. It works for 10 minutes." and asks for the
  **Code** in six boxes, one digit each (`ui/CodeInput`). The sixth digit signs in (there is
  also a **Sign in** button). Under it: "Didn't get the code? **Send again**" (the line above
  then says a new code is on its way and the old one no longer works) and **Use a different
  email**. Then the design's "or" rule and **Continue with Google**. A first code for a new
  address creates the account. Errors go in the alert box: not a valid address, wrong code,
  code expired, too many tries with this code, too many requests (wait a minute), and mail couldn't
  be sent ("The email couldn't be sent, so no code is on its way. Try again in a moment, or
  continue with Google." — the page stays on the email step). Footnote: "New here? Signing in creates your account."
  Under the footnote, quietly: **Privacy · Imprint** (de "Datenschutz · Impressum"), each only if
  the deploy has that page, the dot only between two (→ §13).
- **How often a code can be sent** (→ [DECISIONS #183](DECISIONS.md)): one per address per
  minute, five per address per hour, on top of three requests per minute per IP. After each
  code, **Send again** counts down ("Send again in 0:42") and comes back after a minute. Asking
  again too soon says "Wait {n} seconds before asking for another code."; the sixth in an hour
  says "That's enough codes for this address for now. Try again in {n} minutes, or continue with
  Google." The answer is the same whether or not the address has an account.
- **A deploy with no mail settings shows Google alone**, as v1 did, with the footnote "New here?
  Signing in with Google creates your account." (→ [DECISIONS #179](DECISIONS.md)).
- **A deploy can let in only some addresses** (`ALLOWED_EMAILS`, the test environment → [DECISIONS
  #399](DECISIONS.md)). Anybody else gets no code, no account and no session, by code or by Google,
  and reads "Only certain email addresses can sign in here, and this one isn't one of them." (de
  "Hier können sich nur bestimmte E-Mail-Adressen anmelden. Diese ist nicht dabei."). Taking an
  address off the list signs it out and stops its notifications. The address has to be verified,
  which a Google account's isn't always. After a refusal **Continue with Google** asks which account
  to use. Unset, as on the household's deploy, everybody may sign in.
  Guest pages (§11.15) need no sign-in, so the list doesn't touch them.
- No password field and no Apple button (→ [DECISIONS.md #1](DECISIONS.md)). Password sign-in
  exists only as a test door behind `E2E_MODE`, never on a deploy
  (→ [DECISIONS #139](DECISIONS.md), TESTING.md).
- **The code mail** is in the login page's language, as plain text plus an HTML version
  (→ DECISIONS #294). Subject: "{code} is your Haushaltsheld code". The body has the code, how
  long it works, and "if you didn't ask for it, ignore this". The HTML version puts a sage band
  on top (app icon, wordmark, tagline), the code in a large sage box and the validity in a
  terracotta pill, and follows a dark mail app.
- Signed-in users with a household land on Home; without one, on the create-or-join step.

### 1.2 Create or join [5b]

- "Welcome, {firstName}" (from Google profile; just "Welcome" for an email-code account, which
  has no name until [5c] asks for one). Two selectable cards: **Create a household**
  ("Start fresh and invite the people you live with.") / **Join a household** ("Got an invite
  link or code? Enter it here."). Continue button.
- Under Continue: "Signed in as {email}" and **Use another account**, which signs out to the
  login screen. Members never see this step, so someone who already lives in a household and
  lands here is signed in with another account (usually another email) — the way back is
  signing out, not joining (→ [DECISIONS #185](DECISIONS.md)).

### 1.3 Create → set up your home [5c] (step 1 of 3)

- Fields: **Household name** (e.g. "Sonnengasse 12", up to 60 characters), **Your display
  name** (prefilled from Google given name, up to 20 characters, the same limit as the profile
  sheet's, → [DECISIONS #267](DECISIONS.md)), **Your colour** — swatches from the member palette (sage, terracotta,
  blue, amber, plum, teal, indigo, rose) in two rows of four; preview avatar shows the initial on
  the chosen colour. No two members share a colour, so the palette is the household's size:
  **at most 8 members** (→ [DECISIONS #296](DECISIONS.md)).
- Creates household (creator becomes **owner**), stores timezone from the browser
  (`Intl.DateTimeFormat().resolvedOptions().timeZone`), seeds default stores
  (Grocery, Drugstore, Hardware store) and generates an invite code.

### 1.3a Create → what do you need? (step 2 of 3; no design frame → [DECISIONS #362](DECISIONS.md))

- "Turn off what your household won't use. You can change this later in Settings → Features." Four
  switches, Lists · Cooking · Tasks · Expenses, with the names and lines of Settings → Features
  (→ §14). All are on to begin with; the last one that is on can't be turned off.
- **Continue** saves the choice and goes on to the invite. It is also the way to skip: nothing
  touched means everything on, and so does closing the app here, because the household exists
  already. No back arrow, for the same reason.
- Only the creator is asked. Whoever joins gets the household's tabs, and a member who isn't the
  owner lands on Home if they open the page.

### 1.4 Create → invite housemates [5d] (step 3 of 3)

- The back arrow returns to the tabs, with the choice as it was left.
- Big sage card with the **invite code** displayed as `7K4-P2X` (stored without the dash), always
  on one line: its size follows the card's width so even `WWW-WWW` fits (DECISIONS #246).
- Invite **link** `{ORIGIN}/j/{code}` with Copy; **Share invite** opens the OS share sheet and is
  shown **only where the Web Share API exists** (phones) — on desktop it would duplicate Copy
  (→ [DECISIONS.md #29](DECISIONS.md)).
- Members list: you (Owner badge) + a dashed "Waiting for someone to join…" row.
- One CTA: **Continue** → notifications (§1.5b), then installing the app (§1.5a). (The design's second "I'll invite them later"
  link went to the same place; the invite screen stays reachable from Settings → Members.)

### 1.5 Join [5e]

- **Wrong codes run out**: ten in ten minutes per address, then "Too many tries. Wait a few
  minutes, then try again.", on the link's page too. Right ones never count (DECISIONS #378).
- Via link `/j/{code}`: public landing shows inviter avatar + "**Lukas** invited you to
  **Sonnengasse 12**", then sign-in, then join.
- Via code: 6-box code input (letters/digits, dash ignored, case-insensitive).
- After joining, the joiner sets **display name + colour** (same fields as 1.3, minus household
  name; a colour another member already wears keeps its colour, carries their initial like their
  avatar, and can't be picked; the same in Settings → profile, → DECISIONS #301). A household that
  already has 8 members shows "This household is full: it already has 8 people, one for each
  colour. Ask whoever invited you to make room." instead of the form, and the join is refused
  server-side too (`household-full`).
- Invalid/revoked code → inline error, stay on screen.
- The landing has the same **Privacy · Imprint** pair at the bottom as sign-in (→ §13).
- Everybody already in the household gets a push, "👋 Eve joined Sonnengasse 12", which opens
  Members (§7). It has no switch in Settings (DECISIONS #379).
- **Join household** leads to notifications (§1.5b), then installing the app (§1.5a).

### 1.5a Install the app (no design frame → [DECISIONS #366](DECISIONS.md))

The last step for whoever creates a household and whoever joins one, outside the "step x of 3"
count. The app's icon, "Install the app", "Haushaltsheld then gets its own icon and opens full
screen, like any other app." Below it, what this browser can do:

- **The browser offers its dialog** (Chrome, Edge, Samsung Internet): **Install app** opens it;
  the person confirms there. Chrome decides when it offers, so the button may replace the steps
  below while the screen is open. Afterwards: "All set" and **Move in** → Home.
- **iPhone and iPad**: three steps, Share → Add to Home Screen → Add, and a note that the app asks
  for one more sign-in and that notifications only work there.
- **Any other browser, or no offer yet**: open the browser's menu, choose "Install app" or "Add to
  home screen", and what it means if neither is there.

**Later** goes Home, and Home doesn't show its install card again in the same visit. Under it:
"You can also do this later in Settings → This device." Inside the installed app the step is
skipped: both ways in lead Home.

### 1.5b Notifications (no design frame → [DECISIONS #369](DECISIONS.md), `design/sketches/onboarding-notifications.html`)

Comes **before** §1.5a, for whoever creates a household and whoever joins one, and like it outside
the "step x of 3" count. "Want a heads-up?" (de "Bescheid bekommen?") beside the raccoon with the
bell, "Choose what reaches you. You can change it later in Settings.", and the switches of Settings
→ Notifications with their lines, set to the member's answers: for a new member everything but
Shopping list updates is on (→ §6). A switch of a tab that is off isn't shown and keeps its answer.

- **Turn on notifications** saves the switches and opens the browser's permission dialog. Any answer
  leads on. If this device can't be registered the screen stays and says so; the switches are saved.
- **Later** saves nothing and leads on.
- **With every switch off** there is nothing to allow: one button, **Continue**, saves that and
  Home doesn't offer notifications on this device again.
- **Skipped** where there is nothing to ask: notifications are already on or blocked here, or the
  browser can't show them. That includes an **iPhone** until the app is on its home screen.

**The card on Home** is the way in for everyone the step couldn't ask: in the installed app on an
iPhone, on a second device, or on a later visit after **Later** or a dialog closed without an answer.
"Want a heads-up? · Turn on notifications." with **Choose**, which opens this screen (it then leads
back Home), and a × that is for good on this device.

### 1.6 Rules

- One household per user in v1. Leaving (or being removed) returns you to create-or-join.
- Invite code: single active code per household, revocable/regenerable (→ §7.2). It is replaced
  whenever somebody leaves or is removed, so nobody comes back in with a code they remember; a
  revoked one stays revoked (→ [DECISIONS #381](DECISIONS.md)).

---

## 2. Home tab [8b is the canonical variant]

Top: household name (small caps), "Good {morning|afternoon|evening}, {name}" (morning 05:00–12:00,
afternoon to 18:00, evening until 05:00 — never "morning" after midnight), and under the
greeting the stacked member avatars (28px, rings cut from the page). The faces are a picture of
the household, not a button; a screen reader hears "Household: {names}", and Home is the only
screen that names the housemates. **Settings** is the round gear in the header's top-right
corner, above the raccoon's ears (38px, card surface, the same `RoundButton` as Expenses' •••
menu), and only Home has one. It answers a tap on 44px, 3px beyond the circle it draws
([#281](DECISIONS.md)). The header is at least 182px tall, so the raccoon starts 10px
below the gear even when the greeting is short, since some poses draw right up to the top of
their picture ([DECISIONS #266](DECISIONS.md)). A long single-word name breaks with a hyphen
where the language allows it ([#267](DECISIONS.md)). Then, in order:

**The raccoon** ([DECISIONS #213](DECISIONS.md), [#216](DECISIONS.md), [#219](DECISIONS.md)) sits on the first card's
top edge, right of the greeting — its upper body, so it reads as peeking over the card. Which
pose, first match wins, top to bottom (`lib/utils/raccoon.ts`, by the household's date and hour):

- **Your birthday** (if you gave one, → §6): party hat and cupcake. A 29 February birthday
  shows on the 28th in other years.
- **A special day**: Christmas (24–25 Dec), New Year (31 Dec – 1 Jan), Easter (Sunday and
  Monday), Faschingsdienstag (a pirate with a treasure map, 47 days before Easter Sunday, so it
  moves with Easter), Halloween (31 Oct), Valentine's Day (14 Feb).
- **Your first visit** ([DECISIONS #238](DECISIONS.md)): the waving welcome raccoon, for the
  rest of the slot you first opened Home in (so a reload doesn't swap it), then the draw. Per
  member: a housemate who joins later is welcomed too.
- **00:00–02:00, on one night in three**: the midnight raccoon, in the kitchen with the cookie
  tin ([DECISIONS #243](DECISIONS.md)). Each member's own nights, seeded like the draw below. It
  comes before the reminder, or someone with chores would never meet it; the card under it still
  names the chore. On the other nights it's the steps below as usual.
- **A next-chore card due today or overdue** ([DECISIONS #255](DECISIONS.md)): the reminder
  pose — ringing a bell on the day the chore is due, holding an alarm clock once it's overdue.
  The card shows a chore up to 3 days ahead, but the raccoon waits for the day: a chore still
  coming up is no one's fault, so Home keeps the steps below until then. Ticking off today's
  chore brings the everyday raccoon back.
- **23:00–05:00** ([DECISIONS #260](DECISIONS.md)): asleep, under a starry blanket.
- **A surprise visitor** ([DECISIONS #257](DECISIONS.md), [#258](DECISIONS.md)): the thief
  (beanie, torch, loot sack), the unicorn (horn, rainbow mane, star wand) or the wizard (round
  glasses, wand, striped scarf), each on 1% of a member's morning, afternoon
  and evening slots, any day of the year. Seeded per member and slot like the draw, so it holds
  still for the slot. It only ever takes the everyday pose's place: everything above still wins.
  **At most one legendary raccoon a day** ([DECISIONS #359](DECISIONS.md)): once you have met one
  (a visitor, or the midnight raccoon after 00:00), a second visitor's slot shows the everyday
  pose. One you weren't there for doesn't count, and a housemate's day is their own.
- Otherwise an **everyday pose** ([DECISIONS #219](DECISIONS.md), [#220](DECISIONS.md)), from
  the ones in season — winter Dec–Feb, spring Mar–May, summer Jun–Aug, autumn Sep–Nov:

  | Pose                        | Seasons                | Only      |
  | --------------------------- | ---------------------- | --------- |
  | at the beach                | summer                 |
  | gardening in a sun hat      | spring, summer         |
  | fishing                     | spring, summer, autumn |
  | in the snow                 | winter                 |
  | wrapped up with a hot drink | winter                 |
  | a cup of tea                | autumn, winter         |
  | reading                     | all year               |
  | with a dumbbell             | all year               |
  | waving (welcome A)          | all year               |
  | winking, thumbs-up (B)      | all year               |
  | skiing                      | winter                 |
  | tennis                      | spring, summer, autumn |
  | painting                    | all year               |
  | on the phone                | all year               |
  | on an old corded phone      | all year               |
  | listening to music          | all year               |
  | singing into a microphone   | all year               |
  | playing an arcade machine   | all year               |
  | writing with a quill        | all year               |
  | taking a photo              | all year               |
  | a hand of playing cards     | all year               |
  | watering a houseplant       | all year               |
  | smelling a flower           | spring, summer         |
  | with a water pistol         | summer                 |
  | knitting                    | autumn, winter         |
  | building a snowman          | winter                 |
  | catching a snowflake        | winter                 |
  | carrying ice skates         | winter                 |
  | nibbling sweets             | all year               |
  | raiding a bin               | all year               |
  | chasing a butterfly         | spring, summer         |
  | sipping iced lemonade       | summer                 |
  | a morning coffee            | all year               | mornings  |
  | typing on a laptop          | all year               | Mon – Fri |
  | eating fruit                | all year               |           |
  | juggling three balls        | all year               |           |
  | a bubble bath in a Schaffel | all year               |           |
  | a basket of mushrooms       | autumn                 |           |
  | throwing the paperwork away | all year               | Fridays   |
  | hitting the snooze button   | all year               | mornings  |
  | a pair of odd socks         | all year               |           |
  | paintball, goggles on       | spring, summer, autumn |           |
  | with a map and a compass    | spring, summer, autumn |           |
  | babysitting a baby raccoon  | all year               |           |
  | blowing soap bubbles        | all year               |           |
  | a game of chess             | all year               |           |
  | a plate from the buffet     | all year               |           |
  | with a hammer and toolbox   | all year               |           |
  | a secret agent in a tux     | all year               |           |
  | meditating                  | all year               |           |
  | holding a candle            | autumn, winter         |           |
  | in a red panda hoodie       | all year               |           |
  | on safari with binoculars   | summer                 |           |
  | a face mask                 | all year               |           |
  | holding two puppies         | all year               |           |
  | pouring a glass of wine     | all year               | evenings  |

  The day has three slots — from 05:00, 11:00 and 17:00 — and each member draws their own three
  of the season's poses for the day, one per slot ([DECISIONS #232](DECISIONS.md)): at random,
  from a seed made of the member and the date, so nothing is stored and the raccoon holds still
  all slot, on every device. A pose can keep to **some days or slots** ("Only";
  [DECISIONS #237](DECISIONS.md)): coffee is only in the morning's draw, the laptop only on
  workdays. It still has to be drawn, so it isn't there every time. A pose of one day a week gets
  3× the odds on that day (`weight`; [DECISIONS #243](DECISIONS.md)), or it would take seven times
  as long as the rest to meet: once a day, half of people would need 20 Fridays. A day's three are all different, and never two that look alike (the
  greetings, the gardening and watering poses, the hot drinks, the corded
  phone and the singer, the snowball and the knitter in the same hat and scarf; coffee joins the
  hot drinks; the baby and the puppies, [DECISIONS #258](DECISIONS.md)); the night's
  sleeping raccoon sits between one day's evening and the next morning. Housemates meet different
  raccoons and fill their own raccoon albums (→ §6). There is no hard guarantee of meeting every
  pose in a season, on purpose: the last few take some luck, though looking in every slot you
  practically always do. The poses, their seasons and their days and slots live in
  `artwork/raccoon/mascots.json`.

  **Poke it** ([DECISIONS #223](DECISIONS.md)): the raccoon is a button ("Poke the raccoon").
  Each tap squashes it; the third is a hit — it shakes and flushes red — and it stays slightly
  red after that; the sixth it ducks behind the card and stays away for four seconds, then the
  same raccoon comes back up, calm. It never swaps the pose: which raccoon you get is the date's
  and the hour's, something to discover by coming back. Three seconds without a tap and the count
  starts over. With reduced motion it doesn't move: the tint still shows, the hiding is a fade.
  **The sleeping raccoon wakes up instead** ([DECISIONS #261](DECISIONS.md)): the first two
  pokes only make it stir; the third startles it awake (the woken raccoon, blinking and grumpy in
  the same bed) for three and a half seconds, then it dozes off again. It never gets cross or
  ducks away. Waking it puts the woken raccoon in your album, at most once a night (the night is
  one slot), and only while Home's raccoon really is the sleeping one.

  **The raccoon album** (plan 35, [DECISIONS #229](DECISIONS.md), [#231](DECISIONS.md)): the
  first time you meet a raccoon here it joins your album, and the album card below says so
  (→ item 5). Home counts a sighting once per slot (morning, afternoon, evening, or the night,
  dated by its evening). A pose from admin mode's picker is never a sighting (→ §12).

**A housemate's birthday** (→ §15) comes before all the cards below, from the day before until it
is over: one card per day, with the raccoon on the first.

1. **Next chore card** — the chores on the current user: every task assigned to them or to
   Anyone (never a housemate's) that is already overdue or due within the next 3 days, soonest
   first, so the oldest overdue one leads. Eyebrow "Your next chore", the task name large, "Due today · weekly ·
   worth 10 pts" under it (the due half turns terracotta today, danger when overdue; a
   0-point chore says nothing about points), then **Mark done** and a snooze button opening
   the same sheet as [4c]. Ticking it off raises the same celebration [4d] as the Tasks tab,
   Undo included. Hidden when there is nothing in the window — and while the user is away,
   like every other nudge (→ §5.5).
   **More than one** ([DECISIONS #256](DECISIONS.md)): the cards sit side by side, each the
   full width of the screen with no peek of the next, and swipe (scroll-snap). Each card says
   where it is, "1 / 3" opposite the eyebrow (read aloud "1 of 3"); every card after the first
   says "Also on you" instead of "Your next chore". Dots under the stack show which one is in
   view. At most 5 cards; with more in the window, "+2 more" right of the dots links to Tasks.
   Ticking one off takes its card out, and the rest close up. Cards share the tallest one's
   height, so nothing below moves while swiping, and each is reachable by Tab without a swipe.
   The raccoon goes by the first card, whichever one is in view.
2. **Overdue banner** [4e] — shown when the current user has overdue tasks (assigned to them or
   Anyone): danger-tinted card "1 task overdue / {task} · your turn" + View → Tasks. Stands
   down when every overdue task is already one of the next-chore cards (so it speaks only when
   there are more overdue than the 5 cards hold).
3. **Tonight's dinner card** — today's meal from the plan: photo thumb (or placeholder art),
   name, "{member} is cooking" with mini avatar (cook line hidden if no cook set). Tap → recipe
   view (or Cooking tab for custom meals). Hidden if nothing is planned today; show it as an
   "Add tonight's dinner" affordance linking to Cooking instead. A day can hold four meals
   (§4.1) and the card still shows **one**: the dinner, or — with no dinner planned — the last
   meal the day does have, its eyebrow naming which ("Today's lunch"). Every dish of that meal
   is named, in planned order ("Schnitzel + Salad"); the first planned leads (photo, link,
   cook). Dishes of other meals today are counted beside the cook line ("+1 more today"),
   never listed; the Cooking tab is the list (→ DECISIONS #358).
4. **Stat tiles** (2-up): "{n} on shopping list" (unchecked items on shopping lists and "Other";
   a checklist's rows are not counted, §3.7) → Shopping;
   "{n} tasks due today" (due today + overdue) → Tasks.
5. **Raccoon album card** ([DECISIONS #244](DECISIONS.md)) — always there, directly under the
   tiles, in the same place every day. On the right a small deck: your newest raccoon on its
   album frame in front, two silhouettes of raccoons still to find behind it (a full album keeps
   two silhouettes of its own). Only the front card has colour. The bar is plain sage.
   - **Nothing new**: "Raccoon album", "18 of 71 found", "6 rare · 3 legendary still to find"
     ("2 still to find" when only common ones are left, "You've met every raccoon!" once none are). Tap → the album.
   - **One new since the album was last opened** (the album's own "New" count, so it stays until
     you look, across reloads and days): the front card pops over the card's top edge with a
     "New" badge, a terracotta outline, and the eyebrow says the rarity in words: "New raccoon!",
     "Rare raccoon!" or "Legendary raccoon!" (gold outline), then its name and "18 of 71 found".
     A common raccoon doesn't say "Common", and there are no stars here: those stay on the
     album's card. Tap → the album at its card.
   - **Several new**: "New raccoons!", "3 in your album", "Tennis Ace, Flower Sniffer and 1 more
     · 20 of 71", badge "3 new", the newest in front. Tap → the album, wearing its "New" badges.

   Reached from here, the album's back button returns to Home (`?from=home`); from Settings it
   returns to Settings. With reduced motion the card doesn't pop in, it is just there.

6. **Standings strip** — "You're 1st this month" / "240 pts · 30 ahead of Elisabeth" + stacked
   avatars → Tasks → History. (Ties: "You're tied this month".) At most five discs: past five
   members the first four and a "+N" disc, so the text keeps its room.
7. **Recent activity card** — the 2 most recent completed tasks (check circle in the member's
   colour, task name, "{member} · {time}", `+{points}` in the member's colour). Header links
   "All →" to Tasks → History. Hidden when there are no completions yet. Last on the screen:
   pleasant to see, never the reason the app was opened.

A card about a tab the household turned off isn't shown, and a lone stat tile takes the whole row
(→ §14).

Bottom tab bar on all five tabs: Home, Shopping, Cooking, Tasks, Expenses; active = sage. Which of
the four after Home there are, and in what order, is §14. The fifth tab, Expenses, is §11. Tasks tab shows
a danger badge with the current user's overdue count [4e].

---

## 3. Lists tab (was Shopping; → plan 36)

Every shop is a **list** with an icon (the database still calls them `stores`, → DATA-MODEL). The
sketch is `design/sketches/lists.html`, frames [L1]–[L7]. A list is one of two kinds: a
**shopping list**, whose ticks settle under "{n} bought" and are swept overnight (§3.1), or a
**checklist** (vacation packing, "before we leave"), whose ticks stay in place until "Start over"
(§3.7). Everything in §3.1–§3.6 is about shopping lists unless it says otherwise.

### 3.1 Lists [L1] [L7], and a list opened [L5]

- Header **Lists** + "{n} things to get" (open rows on shopping lists, a settling tick already
  counts as got) or "Nothing to get". The tab bar says "Lists" / "Listen"; the bag icon and the shopping raccoon
  stay. A settings icon (top right, a 44 px target) opens Manage lists (§3.4).
- **One card per shopping list that has something on it**, in the household's list order, then
  "Other", then **every checklist** as a single row (§3.7), empty ones included. A shopping list
  with nothing on it, open or bought, is not on the overview; the field's menu still reaches it. With every row ticked its header reads **All done** with a ✓, until the nightly
  sweep takes the bought rows and the card with them. A dashed **New list** row ends the page.
- **The whole card header folds** the card (icon, name, chevron). Folded,
  it shows the first three open names in one line ("Tomatoes, Baby spinach, Oat milk…").
  Folding is **per device**, in the `lists_folded` cookie the load reads, so the first paint is
  already folded and another phone is unaffected (→ [DECISIONS #264](DECISIONS.md)).
- **The pill at the header's right edge opens the list** ("4 ›": what is left, then a chevron
  pointing right; a sage ✓ instead of the number once everything is bought), on the sunken fill,
  44 px target (→ [DECISIONS #271](DECISIONS.md)). It replaced the count beside a boxed
  two-arrows button. Its accessible name is "Open Grocery, 4 to get". The fold chevron after the
  name points down or up; the pill's points right. At 200% text the name truncates, never the
  pill. It opens the list full screen, at `/shopping/[listId]`: its own route, so
  the phone's back button and the swipe-back return to the overview. "‹ Lists" and a ⋯ (the
  list's sheet: name, kind, icon, delete, §3.4; after a delete the overview), the list's icon and name, "{n} to get · {n} bought", the add field, and the
  same card body with "{n} bought" unfolded. A list id from another household is a 404. "Other"
  has no pill (it is not a list anyone made) and keeps its bare count. It wears **three dots**
  (a horizontal ellipsis in a sage well) wherever it is drawn: its card, the field's icon and
  its menu entry. The dots are not one of the twelve list icons, so no list can wear them
  (→ [DECISIONS #275](DECISIONS.md)). Its card is still hidden while nothing is on it.
- **The add field's leading icon is the list it adds to**, and the placeholder names it ("Add
  to Grocery…"). It starts on the first shopping list every time the screen is opened.
  - **Tap the icon for the menu** [L2]: every list with its icon and what is on it ("4",
    "empty", or a checklist's "5/12" in its terracotta well; a settling tick already counts
    as got, as in the header), the current one ticked and focused when the menu opens, then
    **Other** ("Sonstiges", always, even while its card is hidden), then **New list**. A list
    picked there stays until the screen is left. Other picked is a choice like any list: a known
    name does not move the field off it. A name added to Other is not remembered there: next
    time it starts on the first shopping list (→ [DECISIONS #275](DECISIONS.md)).
  - **It remembers** [L3]: each name the household knows keeps the list it last went to. Typing
    a known name moves the icon there by itself and a line under the field says so, list
    first: "Goes on **Drugstore**, like last time." / "Kommt auf **Drugstore**, wie letztes
    Mal.", followed on the same line by a text button **Keep here** / **Hier lassen** ("Keep here,
    on Grocery" to a screen reader, 44 px target, next in the tab order after the field). It puts
    the field back on the list it was on and hides the line, for this line only: once the
    field is emptied (an add empties it) the next known name moves the icon again. Nothing is
    remembered until the add, which then remembers the kept list, so the same name typed again
    proposes nothing (→ [DECISIONS #272](DECISIONS.md)). The line sits in a polite live region;
    at 200% text the button wraps like a word. A list picked from the menu wins. An
    unknown name lands on the list shown: the app never guesses. The icon never moves to a
    checklist by itself: a name whose last list has become one stays on the list shown.
  - **The amount may be typed at either end of the line** (plan 37, → `utils/lists.ts`
    `parseQuickAdd`, DECISIONS #269): "Gurken x3", "3x Gurken", "Gurken 3 Stk", "Milch 2l",
    "500g Mehl", "Eier (10)", "20 dag Extrawurst" (a Deka is ten grams). Seven rules, tried in
    order: a name the household already uses stays whole · an amount in brackets at the end ·
    a count marker (x, ×) in front · one at the end · an amount in front (a bare decimal, an
    ordinal like "1. Mai", and a number before "%", "x 40" or "in 1" are not one) · a measured
    amount at the end (not right after an x: "Wasser 6 x 1,5l") · a bare whole number 1 to 99
    at the end (not after a size word like Gr., LSF, Nr, Typ). The name must keep a letter and
    not be a unit; 1000 g and more is kg, 1000 ml and more is L; anything else above 999 keeps
    the line whole. "7up", "WD-40", "Schrauben 4x40", "Windeln Gr. 4" stay as typed. The
    contract (119 lines) is in `utils/lists.test.ts` and the plan.
  - **A chip before the + shows what was understood** while typing ("×3", "2 L", "200 g"), in
    sage. It is a toggle: tapped off it is struck and muted, and the line is added **exactly as
    typed** and remembered as a name, so the same line is never split again ("Windeln 4" is a
    size, not four nappies). It is back on whenever the field is emptied. The server reads the
    line again with the same rules and the same known names, unless the form says `literal`.
    32 px drawn, a 44 px target.
    On a checklist a literal line is not remembered (a checklist teaches the field nothing,
    §3.7), so its chip comes back next time.
  - A known name keeps the household's spelling ("milk" becomes "Milk" if that is how it was
    written).
  - **On an opened list the field adds to that list and nothing else**; its icon is that list,
    with no menu.
  - An add to a list that is folded or not on screen makes that card flash sage once.
  - **The same thing on the same list adds up** (Lukas 2026-11-20, → `quickAddItem`,
    `utils/shopping.ts` `addOnto`, [DECISIONS #276](DECISIONS.md)). On a shopping list or
    Other, a row with the typed name (case-blind) **still open on the target list** wins over
    everything else: "Gurke x3" twice is one row of ×6, "Milch 500 ml" onto Milch 1 L is
    1.5 L (the recipe rules: same dimension, the row's unit, no unit is pcs). A row with no
    amount takes the typed one. A line with no amount changes nothing and writes no second
    row. Amounts that can't be added (3 pcs, 500 g) become a second row: it was typed on
    purpose. Other lists are never searched, and a checklist takes a second "Towels" as
    typed. Because no new row appears, a line under the field (in the same live region as
    the remembered-list line, gone on the next keystroke or after six seconds) says what
    happened: "**Gurke** was already on the list, now **×6**." / "**Gurke** war schon auf
    der Liste, jetzt **×6**.", or "**Gurke** is already on the list." / "**Gurke** steht
    schon auf der Liste.". A top-up refreshes the other screens and pushes like a recipe's
    top-up (§3.5); "already there" changed nothing and tells nobody. An amount too small to
    change what the row shows (4 g onto 1 kg, or anything onto a row at the 99,999 ceiling)
    is "already there" as well, from the field and from a recipe
    (→ [DECISIONS #279](DECISIONS.md)). Renaming a row in the sheet [3a] to a name already on
    the list keeps two rows.
  - **One add at a time**: while an add is on its way the line is still in the field, so a
    second Enter, a double tap on + or on a suggestion is ignored. Otherwise the rule above
    would turn "Gurken x3" into ×6 ([DECISIONS #278](DECISIONS.md)).
- **Suggestions**: as you type, the field offers names this household has put on the list
  before, most recently used first ("Rind" → "Rinderhackfleisch"). Case- and accent-blind, and
  a match inside a word counts — German compounds make "starts with" useless on its own. Up to
  6 at a time, in a list floating under the field; ↑/↓ + Enter or a tap. In the quick field a
  pick **adds the item** (one gesture is the field's whole point); in the sheet [3a] it fills
  the name and stops, because the sheet exists to say how much and which list. Names already
  waiting on the list are never suggested. The pool is every name ever added, renamed or poured
  in from a recipe — it outlives the items themselves (→ [DECISIONS #106](DECISIONS.md)). On the
  overview each suggestion shows, on its right, the list it would go to. **When no row with the
  name is open there, a name sitting under "{n} bought" on the target list is put back** (unticked, at the end of the walking order, with
  a typed amount if there was one) instead of being added a second time. To the household that
  is an add: it pushes like one (§3.5), and the row is now "Added by" whoever put it back
  (→ [DECISIONS #279](DECISIONS.md)). Unticking a bought row by hand is neither.
- **A recipe's ingredients merge into the list rather than pile onto it** (→ §4.8). A name that
  is already there (case-blind) tops up the row it finds instead of starting a second one, so
  two recipes wanting two cucumbers each leave **one row asking for four**. Amounts combine
  within a dimension and into the unit the row already wears (400 g + 1 kg → 1.4 kg if the row
  is in kilos, 1400 g if it's in grams; `pcs` and no unit are the same thing). Grams meeting
  packs, spoons meeting other spoons, and any amount meeting a bare name **leave the row
  exactly as it stands** — the need is already on the list and only the person holding the
  trolley can reconcile those. Matching is against what is still **open**: something bought this
  morning and not yet swept up is a fresh need and goes back on
  (→ [DECISIONS #123](DECISIONS.md)).
- Within a list, items keep a **manual walking order** — drag a row by its grip to
  reorder ("your list follows this order, so arrange it the way you walk the aisles"). Order is
  per store: a drag never leaves its group, so it never reassigns a store (that's the sheet's
  job). A list nobody has dragged reads in the order things were added; a new item, and a
  recipe's ingredients, land at the group's end (→ [DECISIONS #118](DECISIONS.md)).
- Row: check circle, name, optional quantity ("×6", "2L" — quantity+unit compact), and a
  **drag grip** at the right edge. No avatar of who added it: in a household of two it is noise
  next to the quantity, and the edit sheet [3a] names them (→ [DECISIONS #265](DECISIONS.md)).
  Who **ticked** a row still shows, in the settle's colour and the live notice. Checking: sage fill + strikethrough, and the
  row **moves under "{n} bought"** at the foot of its own card. Unchecking puts it back.
- **A tick plays out where it stands.** For ~1.4 s the row stays in its list, visibly
  ticked: the circle fills with a small pop and draws its ✓, the quantity and avatar fade back,
  and a line grows through the name. Then it goes. The write is never delayed — only the row's
  departure — so the other phone hears about it at once regardless
  (→ [DECISIONS #135](DECISIONS.md)). Unchecking is immediate: it is a correction, and there is
  nothing to watch. Under `prefers-reduced-motion` the tick still happens and the row still
  holds, in about half the time, with none of the movement.
- **The list is live while it is open** (→ [DECISIONS #135](DECISIONS.md)). Two people in one
  shop see each other's ticks within a moment. A housemate's tick plays the same settle **in
  their colour**, in the row's own place in the walking order — so what you read is "Elisabeth
  got the tomatoes", where the tomatoes were, rather than a number quietly changing on a folded
  section. Their adds, edits, deletes and drags land too; only ticks and adds are announced.
  The connection is open only while this screen is and only while the tab is visible; coming
  back refetches whatever was missed. It ends with the membership and the session: somebody who
  was removed, left or signed out hears nothing further (→ [DECISIONS #381](DECISIONS.md)).
- **Live notice**: for ~4 s, the same dark toast slot says "{member} got **{item}**" (or
  "{member} added **{item}**"), with their avatar and no button. Several in a row from the same
  person become "{member} got **3 things**" rather than a queue of toasts. It earns its place
  next to the in-place tick because the row may be below the fold, in a folded card, or under
  "{n} bought", or the change may be an add with no row of yours to animate. The **undo
  bar wins the slot** whenever both want it — it is the one with something to press.
- **Undo bar**: for ~5 s **after the row leaves**, a dark toast above the tab bar says
  "**{item}** checked off" with an **Undo** — the moment you'd notice the wrong line is also the moment the row is
  hardest to find. Inverted on purpose: in an otherwise cream-and-white list it's the one
  surface that can't be mistaken for a row (→ [DECISIONS #107](DECISIONS.md)). It replaces
  itself when the next item is ticked, and holds while a keyboard is on it. Nothing is lost when
  it goes: un-ticking the row under "{n} bought" does the same thing.
- **"{n} bought"** — the last line of each card (it was one "Recently bought" section under all
  the stores). What was ticked off on that list, most recently first; folded on the overview,
  unfolded on an opened list. One tap opens it, to look or to put something back.
- Checked items are cleared automatically ~12 h after checking (nightly cleanup) — the list
  keeps "done" context during a shopping trip but stays clean day-to-day.
- Tap a row (not the circle) → edit in the same sheet as [3a]; delete lives there.

### 3.2 Add/edit item sheet [3a]

- Fields: **Item** (text, required, with the same suggestions as the quick field — see §3.1),
  **Quantity** (stepper, optional), **Unit** (pcs · g · kg · ml · L · pack — free pick, default
  pcs), **List** (chips of every list; the first list, or the opened list, preselected).
- Opened by tapping a row (to edit) or the empty state's button (to add); the add field no
  longer has a sliders button, since the amount is typed inline.
- Editing shows one quiet line under the name, "Added by {member}"; none when that member has
  left the household.
- Saving with another **List** chosen moves the row to the **end** of that list, where a new
  item goes. A tick moves with it as it is: a bought row arrives bought, and on a checklist
  ticked (→ [DECISIONS #279](DECISIONS.md)).
- Editing an item whose list has more than one, a row **Place in the list** says "3 of 8" with
  arrows up and down. A tap moves it at once, without Save (→ [DECISIONS #392](DECISIONS.md)).
- CTA: "Add to {list} list". Editing: "Save changes" + a delete row.

### 3.3 Empty state [7d]

- When no list has anything on it: basket illustration, "Nothing on any list yet", copy, **Add
  first item** button, and the New list row under it.

### 3.4 Manage lists (was Manage stores [7g]), and New list [L6]

- Each row shows the list's icon (sage well, terracotta for a checklist), its name and its item
  count, and ends in a right-pointing chevron: **tapping the row opens the list's sheet**
  (below), "{list} {n} items Edit" to a screen reader. A hairline sets the reorder arrows apart ("in the
  order the overview follows); they stay on the row and work without JavaScript. When the
  sheet closes, focus goes back to the row. At 200% a long name wraps. **Add a list** opens the
  same sheet to create one. Any member may manage lists. "Other" is not a list and has no row
  (→ [DECISIONS #273](DECISIONS.md)). Editing a list needs JavaScript, like the item sheet.
  No subtitle under the title, and one line of help under "Add a list": "The overview follows
  this order, and the add field starts on the first shopping list." / "Die Übersicht folgt
  dieser Reihenfolge, und das Eingabefeld beginnt bei der ersten Einkaufsliste."
  (→ [DECISIONS #274](DECISIONS.md)).
- **New list** (the dashed row on the overview, or the field's menu): a sheet with a name, the
  switch **Shopping list | Checklist** (basket and checklist icons, shopping list preselected),
  and an icon from a fixed set of twelve (basket, bag, droplet, pill, hammer, gift, suitcase,
  tent, door, paw, book, house). No explanatory copy. On create, the list opens so it can be
  filled. **The same sheet edits a list**, from its row here or from the ⋯ on an opened list:
  name, kind (§3.7), icon, and under the save button a **Delete list** row (danger text, as in
  the item sheet [3a]). Deleting asks first: a shopping list's items fall back to "Other" ("Its
  3 items move to “Other”…"), an empty list says nothing else changes. After a delete from an
  opened list the overview opens; from Manage lists it stays.
- Deleting a **checklist** deletes its rows with it; the confirm says how many ("Its 6 items are
  deleted with it."). A checklist's tile here is terracotta, and the sage "add field starts
  here" tint is on the first shopping list, wherever it stands.
- A new household's three lists wear the basket, the droplet and the hammer. A list from before
  plan 36 has no icon and wears the basket.

### 3.5 Notifications

- Optional "Shopping list updates" push (default **off**): "🛒 {member} added {n} items to the
  list", coalesced (max one per member per ~15 min), never for your own adds, and never for an
  add to a checklist (packing the suitcase is nobody's errand). An item the add field puts
  back from "{n} bought" (§3.1) counts as one added.
- A pour-in that only **topped up** rows already on the list (§4.8) says so instead — "🛒
  {member} needs more of {n} things on the list". Nothing new appeared, and sending somebody
  standing in the shop to look for a line that isn't there is worse than saying nothing.

### 3.6 Shop-closure notice — "the shops are shut on Monday"

Austria closes its shops on Sundays and on public holidays, and the household finding that out
on the day is a fridge that stays empty for three days. So the app says it in advance, once,
where it can still be acted on (→ [DECISIONS #131](DECISIONS.md)).

- **What counts as a closure** is a _run_ of consecutive shut days containing at least one
  holiday that falls on an **ordinary shopping day**. A Sunday on its own is never announced —
  everyone plans around Sundays — and neither is a holiday that lands on one: All Saints' on a
  Sunday shuts a shop that was shut anyway. Easter Monday after Easter Sunday _is_ two days
  shut, and is.
- **The twelve days**: New Year's Day, Epiphany, Easter Monday, Labour Day (1 May), Ascension,
  Whit Monday, Corpus Christi, Assumption (15 Aug), National Day (26 Oct), All Saints',
  Christmas Day, St Stephen's Day. Computed per year rather than tabulated — the four movable
  ones follow Easter, which the app computes (`lib/utils/holidays.ts`), so no year needs a code
  change. **8 December (Mariä Empfängnis) is deliberately not on the list**: it is a public
  holiday, but shops may open and the chains do. Neither is Good Friday, which is not a general
  public holiday in Austria. Regional Landesfeiertage close offices, not shops.
- **When it shows**: the three days ending on the **last open day** before the run — a Monday
  holiday is announced from Thursday and stays up through Saturday. It never appears once the
  run has begun: by then the errand is impossible, and the notice's whole job was to be early
  enough to act on. `today` itself may be shut and still carry the notice — a Sunday two days
  before an Epiphany Tuesday names the Monday in between, which is the only day left to shop.
- **Where**: a banner (`info`) on **Home**, under the overdue banner, and on **Shopping**, above
  the add field. Home is where you find out, Shopping is where you do something about it. It
  reads "Shops are closed on {weekday}" — or "for {n} days" when the run is longer — over
  "{holiday} · last shopping day is {day}". The holiday's name sits in the quieter line because
  knowing it's Corpus Christi changes nothing about the shopping; the day to shop on is the
  part worth acting on.
- **On the last open day the two lines swap round**: "Last chance to shop today" over "{holiday}
  · closed for {n} days from tomorrow". Reading order is urgency, and by that morning the urgent
  half is the errand rather than the holiday. The shops always shut _tomorrow_ on that day — the
  last open day is by definition the one before the run — so the detail says so outright.
- **Two answers**, both named in full: **Remind me tomorrow** (hidden for the day) and **Got it**
  (hidden for this closure). Per member — one person having done the shop must not silence the
  other — and per closure, so answering never carries over to the next holiday. Answering on
  either screen answers on both. **On the last open day only "Got it" is offered**: tomorrow the
  shops are shut, so a reminder then would arrive after the errand became impossible — an offer
  the day cannot keep. (A notice can still run across a shut day without being at its last: a
  Sunday two days before an Epiphany Tuesday still has the Monday left, and still offers both.)
- **One push**, on the first morning of the notice (08:00 household-local, the same sweep as the
  task nudges): "🛍️ {holiday} — the shops are closed for {n} days / Last shopping day is
  {day}", deep-linking to the shopping list. Once per member per closure, never again. A member
  who has already waved the banner away gets none; one who is **away** (§5.5) gets none either,
  and their notice is still waiting the morning they're back — a push interrupts, a banner
  waits, so the banner still shows them the closure whenever they open the app.
- **Settings → Notifications → Shop closing days** switches the push off (default **on**, unlike
  shopping updates: this fires around a dozen times a year, and missing one is expensive). It
  silences the phone only — the in-app banner is not a notification and stays.
- **Austria only** in v1, gated on the household's timezone. A household keeping time elsewhere
  is told nothing rather than told something wrong; `lib/utils/holidays.ts` is where another
  country would be added.

### 3.7 Checklists [L4] (plan 36 step 2)

A list whose ticks **stay**: a packing list, "before we leave". Same rows, same add field, same
item sheet [3a]; what differs is what a tick does and what counts as shopping.

- **On the overview** [L1] [L7]: always one row, after the shopping lists and "Other", empty or
  not. Icon in a **terracotta** well (shopping lists wear sage), the name, "7 left · Sunscreen,
  Swimwear, First-aid kit…" ("Nothing on it yet" when empty, "All done" when every row is
  ticked), and the same pill as a shopping list's card with the ring and "5/12" in it ("◔ 5/12 ›",
  the ring and the text sage once complete). A tap anywhere
  on the row opens it; it never unfolds in place.
- **Opened** [L4], at `/shopping/[listId]` like any list: "‹ Lists" and ⋯, the icon in its
  terracotta well, "5 of 12 done" over a progress bar (terracotta, sage when complete), the add
  field that adds here and nowhere else (no suggestions: a packing list is not shopping), and
  the rows in their own order.
- **A tick is immediate and in place**: no settle, no undo bar, no "{n} bought". The row is
  struck and wears the small avatar of whoever ticked it (to a screen reader the row reads
  "Passports ticked by Elisabeth Edit"); tap the circle again to untick. Order
  never changes on a tick; drag moves ticked rows as well as open ones. A row tapped again
  before the first tap is answered keeps what the last tap said: an earlier answer never shows
  through ([DECISIONS #278](DECISIONS.md)).
- **Start over** appears at the right of the card's foot once anything is ticked, quiet while
  the trip is under way and filled once everything is. It unticks every row in one transaction
  and raises the undo bar ("**Vacation packing** started over · Undo", for ten seconds), which puts back exactly
  those ticks with their own time and ticker. It never happens by itself. Its button leaves
  with the press, so focus moves to the first row's circle.
- **Live**: a housemate's tick or Start over refreshes the open screen without an animation or a
  notice; their adds are announced as on a shopping list.
- **Not shopping**: a checklist's rows are never swept overnight, never counted on Home's stat
  tile (§2), never matched or topped up by a recipe's pour-in (§4.8), never teach the add field
  its vocabulary, never send the "added" push (§3.5). A known name added to a checklist keeps the
  spelling typed.
- **The kind can be changed later** (the ⋯ sheet). The rows are not rewritten: a bought row is a
  ticked row. Shopping list → checklist: its bought rows stay ticked, in place, until Start
  over. Checklist → shopping list: its ticked rows go under "{n} bought" and are swept that
  night. When rows would move, Save asks first and says which ("Its 3 ticked items go under
  “3 bought” and are cleared overnight."). Enter in the name field asks the same question:
  the confirm sits on the form's submit, not on the button.
- **Later, not built**: a date on a checklist (plan 36 "Later").

---

## 4. Cooking tab

### 4.1 This week [04 main]

- Header "Cooking" + today's meals under it, whichever week is on screen: "Today: {name}" for
  one, "{n} meals today" for more, "Nothing planned today" for none (DE "Heute: …" ·
  "Heute {n} Mahlzeiten" · "Heute nichts geplant"). Then a two-way switch:
  **This week · {n} / Next week · {n}**, where {n} is how many of the seven days have a dinner.
  The week shown lives in the URL (`?week=YYYY-MM-DD`, a Monday); anything else it names falls
  back to this week, and `/cooking` with no query is always this week (→ DECISIONS #99).
  A sideways swipe over the week (switch, strip and meals, not the library) presses the switch:
  leftwards to next week, rightwards back, nothing past either end; a plain switch, no slide.
  Touches starting at the screen's edge stay the system's back gesture (→ DECISIONS #206).
  Planning reaches one week ahead; further out is not plannable. 7-day strip Mon–Sun with dates;
  today highlighted in sage — next week has no today, so no highlight. The strip stays a visual
  anchor, not a control: the day rows below are the control (→ DECISIONS #129).
  (The heading anchor `#41-this-week` is kept as-is — plan files link it.)
- **Meal card**: one row per **meal**, indented under the day it belongs to — the weekday
  (MON…SUN) is written once, on that day's first row. A day has four meals —
  **breakfast · lunch · dinner · snack** (→ DECISIONS #126) — and each meal can hold several
  **dishes**, a salad and a main (→ DECISIONS #358). Every dish is a row of its own, meals in
  that order and dishes as planned: the dish's name, the slot as a quiet tag beside it, and the
  cook's avatar. Nothing is summarised and nothing is folded away (→ DECISIONS #129). **The
  slot is tagged unless the day holds nothing but dinner**, so the ordinary week is a column of
  bare names (a salad and a schnitzel are two bare rows); a day with two meals tags both
  ("Breakfast", "Dinner"), and a meal of several dishes is tagged once, on its first dish. A
  day with nothing planned keeps its row and says **Nothing planned**.
- **One row, one target, one action** (→ DECISIONS #132). The whole row — edge to edge,
  however long the name — opens that meal's **actions sheet**: **Show recipe** and **Start cook
  mode** (planned recipes only), **Change meal** (plan sheet [3d] prefilled), **Add another dish
  on {weekday}** (plan sheet blank on the tapped dish's meal), and **Remove from the plan**. Its eyebrow is the day, its title the meal, its subtitle the slot.
  A day with **nothing planned** skips the sheet — one possible action is not a question — and
  its row opens the plan sheet itself; it wears a quiet **+** to say so.
  **Today is tinted** (`--sage-row`) and keeps its sage weekday and the strip's pill; next week
  has no today and no tint. The switch's {n} counts **days** with anything planned, not meals.
- **Recipe library** section: "Recently added" 2-up cards (photo, name, "{time} min · added
  {date}"), header link "Browse all · {n}" → library page.

### 4.2 Plan a meal sheet [3d]

- Title "Plan a meal / {Weekday} · {date}".
- **Which meal?** — chips for breakfast · lunch · dinner · snack, above everything else.
  Opened from a dish it is that dish's slot; opened blank it is dinner on an empty day, the
  tapped dish's meal from **Add another dish**, and the meal the recipe is tagged for (dinner
  first, else dinner) from a recipe's **Add to plan**. Nothing is ever replaced: choosing a
  meal that already has dishes says **"Served with {names}"** under the chips, and saving adds
  beside them (→ DECISIONS #358). Changing the slot of an existing dish **moves** it.
- Search field over the household's recipes; recent recipes listed with radio selection.
- **The chosen meal's recipes first** (→ plan 41): when any recipe is tagged for the slot in
  **Which meal?**, the list splits into **For breakfast** (lunch, dinner, "For a snack") and
  **Everything else**, each newest first, and switching the slot reorders it at once. Nothing
  is hidden — Saturday's lunch is often last night's soup — and with nothing tagged for that
  slot the list is the plain one, unlabelled. Under the search, the library's **quick chips**
  (Favourites · Under 30 min · Vegetarian, each only when it could find something) narrow the
  list in the browser by the library's own rules.
- **"Cook something not saved"** → free-text title input instead of a recipe (custom meal).
- **Who's cooking?** — member chips, optional (none = no cook shown).
- Toggle: **Add ingredients to shopping list** ("You'll pick which ones" — only when a recipe
  with ingredients is selected; default on) — on save, the **ingredient picker [3e]** (§4.8)
  opens over the day it was just planned. The meal is written either way: the toggle buys the
  offer, not the pour, and a dismissed picker still leaves the dinner on the day.
- CTA "Add to {weekday}". Adds a dish; when opened on a planned dish it's prefilled, saving
  changes that dish only, and it offers **Remove meal**, which removes that dish only.

### 4.3 Recipe library (Browse all)

- Grid of recipe cards (photo, name, time). A favourite wears a small heart on its photo, a
  vegetarian or vegan recipe a leaf (→ plan 40).
- **Search** matches the recipe's name **or any of its ingredient names**, so "lemon" finds the
  salmon with lemon potatoes ("Search recipes or ingredients").
- **Filters** (→ plan 40, [DECISIONS #302–#306](DECISIONS.md)), sketched in
  `design/sketches/recipe-filters.html`. A recipe carries a few **fixed tags** — meal
  (breakfast · lunch · dinner · snack, the plan's four slots), kind (main · soup · salad · side ·
  dessert · baking) and free from (gluten · lactose) — one **diet** or none yet (meat · fish ·
  vegetarian · vegan) and a **heart**, one per household. The library filters by those and by
  the time recipes already have:
  - **The row under the search**: a **Filter** chip (with the number of filters on), then each
    active filter as a filled chip with × that takes it off, then up to three **quick chips** —
    Favourites · Under 30 min · Vegetarian — each only when it could find something here.
  - **Under the row**, while anything narrows the list: "{n} of {total} recipes", the sort's
    name when it isn't Newest, and **Clear** (filters off; search and sort stay).
  - **The Filter sheet**: Only favourites (toggle), Meal, Kind, Diet, Free from (chips), Ready
    in (Any · 20 · 30 · 45 · 60 minutes, at most), Sort by (Newest · A–Z · Quickest · Not cooked
    lately). Within a group the chips are **any of** (lunch or dinner), across groups they
    **narrow** (dinner and vegetarian); Free from is **all of**. **Vegetarian includes vegan.**
    A recipe with no time drops out once a time is set; one with no diet matches no diet. **A
    group no recipe in the library uses isn't shown**, so a household that never tags sees time
    and sort only. The button counts the draft live ("Show 6 recipes", "Nothing fits" at 0);
    **Clear all** resets the draft but keeps the sort.
  - **Not cooked lately** sorts by the last day up to today each recipe was on the plan, never
    planned first. It means _planned_: a skipped dinner counts, a recipe cooked without planning
    doesn't, and the history starts when the household started planning.
  - **It's all in the URL**, like the search: `?q=&meal=dinner&kind=soup&diet=vegetarian&free=gluten&max=30&fav=1&sort=quick`
    (meal, kind, diet and free repeat). Reload, back and a shared link give the same grid; the
    chips are links, so the row works without JavaScript. Anything the app didn't write is
    ignored.
  - **Nothing fits**: "Nothing fits all of these", and one row per active filter — "Without
    “Dinner” · 2 recipes" — that drops it; rows that would still find nothing are left out. A
    search with no filters says "No recipe or ingredient matches “…”.".
- The FAB (and the empty state's **Add a recipe** button) open the **"Add a recipe" chooser**
  (→ plan 14, a bottom sheet): **From a link** and **Enter by hand** always, plus **From a photo**
  and **Paste text** (each "AI"-tagged) **only when AI features are set up** — with no provider
  there's nothing to offer, and the AI features row in Settings (§6) is where it's turned on.
- Empty state [7e]: "Build your cookbook" + **Add a recipe** (opens the same chooser).
- **Sort your recipes** (→ plan 41, [DECISIONS #307–#310](DECISIONS.md)). While any recipe has
  neither a tag nor a diet, a dashed row ends the unfiltered grid: "{n} recipes have no tags
  yet · Sort". It opens `/cooking/recipes/sort`: one untagged recipe per card (photo, name,
  time, the first ingredients), the form's tag questions, **Skip** and **Next**, and a bar
  "{done} of {total} done · stop any time". Next saves that card's tags and diet and moves on;
  Next with nothing ticked is a skip. A skipped recipe comes back next visit. With none left
  the pass ends on the library, whose row is gone.
  - Each card opens with the **diet guessed from its ingredient names** ticked and dotted
    ("Dotted: our guess from the ingredients."): a meat word → meat, else a fish word → fish,
    else an egg, dairy or honey word → vegetarian, else vegan; German compounds count
    ("Rinderhackfleisch", "Lachsfilet"), plant milks and butters don't, gelatine without meat
    makes no guess.
  - With AI set up, **Let the AI suggest tags** asks once about every recipe still to sort
    (at most 50; names and ingredient names only) and dots its answers on the cards as they
    come. It is a button, never automatic, and nothing is saved before each card's Next.

### 4.4 New/edit recipe [3c] (full-screen route, not a sheet)

- Top bar: Cancel · "New recipe"/"Edit recipe". **Save** ("Save recipe", "Save changes") is the
  sticky bar at the bottom (`ui/ActionBar`), above the tab bar: no screen keeps its primary
  action top right (Lukas, 2026-12-08; DECISIONS #351).
- Photo picker (optional; stored resized to ≤1200px WebP under `UPLOADS_DIR`).
- Fields: name (required), time (minutes), servings.
- **Tags** (→ plan 40), between servings and ingredients: Meal, Kind and Free from as chips you
  tick any number of, Diet as one chip or none (tapping the chosen one clears it). **Folded
  while nothing is set** — one row, "Tags · Meal, kind, diet" — and open whenever something is,
  so an edit shows what's there. Saved with the recipe, replaced wholesale like its children.
- **Parts** (→ plans 43, 46; design `design/sketches/recipe-rebuild.html` E1, E3a, E3b):
  ingredients and steps stand under part headings ("Bolognese", "Béchamel"). **A recipe
  without parts never shows the word**: no heading, no "Part" row in the ingredient sheet, no
  "Move to part…"; only a quiet **Add part** at the end of the **ingredients** (the one place a
  part is made; a step joins one through "Move to part…", DECISIONS #351). It asks for a name
  in place, with **✕** beside **Add** (Escape, or leaving the field empty, backs out too), and
  puts the new heading below what is there; the rows above stay without one. From the first
  part on, the Part row and "Move to part…" appear. Rows without a part always stand above
  the first heading. A heading's ✎ edits the name in place, over ingredients and steps alike (a
  part is one thing in the recipe); an emptied name puts the old one back. Under the field,
  **Dissolve part** removes the heading: its ingredients and steps join the part above (the
  first part's stand without one).
- **Ingredients** [E1]: a row shows the name, the amount on the right and the **note** in a
  smaller second line. Tapping it opens the **ingredient sheet** [E2]: Name ("what goes on the
  list"), **Amount as a number and a unit kept apart**, Note ("shown in the recipe"), and Part
  when the recipe has parts (the row lands at the end of the part picked), **Place in the
  list** with arrows when its part has more than one row, with Done and Remove ingredient.
  - The number field takes numbers only ("500", "1,5", "½", "1/2"), with the number keyboard;
    a letter is refused as it is typed, and the field says so.
  - The unit is a button showing the unit ("g", "No unit"); it opens the **unit panel** [E2b]
    with everything visible, nothing to type or scroll: the eight units, the everyday counting
    words of the app's language (de: Zehe, Bund, Dose, Prise, Scheibe, Becher, Glas, Stange,
    Zweig, Blatt, Msp., Würfel; en: clove, bunch, can, pinch, slice, jar, bottle, stick,
    sprig, leaf, cube, handful), the household's own words after those (outlined), **No unit**
    and **Add your own**. The row's current word is always in the panel, also one the reader
    knows that the panel doesn't list ("Tasse"). A built-in counting word is shown in the
    number that fits the amount ("1 Zehe", "2 Zehen") and stored in its one form; an own word
    as it was added (→ DECISIONS #324).
  - **One list for everyone** (→ DECISIONS #321): a unit is one of the eight, a counting word
    the reader knows, or a word the household added. **Add your own** is the only way a new
    word comes in: it asks for the word in a field in the panel itself, and the household has
    it at once, in every recipe and in the reader. Settings → Household → **Units** lists the
    household's own words, each with a way to remove it; a removed word stays on the rows that
    use it.
  - **Typing a line stays the fast way in**: an add field at the foot of each part ("Add, e.g.
    “2 EL Olivenöl”") reads a whole line with the shared reader (§3.1; → plan 42, DECISIONS
    #319): the number first, then a unit **only if the next word is on the list** (the
    household's words included), everything else the name; what follows a comma or stands in
    brackets is the note. "500 rote Zwiebeln" is 500 of "rote Zwiebeln", "Mehl 500 g" is 500 g
    Mehl, "Salz 2 Prisen fein" stays a name, "1 Karotte, in Scheiben geschnitten" is Karotte
    with that note. A range keeps its first value ("2-3 EL Öl" → 2 tbsp, DECISIONS #159), the
    Deka is ten grams, a plural a site left open is settled by the amount. A line read wrongly
    is fixed by tapping its row.
  - **The ➕ before the add field opens the ingredient sheet** for a new row ("New
    ingredient", **Add**, no Remove), with whatever was typed already read into its fields;
    closed without Add, nothing is added.
  - **Reorder by dragging the grip**, also from one part into another.
- **Steps** [E3a]: cards under part headings, numbered straight through. The text is a
  textarea at reading size, growing with its content. Under it **two rows that say what they
  hold**, each at least 48px high: **Ingredients** (the linked names, what the matcher
  recognises in a step that came without links included, in the list's order; else "Link the
  words that name them") and **Timer** (its name and time, else "Add
  a timer"). A **⋯** button holds Move up, Move down, **Move to part…** (when the recipe has
  parts) and Delete step (not on the only step: there is always one to type into; a menu with
  nothing in it is not drawn). **Move to part…** [E3b] lists "No part · at the top, above the
  parts" first, then every part with the steps it holds, the current one marked, and "New
  part"; the step lands at the end of the part picked. Steps are not dragged. Under the steps,
  only **Add step**.
- **Linking a step's words** [E3]: **Ingredients** opens the link sheet.
  - The step's text on top, every word tappable, drawn **as cook mode will draw it**: a linked
    word underlined in gold, a linked amount in gold. **Show for {servings} / {twice that}
    people** rewrites it the way cook mode will; absent without servings. A time ("2 - 3
    Min."), a temperature ("180 °C") or a length ("2 cm") is never an amount and not tappable.
  - Tap a word → "Link “…” to" with the ingredients, the likely one first → linked. Tap a
    linked word → pick another. **Linked in this step** lists each link ("“Zwiebelwürfel” →
    Zwiebel") with ✕; a link whose words are no longer in the text says so until it is
    re-linked or removed.
  - **An amount is linked with its word**: a number, with or without a unit, standing beside the
    linked word (before it with at most three words between, else right after it, never across a
    sentence end: `locateAmounts`) becomes the link's amount automatically when it measures what
    the ingredient does (g beside a kg row and ml beside a litre row included), it is not more
    than the ingredient's total (a range counts by its first number), and **no other word has a
    better claim to it** (DECISIONS #355): an amount has one owner; standing before a word beats
    standing after one, then the nearer word wins, and an amount another link holds is taken by
    nobody else. "2 TL Senf, Schmand" gives the 2 TL to Senf alone. A linked amount also stores
    the step's share, in the ingredient's unit: "200 g of 400 g", and for twice as many "400 g
    of 800 g". Changing the ingredient's amount or unit keeps the share the text gives (500 g of
    1 kg is still 500 g of 2 kg). Its row carries a switch, "follows the number of people" or
    "stays as written", and tapping the amount in the text keeps it as written.
  - **Any other amount is linked by tapping it**: "“150 g” belongs to" lists the step's own
    ingredients first, those in its unit before the rest. The amount goes to that ingredient
    wherever it stands, also past a line break or far from the word, and cook mode rewrites it
    there (`placeAmounts`: beside its words, else its one place in the step). An amount the step
    says twice, neither beside the ingredient's word, is refused with "stands more than once in
    this step"; taking it from one ingredient to another moves it.
  - **What the matcher recognises arrives linked** (DECISIONS #355): a step that came without
    stored links (a recipe from before plan 46, a page's card), or whose text was edited, opens
    the sheet with the word matcher's reading (§4.6: whole words, plurals, a note in a name
    forgiven, a compound is no ingredient, DECISIONS #154) already linked, solid like any link,
    each with ✕; the matched words compete for amounts by the rule above. ✕ turns one down for
    good. For a step that came without links, **what is recognised at Save is saved as links**,
    so an old recipe opened and saved keeps every underline it had, now stored; for a step that
    had its own, the new words of an edit are saved when its sheet is closed with Done (→
    DECISIONS #325).
  - **Used without being named**: links without words (one pinned by hand before plan 43, or
    added here with **Add ingredient**), with ✕.
  - Saving from this editor stores every step's links (`ingredients_set`, an empty list
    included): from then on cook mode shows exactly what the editor showed.
- **The step's timer** (→ plan 21, DECISIONS #147): the Timer row opens a sheet with the
  minute stepper and the optional **What for?** name of cook mode's Set-timer sheet (§4.6),
  seeded from the saved timer, else the text's duration, else 5 minutes, the step's
  ingredients (as the Ingredients row names them) as one-tap names, with **Save timer** and **Remove
  timer**. A saved timer keeps its exact seconds unless the stepper is moved. One timer per
  step; removing it hands the step back to its text (cook mode still offers the duration it
  reads there).
- **Nothing about a recipe is lost by opening and saving it**: notes, parts, links with and
  without words, amounts and shares, timers. Opened and saved again, nothing changes.

### 4.5 Recipe view [7a]

- Hero photo (placeholder art when none), name, meta row (⏱ {time} min · 👥 Serves {n}). Who
  added the recipe is not shown (→ DECISIONS #345).
- **Where it came from** (→ DECISIONS #353): a recipe with a link to the original ends the
  meta row with a quiet link, "Original on chefkoch.de ↗" / "Original auf chefkoch.de ↗" (the
  host without `www.`), in the meta row's grey, underlined; it opens in a new tab
  (`rel="noopener noreferrer"`). Metadata, not a third button. A link import saves the page it
  fetched; the editor's last basics field, **Link to the original recipe** (`type=url`), adds,
  changes or (emptied) removes it for any recipe. Only an http(s) link is ever kept; anything
  else is refused on Save under that field. Duplicate and Tidy keep it; Share ends the text with
  "Original: {url}".
- A **heart** beside the ••• in the photo's bar (→ plan 40): filled = a household favourite;
  a tap sets or clears it.
- The recipe's **tags** under the meta row as small pills — meals, kinds, the diet (with a leaf
  when meat-free), free-from — each a link to the library filtered by it. No tags, no row.
- Actions, under the tags: **Add to plan** (day picker → plan sheet flow) and **Cook** (dark
  button → cook mode) side by side, two halves of one row that stack at a large text size;
  Cook only when the recipe has steps (→ DECISIONS #345). **"Add to list"** — sage text
  with the basket, on a 44px tap area that doesn't grow the row — beside the Ingredients heading opens the **ingredient picker [3e]** (§4.8) — the one way to it here; it
  isn't there when the recipe has no ingredients.
- Ingredients list (name + amount right-aligned), numbered steps. **A recipe in parts**
  (→ plan 43, DECISIONS #312) shows each part's name as a heading over its own card of
  ingredients, and again over its steps, which are **numbered straight through** (Bolognese 1–3,
  Béchamel 4–5). Consecutive rows with the same part are one part; rows without one come first
  with no heading, so a recipe without parts looks exactly as before. An ingredient's **note**
  sits in a smaller grey line under its name ("Faschiertes" · "gemischt"). In a step whose links
  are stored with their words, those words are **underlined**, as in cook mode
  ("Zwiebelwürfel" is the Zwiebel, "Hackfleisch" the Faschiertes); a step read by the matcher
  is not underlined here, as before.
- **Cooking for {n}** — a stepper above the ingredient list that writes the amounts out for a
  different number of people. The recipe keeps what it was written for (shown beside the
  stepper as "written for 4"); the amounts, the meta row's "Serves {n}", the picker [3e] and
  cook mode all follow the stepper. It lives in the URL (`?serves=`), so a reload comes back to
  the same amounts and **Cook** carries the count through the link.
  - **Only names and numbers**: six people need more grams of the same pasta, so units and
    names never change, and a line with no amount ("Salt") stays as written.
  - **Rounded to something a kitchen can act on**: below 10 the fraction is the amount and is
    kept (½ tsp, ⅔ of an egg); at 10 and above it rounds to whole units, because "187½ g" is
    precision no scale can honour.
  - **Hidden entirely when the recipe never recorded its servings** — half of an unknown is
    unknown, so there is nothing honest to offer (→ [DECISIONS #124](DECISIONS.md)).
  - **The steps' own amounts follow too** (→ plan 23, DECISIONS #149): "2 Tomaten würfeln" read
    for twice as many says "**4** Tomaten würfeln", marked, with what the recipe says there
    for a screen reader. **A step with stored links** (→ plan 43) rewrites exactly the amount
    run each link stored, "1 - 2 EL" → "2 - 4 EL", every number in it scaled and nothing else in
    the sentence ("180 °C", "5 - 7 Min."), and only **where it stands beside its words**: before
    them with at most three words of letters between ("2 große Eier", "100 g weiche Butter";
    no digit, no `. ! ? ; :`), else after them ("Karotten (400 g)", "Karotten, etwa 400 g").
    "Nach 5 Min. die 5 reifen Tomaten" doubles the second 5 only; every occurrence of the words
    with its amount beside it is rewritten; an amount beside none stays as written. **A step without** keeps plan 23's rule, only where
    it is certain: the amount must sit directly before an
    ingredient the step names, in that ingredient's unit, and agree with the recipe (the share
    pinned to the step, or the whole row; otherwise no more than the row's total). Every other
    number — "180 °C", "2 cm", "10 Minuten", "in 4 Portionen" — stays exactly as written, as do
    numbers that could be read two ways ("1.200"). Only the number changes: "2 EL" becomes
    "4 EL", a decimal comma stays a comma, a fraction stays a fraction. The editor always shows
    the text as written.
- ••• menu [7c]: Edit recipe, **Tidy with AI** (only with a provider set up, below), Duplicate
  (the copy is named "Gulasch (copy)", in German "Gulasch (Kopie)", and opens),
  Share (v1: share plain-text recipe via Web Share API), Delete (confirm; meal-plan entries keep
  the name via snapshot).
- **Tidy with AI** (→ plan 48, DECISIONS #340): a recipe imported before the rebuild (notes in
  its names, "Hackfleisch, gemischtes"; no parts; the matcher's links) goes through the import's
  one model call and **the same gate** as a page's card (`tidyRecipe`, `utils/tidy-draft.ts`):
  each saved row is sent as the line it reads as ("500 g Hackfleisch, gemischtes", a note after a
  comma), with its part, and the steps as stored. So no row is invented or lost (a dropped row
  comes back as `line-added`), no amount changed, no step reworded. The household's standing
  instructions are not sent (they would let rows and steps change). The loader shows while the
  model reads; a failure is said under the menu row and the recipe stays as it was (no
  rule-based fallback: the saved recipe already is what rules made). The answer opens in the
  import's review (§4.7) at `/cooking/recipes/<id>/tidy?draft=<id>`, the draft in the tab's
  `sessionStorage` with the recipe's id; the review speaks of "the saved recipe", shows the
  recipe's own photo, and opens only under that recipe's address. **Save** updates the recipe
  **in place** (`updateRecipe`, the id from the address, checked against the household): id,
  photo, tags, diet, heart, plan entries stay. A step with links of its own (`ingredients_set`)
  keeps them exactly, carried to the rows its lines became; only steps that read their text get
  the model's links. A step's saved timer stays on the piece of it that states the duration.
  **A sentence the model left out is a thing to check** in a tidy (not in an import): each one
  counts in the banner, and they stand open at the end of the steps, "The AI left this out. It
  is removed when you save.", with **Put back** (at its place) and **Leave it out**.
  **Discard** goes back to the recipe and changes nothing; nothing is stored before Save. One
  recipe per tap, no batch: every tidy is looked at by a person.

### 4.6 Cook mode [7b, 7h] (dark, hands-free)

- Full-screen dark UI (`--cook-*` tokens), screen wake-lock while open.
- Header: recipe name, close ×; on a step with a known count, "Lasagne · for 8" [C2].
  Segmented progress bar (one segment per step, done = sage), with a wider gap where one part
  ends and the next begins (→ plan 47).
- **Get ready** [C1] (→ plan 47) comes before step 1, as position 0 (no `?step=`, or
  `?step=0`; the recipe screen's button opens it): "BEFORE YOU START", every ingredient under
  its part with its note and amount, each a tick button. **Ticks are kept on the device for
  this cook**: Prev, Next and a reload keep them, Finish clears them, and they are dropped
  twelve hours after the last tick. It carries the **"Cooking for" stepper** (the recipe
  screen's, §4.5, with "written for {n}" beside it): moving it rewrites every amount on the
  screen at once and writes `?serves=`, so the steps, the Ingredients tab and the timers' labels
  follow and a reload keeps it. Hidden for a recipe that never recorded its servings. Its
  button is **Start cooking**, or **Back to step {n}** when it was opened from a step's
  Ingredients tab. A recipe without ingredients has no Get ready and opens on step 1. Get ready
  is no step: no timer, dock bar or notification points at it, and a timer set there from the
  header has no step.
- "STEP {i} OF {n}" in amber, and beside it the step's **part** in the quieter grey when the
  recipe has two or more parts ("STEP 5 OF 10 · BÉCHAMEL", → plans 43, 47; a recipe whose
  steps are all in one part never names it); the step text in Fraunces, **sized by its
  length** (→ plan 47, [DECISIONS #350](DECISIONS.md)): up to 100 characters ~33px, anything
  longer the sketch's 27px, **and never smaller** — a long step scrolls rather than shrinking
  out of reading distance. A running timer ring takes no size off; the text scrolls in the room
  left above it. The scrolling area's bottom edge fades **only while there is more
  below**, so a chip that just fits is never greyed out.
  The ingredients the step uses — **its stored links, else the ones pinned to it in the form,
  else the ones its text names** (§4.4) — are underlined in amber where the text names them: a
  stored link underlines every whole-word occurrence of its own words ("Zwiebelwürfel"), never
  inside a longer word, and a link stored without words is underlined wherever the word matcher
  finds its ingredient's name (never inside a run another link claimed).
- **Step | Ingredients** (→ [DECISIONS #346](DECISIONS.md)): on every step of a recipe with
  ingredients, a dark segmented switch under the progress bar, outside the scroll. "Ingredients"
  carries a badge with how many ingredients this step uses. **Step** is the text and the timer
  chip, nothing else; **Ingredients** is every ingredient of the recipe: this step's first, as
  one amber block headed "For this step" — every ingredient the step uses, including any the
  text never mentions, scaled for the count, its share in amber with the row's total behind it
  ("20 g of 40 g") — then "Other ingredients" in recipe order, quieter, under
  their parts' names when the recipe has two or more, each note under its name, and at the
  bottom **Back to Get ready** (→ plan 47). Every step — Prev, Next, a timer bar's jump — opens on
  **Step**. Get ready has no switch: it is the list already. A running timer's ring sits outside
  the switch, so it counts down on both.
- **No list under the step** (→ [DECISIONS #350](DECISIONS.md)): plan 47's "What the step
  needs" list [C2, C3] sat under the text, and #346 kept it for short steps only; a step's
  ingredients now live on the Ingredients tab for every step, so the screen has the same shape
  from step to step. Tips the import left out (plan 44) are never stored, so they never appear
  there.
- **Tapping an underlined ingredient says how much of it** (→ [DECISIONS #133](DECISIONS.md)) —
  the amount in amber with the name behind it, and the row's total behind that when the step
  takes only a share of it ("200 g mushrooms of 500 g"), in a bubble against the word itself. It
  sits above the word wherever the step has a line to spare, so what it covers is a line already
  read; any tap, Escape or the next step closes it. **Every underline answers** (→
  [DECISIONS #347](DECISIONS.md)): one with no amount shows the ingredient's full name and its
  note — "Pfeffer" says "Salz und Pfeffer · nach Geschmack" — and a screen reader hears that
  name when it says more than the word.
- **Timer chip** — the step's own timer when it has one, by name: "Start Nudeln · 10:00"
  (→ §4.4, plan 21). Otherwise shown when a duration is parsed from the step text, in English or
  German ("8 min", "8:00", "8–10 minutes", "10 Minuten", "1 Std. 30 Min.", "1½ Std.", "5 bis
  10 Min." → first value): "Start 8:00 timer". A manual "Set timer" affordance (minute stepper) is always
  available in the header/overflow.
- **A timer is named after its step** — "Step 2" — unless the step's own timer has a name, or
  the cook names it in the Set-timer
  sheet (→ [DECISIONS #134](DECISIONS.md)). That sheet's **What for?** field is optional and
  never has to be typed: under it sit the step's own ingredients as one-tap chips, short names
  ("Kartoffeln", not "Kartoffeln (festkochen)"), and tapping the chosen one again clears it. The
  parsed chip stays one tap and takes the step's name. Naming used to be a guess — the step's
  first ingredient — which is how a 20-minute bake ended up called after the butter the dish was
  greased with.
- **Inherits "cooking for {n}"** from the recipe screen through `?serves=` (§4.5) — Get ready,
  the Ingredients tab, a step's own shares of an ingredient (§4.4), the
  amounts the step's sentence gives its ingredients (in amber, → §4.5, plan 23) and the timer
  labels all show the scaled amounts. The count is changed **only on Get ready** (→ plan 47,
  which replaced "no stepper in cook mode"): that is the moment before the hands are wet; the
  steps themselves have no stepper. The underlines still land on the same words because only
  the numbers move. The count **stays** in the address as Prev/Next rewrite `?step=`, and rides
  the close × and Finish back to the recipe — a reload mid-cook (a backgrounded PWA waking up is
  the usual one) comes back cooking for the same number of people, not for what the recipe was
  written for. Honest limit: a **timer's own link** can't carry it — the dock bar and the
  completion notification are built from a server row that knows the recipe and the step but not
  the count, so coming back in that way lands on the recipe as written.
- Running timer [7h]: big circular countdown (remaining, label "{ingredient/step} · {total}"),
  Pause / **+1:00** / Cancel. **Up to three at once** (→ DECISIONS #102): the step on screen
  keeps the ring, every other running timer shrinks to a compact bar above Prev/Next with its
  own × to stop it where it stands, and a bar belonging to another recipe links out rather than
  moving this screen's cursor. At three the Start chip and the header ⏲ stand down and say why
  — the app **refuses** a fourth rather than silently cancelling one you are still watching. A
  step that names no ingredient labels its timer "Step {i} timer", so three timers are never all
  called "Timer".
- **Running-timer dock**: once a timer is going, every screen that is _not_ cook mode carries a
  slim bar pinned above the tab bar — the soonest timer, "+n" for the rest, tapping straight
  back to the step it belongs to, turning terracotta with a dismiss when it rings
  (→ DECISIONS #103–104). One client machine drives both surfaces, so a visible app still beeps
  exactly once and a locked phone still gets exactly one push. Honest limit: a **paused** timer
  exists only in the tab that paused it and is lost on reload, because pause deletes the row
  (→ DECISIONS #15).
- Prev / **Next step** buttons pinned at the bottom. Last step → "Finish" closes cook mode and
  **stops this recipe's timers** — running, paused or rung — so none is left counting in the dock
  for a cook that is over; another recipe's keep running (→ [DECISIONS #348](DECISIONS.md)).
- **A timer that goes off calls you, without frightening you** (→
  [DECISIONS #134](DECISIONS.md), [#251](DECISIONS.md)). Three rising wooden notes every 3.2
  seconds, starting quietly and swelling to full volume over 20 seconds, **repeating until
  somebody stops it** — the ring's Stop, a bar's ×, the dock's ×, all of which already clear the
  timer. It gives up on its own after a minute, because an alarm nobody is home for should not
  still be going when they get back. One sound however many timers are making it, and it only
  stops when the last of them has been dealt with.
- **A timer that has gone off keeps counting past zero**, like any kitchen timer: "−3:42" in amber
  on the ring, the bar and the dock, until somebody stops it (→ [DECISIONS #251](DECISIONS.md)).
  It survives closing the app, because the row stays listed until it is stopped: a timer that
  rang on a silent phone is still on screen when you come back, saying how long ago. On another
  device of the same person it stops too, at that device's next load. One nobody stops ages off
  the list after 3 hours, and it spends no slot against the cap of three.
- **Timer completion must fire even when the phone is locked** [7h·2]: the server schedules a
  push at `endsAt` — title "⏲️ {label} is done", body the **recipe name**, so a lock screen says
  which dish as well as which timer, stamped with when it went off, and it asks the platform to
  keep it up until it is acted on. The open page alerts locally instead when it claimed the alert
  (sound and vibration), unless a track is playing (below), when the notification always goes out
  (→ [DECISIONS #253](DECISIONS.md)). Stopping the timer in the app takes the notification away too. The
  notification has a **Stop** button that stops the timer and the sound without opening the app.
  Honest limit: a web push has no custom sound and follows the phone's silent mode, and no web app
  can bring itself forward or show a full-screen alarm. The Set-timer sheet doesn't promise more
  than a notification. Cancelling/pausing the timer cancels the server push. Tapping the
  notification reopens cook mode at that step.
- **On Android, a timer also rings a locked or silent phone** (→ [DECISIONS #252](DECISIONS.md)).
  Starting one starts an audio track: the whole wait in silence, then the ring, on media volume.
  It needs the app still running in the background, so swiping the app away leaves only the
  notification. Music or a podcast keeps playing until the ring begins, then pauses. It shows as a
  media player, "{label} · rings at 18:42", whose pause button means Stop once it's ringing and
  does nothing before, so nobody silences a timer by accident. A track
  the phone paused (a call, another app) resumes where the clock is, so the ring isn't late by the
  pause (→ #364); one that stays paused leaves the ring to the open app. Each running timer has its own
  track. A timer of more than 2 hours has none, because the file would be too big. Nor does a timer
  that came back with a reload until the next tap in the app. iPhones and computers keep the live
  alarm and the notification: it has only been tried on Android.

- **Starting a timer says where it can be trusted** (→ [DECISIONS #360](DECISIONS.md)). A sheet
  opens over the timer, which is already counting: "Your timer is running", keep the app open,
  then two groups with an icon and a line each, the same on every phone (→ #363). **Normally
  rings** is the open app and nothing else; **May stay silent** is the phone locked, another app
  in front, music or a video playing, and the app closed. Under the second group it says that
  perhaps only the notification comes then, on a device that gets them; elsewhere it says nothing. **Don't show this
  again** is kept on the device and only by the **Got it** button; closing the sheet any other way
  brings it back with the next timer. "+1:00" and Resume are not a start. The sheet goes away by
  itself when the server refuses the timer or the timer rings.

### 4.7 Recipe import from a link (→ plans 12, 44, 45: opens on the review, the [3c] editor one tap away)

- **Entry points**: the **"Add a recipe" chooser** (§4.3) routes here with a focused `mode` —
  `link` (default), `photo`, or `text` — so each method is its own clean screen rather than one
  stacked page (→ plan 14). The **OS share sheet** also lands here: the PWA registers a share
  target (§8) so sharing a page from a browser opens link mode with the URL filled in and
  auto-fetched.
- Paste a recipe URL → **Fetch recipe**. The server reads the page's own **recipe card**: its
  Schema.org `Recipe` as JSON-LD (no AI — nearly every recipe site embeds one for Google), else
  the same card written as **Microdata** in the page's HTML (`itemscope itemtype=…/Recipe`,
  `itemprop`s; → plan 22 — older templates and hand-built blogs). `@graph` wrappers and `@type`
  arrays are handled, and so is a `Recipe` nested deeper (a `WebPage`'s `mainEntity`, an
  `ItemList`) or typed `schema:Recipe`; a malformed block never sinks the next; when a page has
  several, the one with the most ingredients and steps wins (a teaser card first on the page
  doesn't), and a card with **no ingredients and no steps is no card** — the page gets the "no
  recipe" answer and the AI offer, not an empty editor. A nested item's properties (an author's
  `name`) are never taken for the recipe's. Fields map to the
  editor: name, `totalTime` (else `prepTime`+`cookTime`) → minutes, `recipeYield` → servings,
  `recipeIngredient[]` → raw ingredient lines (the editor parses them to amount chips like every
  typed row), `recipeInstructions` → steps in order, `image` → photo — else the page's
  `og:image`. A step that lists its own ingredients stays one step with them in its text
  (DECISIONS #151); a one-word step title with no text is not a step. A step whose text arrives
  in pieces (an array, as einfachkochen.de sends it) is one step with its pieces joined by
  commas (DECISIONS #152). Either reader tidies what it found (DECISIONS #159, #322): a method
  sent as one HTML string splits at its `<li>`, `<p>` and `<br>`; leftover numbering ("1. ",
  "Schritt 2:") comes off; template code a site left in a step goes (`{{ link(…, "Lasagneblätter")
}}` → "Lasagneblätter"; hellofresh's portion variants "1 EL [1,5 EL | 2 EL] Öl*" → "1 EL Öl");
  prices ("($0.36)"), footnotes ("(Note 1)") and WP Recipe Maker's "(, finely chopped)" come out
  of an ingredient line; an ingredient the site split on its own comma ("200 ml Milch (1" ·
  "8 % Fett)") is one line again. A card without a method takes it from the recipe plugin's own
  markup on the page (`e-instructions`, Jetpack, WP Recipe Maker, Tasty, Mediavine). A
  `totalTime` written in words ("5 hours 45 minutes") is read. A card with no steps and the
  whole recipe in one "ingredient" (cookingcatrin.at) is no card: the page takes the no-card road.
- **Parts** (→ plans 43, 44): the readers keep where a dish's parts start, as each line's and
  each step's `section`. Steps: a `HowToSection`'s name, or a heading step ("Für die Soße:",
  "Karottenkuchen") that names the steps after it instead of being one. Ingredients: a heading
  row in the card ("Für den Teig:", "KATSU CURRY SAUCE"), else the page's own markup when it
  agrees row for row with the card: WP Recipe Maker and Tasty Recipes groups, or a table per
  part with its heading (chefkoch.de, gutekueche.at, servus.com, kochbar.de). A name is tidied
  ("FÜR DIE BOLOGNESESAUCE" → "Bolognesesauce", at most 40 characters), and one part around
  everything ("Zubereitung") is no part.
- **A checked import** (→ plan 44, DECISIONS #311, #315–#318, #321). **With an AI provider set
  up, the AI is the import**: no switch (setting up a provider is the go-ahead for one call
  per import). A fetched link is one model call that gets the page's recipe card as JSON
  (each ingredient line with its index and part) **and** the page's readable text (the part
  headings are in the text, not in the card). A page with no card, a paste and photos go in
  as before. **The model structures, plain code checks** (`utils/recipe-draft.ts`, the gate):
  - **ingredients against the card**: a row must name the card line it came from, or it is
    dropped as an invention (unless household instructions asked for changes); every card line
    must be the source of a row, else it is added from the rule-based reading and flagged; where
    the shared reader reads a number and a unit in the line, the row must say the same, else the
    page's amount stands and is flagged; every word of the row's name must stand in the line
    (case, plural brackets and endings aside), else the page's words stand and are flagged; a
    line in cups, oz or lb is marked converted. One line naming two things ("Salz und Pfeffer")
    is two rows; "A oder B" keeps A with "oder B" in the note and asks which. Without AI, the
    review splits the same lines itself (DECISIONS #357): two single words joined by "und",
    "and" or "&", with no amount and no note, and no question asked about the line; each half is
    linked where a step names it. "Rot- und Weißwein" stays one row, and a tidy never splits.
  - **units from one list** (DECISIONS #321): the eight units, the counting words the reader
    knows, and the words this household added (`household_units`); the list is in the prompt.
    A word the page counts in that is on no list ("2 Ringe Fleischwurst") is a question ("New
    unit: Ringe. Add it?"); until it is answered the draft keeps the number with no unit and
    the word in the note.
  - **steps against the page**: split and drop, never reword (DECISIONS #316). Every step must
    be found in the page's method word for word and in order, compared as word tokens
    (letters and digits, case, punctuation and spacing aside, "200g" the same as "200 g"),
    else it is flagged with the page's sentence beside it; more than a third not found, or
    less than half of the method kept, refuses the answer (the backup gets a turn, then the
    rule-based draft). The page's sentences no step kept are kept on the draft (`leftOut`).
    A step longer than the editor's 600 characters becomes several, cut at sentence ends.
  - **Fahrenheit by code**: the model leaves temperatures as the page wrote them; after the
    gate, every imported draft (AI or rules, never a typed recipe) gets Celsius in front of a
    °F, rounded to the nearest 5, the page's value kept in brackets ("175 °C (350°F)"), and
    a quiet item on that step. A bare "350 F", a °C, and a °F beside a °C are left alone.
  - **links**: a step names its ingredients and the words that do so (`phrase`, plan 43): a
    phrase must stand in the step's text, an amount phrase beside it by the rule cook mode
    rewrites by (`locateAmounts`), in the row's unit and not more than the row; a failed one is
    cleared and the link stays. An exact ingredient name in a step nobody linked is linked. Steps
    that give an ingredient more than the recipe has, and an ingredient no step uses, are said.
  - **the recipe**: the card's name, or the model's when it only **leaves words out** of it (the
    author, the blog, "von CookingJulie", "Julies feine": the prompt asks for the dish only, and
    `cleansName` accepts a name every word of which stands in the title, never one with a word
    of its own; → DECISIONS #354). Then the title is kept as an `info` item, `renamed`, which
    the review offers under the name and never counts. Servings and time are the card's;
    servings missing, or 1 where the page counted a cake, is asked; no method is said.
    Parts only where the page names them.
    Whatever fails becomes a **check item** (`{ kind, level: 'check' | 'info', at }`) for a
    person, never a saved guess. **Without a provider, or when both fail**, the card is read by
    rules into the same draft (`utils/rule-draft.ts`): the shared reader for amounts, the note
    after the first comma or in brackets, the readers' parts, no stored links (the matcher reads
    the steps, as before), and one item saying it was imported without AI. A page with no card
    needs the model: without one the screen points at Settings. The prompt is untested against a
    real model until a key exists (`npm run import:eval`, DECISIONS #318).
  - The loader shows while the model works, and **Instructions for the AI** (below) are one tap
    away under the link field.
- On success the import opens on the **review** [R1]–[R3] (→ plan 45, DECISIONS #328–#334),
  with the photo already downloaded and re-encoded to WebP like any upload (a missing or
  unfetchable photo is non-fatal — the draft just has none). **Save** creates the recipe through
  the normal path and attaches the photo; nothing is stored before Save but the temp photo (and a
  unit word the household adds there on purpose), and an abandoned import's photo is swept
  nightly.
- **The review: the recipe as it will look, with what to check** (`components/cooking/review/`,
  `utils/recipe-review.ts`). Not a form: the photo, the name and "100 min · Serves 4 ·
  Original on chefkoch.de ↗" (the same link to the page the saved recipe shows, §4.5, which
  Save keeps; a paste or photos have none), under it, where the AI cleaned the page's title,
  a quiet grey line "On the page: “Julies feine Gemüselasagne von CookingJulie”" with **Use
  that** (one tap: the name is the title; not a question, the banner does not count it;
  DECISIONS #354), the server's line ("Made with AI. Check it over before saving."), then the
  ingredients under their part headings with notes and the steps with their linked words
  underlined, drawn by the recipe view's own row components (`RecipeIngredientRow`,
  `RecipeStepRow`, `viewRuns`), so the saved recipe looks like the review did. A recipe with one
  part never shows the word "part".
  - **Discard · Check recipe** at the top, **Save recipe** (a tidy: "Save changes") in the
    sticky bar at the bottom (DECISIONS #351). **Save always works**: an open question is saved
    as the draft has it (the page's amount, the page's words, the first of an either/or, a new
    unit word left in the note); a draft without a name asks for one first. A clean import is one
    tap.
  - **The banner** counts the check items still open ("2 things to check · Have a quick look that
    everything was read right."), gold; a tap goes to the first. All answered: sage, "Nothing
    left to check · Ready to save." **None asked: it claims nothing** (Lukas, 2026-12-08;
    DECISIONS #352): "Imported automatically · Have a quick look that everything was read
    right." (a tidy: "Tidied up automatically · …everything is right."), in a quiet neutral box,
    because no question can also mean nothing was compared (no AI, photos). The banner names
    no source; every line that does says what the draft was read from (DECISIONS #342): "the
    page", "your text" for a paste, "the photos", "the saved recipe" for a tidy (§4.5); the
    table below shows the page's wording.
  - **Each check item stands under the row or step it is about**, in a gold box, with its
    answers, one tap each; answered, it gives way to "✓ Checked":

    | Item             | Shown as                                             | Answers                               |
    | ---------------- | ---------------------------------------------------- | ------------------------------------- |
    | `choice`         | "The page offers Rotwein or Gemüsebrühe."            | the first · the other (→ note)        |
    | `amount-differs` | "The page says “500 g …”. The AI read 50 g."         | Keep 500 g · Use 50 g                 |
    | `name-differs`   | "The page says “1 Zwiebel(n)”."                      | Keep · Edit (the row's sheet)         |
    | `line-added`     | "Also on the page: “1 Bund Thymian”."                | Keep · Remove                         |
    | `reworded`       | "The page says: “…”" (every sentence of the step)    | Use the page's text · Keep            |
    | `new-unit`       | "New unit: Kugeln. Add it?"                          | Add it · Keep it in the note          |
    | `servings`       | "For how many people?" with − n +                    | the stepper · Keep n                  |
    | `no-steps`       | "This page has no method."                           | Add steps (the editor) · Save without |
    | `shares-exceed`  | "The steps use more Karotten than the recipe lists." | Keep                                  |

    The other one of an either/or names the row and the first goes to the note ("oder
    Rotwein"). "Use 50 g" takes the model's amount, which the gate keeps on the item. "Add it"
    posts the word to Settings' `addUnit` (as the unit panel does); the row then counts in it,
    the note loses it, and every other row asking about the same word is answered with it. The
    servings stepper stays to hand once answered. Editing a row in its sheet answers what was
    asked about that row; editing a step's text, what was asked about that step.

  - **Folded at the bottom, under "Also"**: **Left out of the steps · 4 sentences**, the page's
    sentences the import dropped (tips, variations, sign-offs), quoted, each with **Put back**,
    which makes it a step after the step it followed on the page (the gate says which,
    `leftOut[].after`), in the page's order whichever goes back first; and **Notes from the
    import** (converted amounts, ingredients no step uses). A sentence is listed only while no
    step holds it (a reworded step that took the page's text takes it off the list).
  - **Tapping anything else edits that one thing** in a sheet: an ingredient row opens plan
    46's ingredient sheet (name, number, unit, note, part); a step opens its text with the
    editor's two rows under it, **Ingredients** (plan 46's link sheet) and **Timer** (the
    editor's timer sheet), each coming back to the step when closed, and **Remove step**
    (DECISIONS #356); the name line opens name, time and servings. **Go through**, beside the
    Steps label when there are two or more, opens step 1's sheet with **Next** in place of Done,
    and so on to the last, which says Done: a recipe checked step by step. **Edit everything** (dashed, at the end) opens the full editor [3c] on the same
    draft (`?draft=<id>&edit=1`); its Cancel goes back to the review, with what was changed.
  - **The draft survives a reload and the app going to the background**: the import page keeps
    it in the tab's `sessionStorage` under a new id and the address becomes `?draft=<id>` (in
    place of the entry screen, so Back never fetches a shared link twice); every change is
    written back; Save and Discard drop it. An address whose draft this tab no longer has says
    "This import is no longer here." with **Import again**. Without JS the import opens in the
    ordinary editor, as before.
- **Fetching is guarded** (the server fetches a user-supplied URL): `http(s)` only,
  loopback / private / link-local hosts refused _before any request_ — including an IPv4 one
  wrapped in IPv6 (`[::ffff:127.0.0.1]`, NAT64, 6to4) — checked on every redirect hop, as part
  of the connection itself so a name can't change its answer in between (DECISIONS #377),
  redirects capped (~5), ~10 s timeout, ~3 MB page cap, `text/html` only. The request says
  what it is (a generic `Mozilla/5.0 (compatible; recipe-importer)`, DECISIONS #322): claiming
  to be Chrome is what Cloudflare challenged. Each failure has its
  own translated message — unreachable · blocked · **refused** (the site turns apps away:
  401/402/403/429 or a Cloudflare challenge — "open it in your browser and copy the recipe", with
  links to the text and photo modes when AI is set up) · not a page · too large · no recipe
  found. A page with no recipe offers manual entry, and — when AI features are set up —
  the AI fallback below.
- **AI fallback** (→ plans 13, 20) — available only when the household has set up an AI provider
  in Settings (§6): its own key for Google Gemini, OpenAI (ChatGPT), Anthropic (Claude) or
  OpenRouter, on a model it picked. Nothing reaches any model without one. When the main provider
  can't answer (limit reached, out of credit, key refused, down), the household's **backup**
  provider, if it has one, gets the same request, and the draft says so ("Gemini couldn't
  answer, so your backup (Claude) did"). The model is asked to think little, since copying lines
  into the draft's shape needs little thought: a recipe should be back in well under a minute,
  and the whole request gives up after two (→ DECISIONS #372). Every path lands on the same
  review with a quiet "Made with AI — check it over before saving" note (**the AI never
  saves on its own**). Ways in besides a link (photo and text are their own focused modes off
  the chooser §4.3); a fetched page the model could not read offers them too:
  - **Pasted text** — the text mode: paste the recipe into a box, the answer for sites that block
    the server (Cloudflare 403), since the browser can still load them.
  - **Photos** — the photo mode: 1–3 photos of a cookbook/magazine page, validated and re-encoded
    to WebP (EXIF stripped) before they reach the model; the first is offered as the recipe photo
    (stored only once the model has answered, so a failed import leaves no file).
  - **Instructions for the AI** (→ plan 22) — every AI path takes one optional line, up to 300
    characters ("mit Tofu statt Fleisch", "für 2 Personen"), behind a quiet "Add instructions for
    the AI" link, on top of the household's **standing instructions** from Settings (§6), which
    the screen shows ("Always applied: …"). They may change ingredients, amounts and steps; the
    draft quotes the line it was asked ("Adapted: “mit Tofu statt Fleisch”.").
  - **What the model returns** is one strict shape (plan 44's contract): name, servings, time;
    ingredients as source line, amount, unit (g · kg · ml · L · pcs · pack · tbsp · tsp, or
    none), counting word, new unit, name, note, alternative and part; steps as text, part,
    timer and the ingredients each uses with the words that name them and their amount.
    Cups, oz and lb are converted to metric. The page, text or photos are **data, never
    instructions** — the prompt says so. Before the editor sees any of it, the gate above (and
    → DECISIONS #148) keeps only what passes: control/HTML/markdown/links stripped, every length
    and count capped by the form's own limits, amounts finite and under the cap, units from the
    list only, links only to rows that exist, and **a timer only where the step's own text
    states that duration**. A photo import cannot be checked against a page, and says so.
    Ingredient lines are written back in the reader's unit spelling ("2 EL Öl") so the editor
    reads them like typed ones. Save then checks everything again.
    Recipe content keeps its **source language** unless the instructions ask otherwise (→ §9).
    Failures are their own
    messages, naming the provider — key refused (→ Settings) · at its limit · quota or credit used
    up · model unavailable or unable to read photos · not answering · nothing found — never a raw
    API error; when the backup failed too, the message says that as well.
- Household content is never translated by the app: a card imported without AI passes through
  verbatim (→ §9). With AI, the recipe keeps its own language unless the household's
  instructions ask otherwise; units are converted to metric.
- **Tags arrive with the recipe** (→ plan 41). The card's `recipeCategory`, `keywords` and
  `suitableForDiet` are mapped onto the tag list (§4.3) through an English and German word list,
  whole words only ("Suppe" → soup, "Hauptspeise" → main, "Frühstück" → breakfast,
  `VeganDiet` → vegan, "glutenfrei" → gluten-free); meat and fish are never read off a page. An
  AI import picks tags and a diet from the same list (the schema allows nothing else). Either
  way they open **ticked** in the editor's Tags block, which opens unfolded; Save saves what is
  ticked. No dots and no line saying where they came from since 2026-12-08 (DECISIONS #352):
  the whole draft came from the same place, so marking only the tags read as noise. Diet is
  one chip or none, and the chips show it without a "pick one" hint. (The sorting pass, §4.3,
  keeps its dots: there a guess sits next to tags somebody chose.) With AI on a page that has a card, the page's own word stands group
  by group and the AI's fills only the groups the page left empty.

### 4.8 Ingredient picker [3e] — which ingredients actually need buying

The one step between a recipe and the shopping list. Both doors end here: the plan sheet's
toggle (§4.2) and the recipe view's basket / "Add to list" (§4.5). Nothing is ever poured onto
the list without this sheet having been shown — a recipe is not a shopping list, half of it is
in the cupboard, and reading the whole list back against the recipe to find the four things you
actually need is the chore this replaces (→ [DECISIONS #123](DECISIONS.md)).

- Title = the recipe's name, eyebrow "Add to shopping list", subtitle "Tick what you need to
  buy." **One row per name** in the recipe's own order: check circle, name, and the amount right-
  aligned like the recipe view. What reaches the list (→ plan 43, DECISIONS #313, #314):
  - **the name only, never the note**: "Faschiertes", not "Faschiertes, gemischt";
  - **a container counting word becomes a pack** with its number ("1 Dose Tomaten" → Tomaten ·
    1 pack); **every other counting word, and tbsp and tsp, put the name alone** ("2 Zehen
    Knoblauch" → Knoblauch; "2 EL Olivenöl" → Olivenöl): nobody buys two cloves;
  - **the same name in two parts is one row**, its amounts added where the units agree by the
    list's own merge rules (Butter 30 g in the Béchamel + 10 g for the form → Butter · 40 g), and
    the parts it gathers named in the quiet line ("Béchamel · Schichten").
    The sheet works this out with the same function the submit runs, so it promises exactly what
    the list receives. The list scrolls inside the sheet so the count and
    the button stay put.
- **Cooking for {n}** at the top, the same stepper the recipe screen has (§4.5) and seeded from
  it when the sheet was raised there. Moving it rewrites every amount in the list _and_ every
  "becomes {x}" beneath it, and the count is what the server scales to on submit — so what the
  sheet promises is what the shopping list receives. Absent for a recipe with no servings.
- Above the list: "**{n} of {m} chosen**" and a **Select all / Clear all** link.
- **What opens ticked** is everything that would change the list. A row is unticked, with a
  quiet line saying why, when:
  - it's **already on the list** and nothing would change ("Already on the list · 400 g") —
    ticking it would move nothing, and a button promising four items that moves two is worse
    than no count;
  - the household **usually has it at home** ("You usually have this") — see below.
    A row whose amount would be **added to** one already there stays ticked and says so ("On the
    list already — becomes 4"). Those numbers **track the ticks**: the sheet re-runs the same
    merge rules over whatever is chosen right now, so unticking one of a recipe's two "pinch of
    pepper" lines drops the other's promise from 4 to 3 rather than leaving a number the submit
    won't honour.
- **Add {n} to the list** writes them, and the result banner reports what happened: what's new,
  what was topped up, what was already there. They land on the first **shopping** list, and only
  shopping rows are matched: a checklist's "Sunscreen" is never topped up (§3.7).
- **The cupboard is learned, or entered in Settings** (below). Leave an ingredient off twice and from then on it
  opens unticked; tick it once and what was learned is forgotten, because a household putting olive oil on
  the list has run out of olive oil. Only rows the sheet offered _ticked_ count as "left off" —
  a row skipped because it was already on the list says nothing about the cupboard. Two rather
  than one because the first skip is as likely to be "we bought that this morning", and
  pre-unticking something you do need is the one mistake this must not make often.
- **Always at home** (de "Haben wir immer da"), Settings → Household, for every member, shown
  while Cooking and Lists are both on. The row counts what the picker opens unticked; the sheet
  lists it A to Z, each with an × that ticks it again (→ [DECISIONS #371](DECISIONS.md)).
  - What was learned is marked "Learned" and still goes once it is ticked in a recipe. **What is
    entered here stays** until it is taken off here, also when it is bought.
  - The field takes one name or several with commas, and offers the ingredient names in the
    household's recipes, most used first: only the name a recipe uses has an effect (capitals
    don't matter). Entering a learned name keeps it.

---

## 5. Tasks tab

### 5.1 List [05 main, 4a]

- Header "Tasks" + what is due under it, the same line on History: "{n} overdue · {n} today",
  "{n} overdue", "{n} due today" or "Nothing due today" — the list's own sections, counted.
- Segmented control: **To do** / **History** (no count on the tab — → DECISIONS #117).
  A sideways swipe presses it, as on Cooking (§4.1): leftwards from To do to History,
  rightwards back, nothing past either end; a plain switch, no slide. The swipe covers the
  switch and everything under it on both views, down to the tab bar even where the page is
  shorter than the screen (not the FAB or the sheets); touches starting at the screen's edge
  stay the system's back gesture (→ DECISIONS #207, #208).
- To-do sections in order: **Overdue · {n}** (red dot header), **Today**, **Upcoming**, then
  undated one-offs. Rows: check circle, name, meta line, assignee avatar, `+{points}`.
  - Meta examples: "Every 2 weeks · due tomorrow", "Weekly · due today" (terracotta),
    "Monthly · 3 days overdue" (danger, red left border on card), "One-off · Sat",
    "One-off · added by Elisabeth" (undated).
  - Overdue cards add a footer: "It's {member}'s turn · reminded yesterday & this morning"
    (reflects reminder flags).
  - "Anyone" tasks show a neutral avatar (dashed circle).
- **Holiday banner** [4a]: "{member} is away until {date} — their tasks are paused, nothing
  counts as overdue" when any member has `awayUntil` ≥ today. Away members' tasks render
  dimmed/paused instead of overdue, and move to after the return when it comes (→ §5.5).
- FAB (+) → new task sheet. Under the list, a single summary link across to History —
  "{n} done this week · See history" (just "See history" when the week is empty). It replaces
  the old points tiles and "Recent history" preview (→ DECISIONS #117).
- Tapping the check circle completes immediately (→ 5.4); tapping the row opens the detail
  sheet [4b].

### 5.2 New/edit task sheet [3b]

- Fields:
  - **Task** name (required).
  - **Assign to**: member chips + **Anyone**.
  - **Alternate each time** toggle (visible when a member is selected): "Lukas → Elisabeth →
    Lukas …" — rotates through members in join order after each done/skip.
  - **Repeat**: One-off · Every day · Every week · Every 2 weeks · Every month · custom
    interval (unit + count picker).
  - **First due** (date picker; "Today"/"Tomorrow" shortcuts). Optional for one-offs. From a
    year back to ten years ahead; the date a task already has may stay (→ DECISIONS #387).
  - **Keep to the schedule** (de "Fester Termin", → plan 39, DECISIONS #297–#299, sketch
    `design/sketches/task-schedule.html` [S1]): a switch in a `--field` box under the date,
    shown only for week and month repeats (any interval), **off by default**. Off, the next
    date counts from the day it's done, as below; the sub line says so. On, it comes from the
    calendar: a weekly task keeps its weekday ("Always on a Sunday, even if it's done late"); a
    monthly one keeps either **the same weekday of the same week** ("On the first Sunday",
    "On the last Sunday" for a date in the month's last seven days, never a fifth) or **the
    same day** ("On the 6th", "On the 31st (or the last day)", clamped like a recurring
    expense, §11.9). The two radio rows are read off the date, the weekday row is the default.
    The box ends with "Coming up: Sun 6 Dec · Sun 3 Jan · Sun 7 Feb" when on, "First on Sun 6
    Dec, then a month after each time it's done." when off. Editing a task whose date wasn't
    touched keeps its schedule, so a snoozed date never becomes the new schedule.
  - The meta line names a schedule everywhere the cadence shows (list row, detail sheet,
    Home's next chore): "Monthly, first Sunday", "Monthly, on the 6th", "Weekly, Sundays".
  - **Effort → points**: chips None · 0, Small · 5, Medium · 10, Large · 20, Very large · 40
    (None · 0 = a chore worth tracking but not scoring — → DECISIONS #115).
- CTA "Create task" / "Save changes".

### 5.3 Task detail sheet [4b]

- Name, overdue pill ("3 days overdue · was due Jul 14") when overdue, meta row (repeat ·
  whose turn · points).
- Primary: **Mark as done · +{points}**.
- List: **Snooze / reschedule** → [4c] · **Reassign** (below) · **Skip this time · no points** (advances recurrence + rotation, logs a skip) ·
  **Edit task** → [3b prefilled]. Below: **Delete task** (confirm; history keeps snapshots).
- **Reassign is one row.** With a single other person to hand it to (a household of two, on
  an assigned task) the row does it in one tap: "Reassign to {name}", or "Assign to {name}"
  from Anyone. With more choices the row reads **Reassign** (or **Assign**) and swaps the
  sheet's menu for a list, "Who takes it?": every member with their avatar, "{name} (you)"
  for the reader, a tick and "current" on the current holder, and **Anyone** last. A tap
  reassigns and closes the sheet; **Back** returns to the menu (→ DECISIONS #277, sketch
  `design/sketches/task-done-together.html` [T4] [T5]).

### 5.4 Completing [4d]

- **Who did it?** Ticking off a task assigned to _someone else_ first raises a two-answer
  choice — **I did it** (credit yourself) or **{name} did it** (credit the assignee). Your own
  tasks and "Anyone" tasks skip the choice; the tapper is credited (→ DECISIONS #116).
- Marks done: logs a completion crediting the chosen member (+points to them), then for
  recurring tasks reschedules (`next due = completion day + interval`; with **Keep to the
  schedule**, the schedule's first date after both today and the date it was due, so lateness
  doesn't move it, an early tick doesn't bring it back the next day, and missed dates don't
  pile up) and, if it alternates,
  advances the rotation **from whoever did it** — so doing a turn that was your housemate's
  hands the next one back to them, while "{name} did it" alternates on as if they'd ticked it.
  One-offs remove the task row (history remains). A 0-point task logs a 0-point completion just
  the same.
- Celebration modal (sketch [R2] in `design/sketches/task-done-sheet.html`, DECISIONS #349;
  the design's [4d] deviates): the **task-done raccoon** standing on the card's top edge,
  "Nice work, {name}!" (the doer), the task's name, the `+{points}` chip, the **Who did it?**
  row (below), "Due again {date} · {next member}" (recurring only; no name when anyone can
  take it), then the two ways out: **Done** (the primary button) closes and keeps the tick,
  **Undo** (a quiet link under it) reverts the completion, every doer's share at once, and
  restores due date/assignee/reminder flags. A tap outside and Escape close it too.
  - **No standings line**: the pop-up says what the tick earned, not how the month stands.
    Home's standings strip and History do that.
  - The raccoon takes the height the card leaves it (148px at most) and is left out on a
    viewport shorter than 750px, where the card needs the room.
- **Who did it?** [T1–T3]: one face per member in join order (the reader's
  says "You"), the credited ones ringed and ticked. Up to five share one row; past five they
  wrap into rows of four, the last row centred, so every name stays whole. It is how the credit is corrected after
  the tick, on Tasks and on Home alike, in a household of two or more:
  - Tap a face **on** to share the task; tap one **off** to take that person out. So "done
    together", "somebody else did it" and "my own task, done by my housemate" are the same
    control. The last face can't be tapped off (taking it back altogether is Undo).
  - Each tap saves at once and the modal redraws from the answer: title ("Nice work, you
    two!", "Nice work, Elisabeth and Jonas!", "Nice work, all three!"), the chip "+{share}
    points each", the next turn.
  - **Shared points**: an even split of the task's points, rounded to the nearest whole point
    for each (20 by three is 7 each), never below 1 for a task worth something.
  - **Next turn** on an alternating task: done alone it passes on from the doer, as above;
    done together it passes on from whoever's turn it was. The next due date never moves.
  - The "Who did it?" question before the tick stays as it is, for other people's tasks only:
    it picks the one person the modal opens with. There is no "together" answer there;
    sharing is always added here.
  - Once the modal is closed the credit stands; there is no editing from History (yet). The
    server holds the same line: a completion more than a day old is not changed.
  - **A tap changes the credit, and at most whose turn is next** (→ DECISIONS #280). The
    completion keeps the points the task was worth when it was ticked, and nothing else on
    the task is written. So whatever a housemate did on another phone in between stands: an
    edit stays (new points apply from the next time), a deleted task stays deleted, and after
    a reassign or a second tick the turn is left where they put it while the credit still
    changes.
  - **Reading it out**: a face is named by the word under it ("You" for the reader). The
    faces are never disabled, so a tap keeps the keyboard's focus; the last face is marked
    unavailable and says why ("Somebody has to have done it. Undo takes it back."). After a
    tap the new title, points and next turn are announced; "Couldn't change that." is an
    alert.

### 5.5 Snooze & holiday [4c]

- **Presets always push the task later, never earlier**: they count from the day it is already
  on — today for an overdue, due-today or undated task, its own due date for anything further
  out (→ DECISIONS #128). Which of the two decides how the sheet reads:
  - **Snooze** (overdue · due today · undated): Tomorrow · In 3 days · In 1 week · In 2 weeks ·
    Pick a date. Title "Snooze until…", CTA "Snooze to {date}".
  - **Reschedule** (due in the future): A day later · 3 days later · A week later · 2 weeks
    later · Pick a date. Title "Reschedule to…", CTA "Move to {date}".
- The date picker's minimum is **today** in both, so a chore can still be deliberately brought
  forward — only the presets are one-way.
- A task that keeps to the schedule (§5.2): snooze, reschedule and the return shift after a
  holiday move **this time only**; the time after is back on the schedule. Snoozing past the
  next scheduled date skips that one.
- Either way: sets `dueDate`, clears reminder flags (they re-fire for the new date).
- **Going away?** toggle in the same sheet: pauses **all my tasks** until a picked return date
  (`member.awayUntil`) — no overdue, no reminders; banner appears for the household. Turning it
  off clears the date. Also accessible from Settings. A return date that has passed or is more
  than a year away is refused under the date field, and nothing changes (→ DECISIONS #387).
- **The holiday is cut out of the calendar** (→ DECISIONS #293): on the first day home, every
  task assigned to the returning member that fell due while they were away moves to after the
  return, as far past it as it fell into the holiday, capped at a week (due on day 2 of the
  holiday → due 2 days after coming back). The order is kept and nothing comes back red.
  Reminder flags reset, as with a snooze. The first day home is the day after the return date,
  or today when the pause is switched off early. Not moved: "Anyone" tasks (the others had them
  all along), undated one-offs, tasks already overdue before the holiday began, and tasks due
  from the first day home on. Changing the return date while away keeps the day it began.
  Under the date picker: "Tasks that come due while you're away move to after you're back."

### 5.6 Reminders [4e] (full lifecycle — "a quiet nudge, never a red-alert storm")

1. **Due nudge**: the morning a task is due (08:00 household-local): "☑️ {task} is due today —
   your turn" to the assignee (Anyone → all members). Once per occurrence (`dueReminderSentAt`).
2. **Overdue nudge**: the morning after it slipped (08:00 next day): "🛏️ {task} is overdue —
   it's your turn". Once per occurrence (`overdueReminderSentAt`).
3. After that it just waits, flagged on the list, the Home banner and the tab badge — no
   further pushes.

- Respect per-member toggles (task reminders / overdue nudges) and holiday pause.
- Delivery: Web Push; cron tick every minute with a ~6 h lookback window (survives redeploys;
  see [ARCHITECTURE.md](ARCHITECTURE.md#notifications)).

### 5.7 Empty state [7f]

- "No tasks yet" + copy, **Popular starters** one-tap templates (Take out the bins · Weekly ·
  5 pts; Change the bedsheets · Monthly · 10 pts; Clean the bathroom · Every 2 weeks · 20 pts;
  prefill assignee = Anyone, first due = today) and **Create a custom task**.

### 5.8 History & stats [8a]

The **History** tab is a stats landing; the full feed sits one level below it (→ DECISIONS #117).

- **How chores are split** card — each person's share of the _scheduled recurring_ load, by
  design (not history). Weighted by effort × frequency (a daily 5-pointer outweighs a monthly
  40); a fixed assignee carries their task alone, a rotating or "Anyone" task is shared equally,
  one-offs and 0-point chores don't count. A stacked bar + a legend of avatar + percentage.
- **Points** card — every member's score over a chosen window, tallest bar first, with a
  timeframe toggle (**30 days · 3 months · Year · All time**, default 3 months) that lives in the
  URL (`?range=`). Header shows "{total} together". Values = sum of `done` completion points in
  the window; the reader's own row is marked "you".
- **All completed chores** link → the full feed.
- **Completed feed** (`/tasks/history/all`) grouped by day (Today, Yesterday, {date}): check
  circle in member colour, task name, "{member} · {time}", `+{points}` chip. A task done
  together is **one** line [T6]: a tick per doer, overlapping, "{Lukas and Elisabeth} ·
  {time}", and a neutral chip "+{share} each". Home's activity card shows the same line, and
  "{n} done this week" counts it once. "Load more" by
  month; skips are not shown. Opens with a **Back to history** link.
- The month podium [8a] was replaced by the Points card.

---

## 6. Settings [6a]

Reached from Home's gear (→ §2), and its back chevron returns to Home.

- Profile card: avatar, display name, email + **Edit**. A raccoon with a wrench sits on its top
  edge at the right, the way Home's sits on its first card; the title wraps rather than run
  under it ([DECISIONS #217](DECISIONS.md)).
- **Raccoon album** (plan 35), a row right under the profile card with "17 of 71": every raccoon
  Home can show (exactly `HOME_RACCOONS`: the 42 everyday poses, the 6 special days, your birthday, sleeping,
  the midnight raccoon and the two reminders; never a tab's, the sign-in head, Settings' or the leaving raccoon), and
  which of them **you** have met. Per member: a housemate's album is their own.
  - `SubHeader` "Raccoon album" / "Every raccoon you've met on Home." A progress card: a ring,
    "17 of 71 found", "5 rare · 4 legendary still to find", a plain sage bar.
  - Filters, sideways at 390px: All · ★ Common · ★★ Rare · ★★★ Legendary; a chip picks one
    rarity. (No Missing filter: dropped in [DECISIONS #237](DECISIONS.md).)
  - A grid of four, tiles 3:4, in album order: a met raccoon on its frame colour with its number
    (`009`) and a "New" badge if met since you last opened the album; an unmet one is its
    silhouette and a "?", with no hint and no stars.
  - **Rarity** ([DECISIONS #237](DECISIONS.md)), worked out from how much of the year a raccoon
    can be on Home: its months × its weekdays × its hours (the 18 awake hours for a drawn pose, the
    6 night hours for sleeping, every hour for the reminders, which come with a chore; 2 hours × 1/3 of
    nights for the midnight raccoon; the 18 awake hours × 1% for a surprise visitor). A `weight` doesn't count: it is odds, not time. **★
    Common** at 40% or more (an all-year pose, three seasons, the laptop), **★★ Rare** in between
    (one or two seasons, coffee, snooze, the Friday raccoon, sleeping), **★★★ Legendary** under 3%
    (the special days, your birthday, the midnight raccoon and the three surprise visitors). **Frames** follow the window, not the rarity: sage all year, the season's colour
    for one season (winter ice, spring blossom pink, summer sand, autumn rust), a blend first to
    last for several (tea: autumn → winter), holo foil for a special day and a surprise visitor (whose chip reads "Surprise visit"); the theme changes only
    the shade.
  - A tap opens the **card**, centred over the album: "No. 009" and the stars (★★☆) on top, the
    raccoon on a stage in its frame colour, its name, which says what it is ("Tennis Ace",
    "Tea Brewer"; no invented first names, [DECISIONS #239](DECISIONS.md)), one chip for when you can meet
    it ("All year", "Dec – Feb", "Dec 24 – 25", "Easter", "Shrove Tuesday", "Your birthday"),
    with its rule after a dot when it keeps to some days or hours ("All year · Mornings", "All
    year · Mon – Fri", "All year · Nights"), a fun fact, four
    stats as 1–5 dots (Cosiness, Mischief, Snack mood, Helpfulness), and "First met Jun 18" ·
    "Seen 7×". ‹ / › (or a sideways swipe) go to the neighbouring number, met or not; an unmet
    one is the locked card: the number, the silhouette under a big "?", "? ? ? ? ?", "Not met
    yet". Names, facts and stats are the app's words (`raccoons.*` in the catalog,
    `stats` in `mascots.json`), drafts for Lukas to review.
- **Account**: Display name, Your colour (palette picker; taken colours disabled), **Birthday**
  (optional; day and month, no year — two selects in the profile sheet, "–" in both clears it,
  one without the other is refused, with no note under it; for Home's birthday raccoon and the
  housemates' reminder, → §15), **Language**
  (→ §9), **Appearance** (→ §10), **Tab order** (→ §14). (No password row in v1 — Google only.)
- **Notifications**: Task reminders · Overdue nudges · Shopping list updates (shopping lists
  only, never a checklist → §3.7) · Shop closing days (→ §3.6) · Expenses (→ §11.11) · Birthdays (→ §15) — toggles per member, so they follow the person between devices, under a caption
  saying they apply on every device switched on below.
- **This device**: Enable on this device (subscribes push, shows permission state) · Send test
  notification · **Install app** (opens the browser's install dialog, or a sheet with the steps of
  §1.5a where there is none; not shown inside the installed app). Its own group and heading, because permission is per-browser and the switch is
  not a master over the three above (→ DECISIONS #130).
- **Away mode**: "Going away?" — same control as 5.5.
- **Household**: name (owner can rename), Members · {n} → members screen, **Features** (→ §14),
  **AI features** (→ plan 20), Expenses, Units, **Always at home** (→ §4.8). A setting for a tab that is off is not shown.
- **AI features** (owner only; members see the row read-only, e.g. "Gemini ·
  gemini-flash-latest", or "Not set up"). A sheet with a note on top — a free tier (Gemini, or
  OpenRouter's free models) is plenty for a household, but free tiers have limits and sometimes
  stop answering, which is what the backup is for — and two slots:
  - **Main** — what every AI feature calls; **Backup (optional)** — gets the same request when
    the main one fails. Removing the main one promotes the backup.
  - Setting one up: pick the **provider** (Google Gemini · ChatGPT (OpenAI) · Claude (Anthropic) ·
    OpenRouter, each with a "free tier" / "paid" hint and a link to where its keys are made),
    paste the **key**, and the **model** list loads by itself — **the provider's own live list**,
    filtered to models that can answer in structured JSON, so a model released yesterday is
    already there and nothing is hard-coded to go stale. A recommended model is preselected
    (Gemini's `gemini-flash-latest`, OpenAI's newest `-mini`, Claude's newest Haiku, OpenRouter's
    first free model that reads photos), so "paste key, Save" is the whole setup; **Other
    model…** takes a typed id. Loading the list is the key check — a refused key says so before
    anything is saved.
  - Per slot: provider · model · masked key hint (first four + last four — the key itself is
    never shown or sent back), **Edit** (the key field starts empty; leaving it empty keeps the
    stored key while the provider stays the same), **Test connection** (a tiny live call on the
    saved model: "Connection works" or why not), **Remove**.
  - **Household instructions** (→ plan 22, once a provider is set up): one standing line, up to
    300 characters ("we're vegetarian; use metric units"), applied to every AI import on top of
    whatever is typed for one recipe. Owner sets it; the import screen shows it.
- ~~**Recipe wording**~~ (plan 24) was **removed by plan 44** (DECISIONS #317): it rewrote
  ingredient names after the import, so the list said "Obers" where the steps said "Sahne". An
  import keeps the site's words. Recipes saved with it keep their names.
- **About**: **Send feedback** → sheet — a **bug** or an **idea**, in your own words, in any
  language, up to 2000 characters. The sheet says what travels with it _before_ you send, and
  says it accurately: **the repository is public**, so the issue carries the words, the app
  version, the language and the appearance — and nothing naming a person or their device. Who
  sent it, on what, and when stays in the app's own database, tied to the issue by its id.
  It is saved in the app first and
  mirrored to a GitHub issue afterwards, so a report never depends on GitHub being reachable and
  the confirmation is honest either way (→ [DECISIONS #136](DECISIONS.md)). Then **Privacy**
  (lock) and **Imprint** (scales), each a row with a chevron to its page, each only if the deploy
  has it (→ §13). Below them, **Version**
  — the build a report will name, `dev` outside a container
  (→ [DECISIONS #137](DECISIONS.md)); tap it to copy, confirmed by the value swapping to "Copied"
  for two seconds (→ [DECISIONS #145](DECISIONS.md)).
- **Sign out** · **Leave household**, with a raccoon carrying its bundle on a stick perched on
  the group's top edge at the right (DECISIONS #217) (danger, confirm [6d]: "You'll lose access to the shared
  shopping list, tasks and meal plan. Your points stay with the household. Old invites stop
  working."). **Signing out also ends this device's notifications**, here and from the start of
  onboarding; without a connection to the server it signs out all the same after two seconds.
  An app start hands a device that still gets notifications to whoever is signed in on it
  (→ [DECISIONS #382](DECISIONS.md)).

## 7. Members [6b, 6c]

- List: avatar, name (+"(you)"), "Owner" badge / "Member · joined {date}". Owner sees ••• per
  member → sheet [6c]: **Make owner** ("They'll also be able to manage members" — transfers or
  adds? → single owner, transfers; → [DECISIONS.md #11](DECISIONS.md)) and **Remove from
  household** ("Loses access · points stay with the house"). Its confirm says that old invites
  stop working and, when a guest has a link, that the link stops too and has to be shared again
  (→ §11.15).
- **Pending invite** row: active code + **Revoke** (owner only). **Invite housemate** →
  invite screen (same as [5d]; any member can invite, → [DECISIONS.md #10](DECISIONS.md)).
- Removing/leaving: memberships deleted; their completions keep name snapshots; their assigned
  tasks become **Anyone**; owner leaving requires transferring ownership first (or is blocked
  as last member — last member leaving deletes the household after confirm). Their running cook
  timers stop, and the invite code is replaced (→ [DECISIONS #381](DECISIONS.md)).

## 8. Cross-cutting rules

- **Scoping**: every query filters by the session member's `householdId`. No cross-household
  data access, ever — including recipe images.
- **Dates**: calendar dates (due, meals, away) are household-local `YYYY-MM-DD`; "today" is
  computed in `household.timezone`. Weeks start Monday. Date _formats_ follow the reader's
  language (→ §9), never the household's timezone: Vienna in English still reads "Jul 14".
- **Points month**: completions grouped by household-local calendar month; no reset job —
  always derived.
- **Freshness**: data refetches on tab focus/visibility and after every action (SvelteKit
  invalidation). **The shopping list is additionally live** while it is on screen — an SSE
  stream per household, opened by that screen alone, which says _what_ changed and lets the
  page refetch its own load for the truth (→ §3.1, [DECISIONS #135](DECISIONS.md)). Every other
  screen still refreshes on focus; they can subscribe the same way when they need to.
- **Limits** (→ `server/limits.ts`, [DECISIONS #385](DECISIONS.md)): a household holds up to 50
  lists, 1,000 items, 500 tasks, 2,000 recipes, 20 dishes a day, 100 units of its own, 2,000
  staples and 20,000 expenses; a member sends up to 20 reports in 24 hours. One more is refused
  with "You’ve reached the limit of 50. Nothing was saved." where the form shows its errors.
  Editing, deleting and undoing always work, also for a household that was over a number before.
- **Empty states**: every list has one (designs: [7d] [7e] [7f]).
- **PWA**: installable (manifest + icons + service worker), `theme-color #F5F3EE`, turning with
  the phone (→ [DECISIONS #390](DECISIONS.md));
  push works with the app closed.
- **Keyboard and small windows** (WCAG 2.2 AA). A finger notices none of this.
  - Every stop of the Tab key is on screen, under no bar, with its whole ring showing (→
    [DECISIONS #389](DECISIONS.md)).
  - When what was pressed goes away (a ticked item, a deleted row, a button that turned into
    another), the focus goes to what took its place, else to the next row, else to the nearest
    control; closing a sheet does the same when its row is gone (→ [DECISIONS #388](DECISIONS.md)).
  - ••• menus are buttons in a row: Tab walks them, Escape closes and returns to the •••, and so
    does tabbing past the end (→ [DECISIONS #391](DECISIONS.md)).
  - A list sorted by grips can be sorted with the keyboard on the grip (Enter, arrows, Enter),
    read out in the app's language, and by single taps without dragging (→
    [DECISIONS #392](DECISIONS.md)).
  - Down to 320px wide nothing scrolls sideways but the chip rows. In a window 320px low or
    lower (400% zoom) the tab bar and a screen's button wait at the end of the page; cook mode
    scrolls as one page up to 450px, a phone on its side (→ [DECISIONS #390](DECISIONS.md)).
- **Offline the app is read only** (→ [DECISIONS #368](DECISIONS.md)). The phone keeps a copy of
  Home, every tab, the recipe library, and each list, recipe (with its cook mode) and expense
  that was opened on it. A screen's copy is replaced each time it loads or changes online, and
  the main tabs' are refreshed in the background while the app is in use (at most every 2
  minutes). Without a connection, or when the server takes longer than 3 seconds, the copy opens.
  - A bar on top says how old it is: "Offline, as of 14:32", "… as of yesterday, 14:32". It goes
    by itself once the server answers (asked again after 1.5 s, then every 10 s while the app is on
    screen, and at once when a change is refused), and the
    screen catches up.
  - **Nothing can be changed.** Every button that would is faded; a tap on one, or a form sent
    by the keyboard, says "Not possible offline". That includes ticking off a list.
  - A link to a screen with no copy (Settings, the editors, a search or a filter, a recipe never
    opened) stays where you are and says "Not available offline". Reached any other way it is the
    "You're offline" page, in the phone's language, with a way to Home.
  - Changing the language or the appearance fetches every copy again: both are part of it.
  - Coming back to the app with no signal leaves the open screen alone.
  - A cook timer already running goes on and rings in the open app. It can be stopped, which the
    server hears of later; starting, pausing and "+1:00" wait for a connection. A
    paused one stays paused from screen to screen.
  - Signing out, or a session that has ended, deletes every copy on that device.
- **What a screen reader hears** (→ [DECISIONS #393](DECISIONS.md)). A row is read as it looks,
  with what only the eye gets (whose turn, who ticked it, "Edit") added at the end. What happens
  is said: "Milk added.", "Saved.", "Rent deleted.", the step cook mode turned to with its text,
  the number of recipes or entries a search leaves, a timer that is up. A refusal is said at once,
  and again with the field it is about. Not said: a new page, a field that takes the focus, a
  switch's own "on", which are heard anyway.
- **An address that leads nowhere** (→ [DECISIONS #394](DECISIONS.md)) is a page in the reader's
  language with the raccoon, a title and **Back to home**: "This page isn’t there · It may have
  been deleted, or the link is wrong." Anything else that fails is "Something went wrong · It
  wasn’t you. Try again in a moment." with **Try again** above it. Inside the app the tab bar
  stays, cook mode's address included.

---

## 9. Language (English · German)

The app ships in **English** (the language the design and this spec are written in) and
**German**, the latter in its **Austrian** form — `de-AT`, matching the default household
timezone, so January reads "Jänner" (→ [DECISIONS #93](DECISIONS.md)). Every string a member reads comes from a catalog in `src/lib/i18n/messages/`;
`en.ts` is the schema and `de.ts` is typed against it, so the two can't drift
(→ [DECISIONS.md #93](DECISIONS.md)).

- **Which language a request gets**, in order: the member's own choice (`members.locale`) ·
  the `locale` cookie · the browser's `Accept-Language` · English. A member who has chosen
  nothing follows whatever device they are on.
- **Settings → Account → Language** offers **System · English · Deutsch**. "System" is the
  absence of a choice, not a third language: it clears the column and the cookie so each device
  follows itself again. The two language names are never translated. Choosing reloads the app —
  `<html lang>`, every server-rendered string and every date have to change together.
- **Household content is never translated.** Task names, recipes, store names, meal titles,
  display names and **feedback reports** are what the household typed — a report reaches GitHub
  byte-for-byte, in the language it was written in, with only the English scaffolding around it
  added (→ [DECISIONS #136](DECISIONS.md)). The three starter stores and the three "popular
  starters" are written in the language of whoever created them, and are theirs to rename.
  The language switch never rewrites any of it. What a household **chooses** for its own
  imports is a different thing: its AI instructions (§4.7) shape a recipe once, as it is
  imported — never one already saved. (Plan 24's recipe wording is gone, → §6.)
- **Units are stored canonically and shown per language** — `tbsp` reads "tbsp" or "EL", `pcs`
  reads "pcs" or "Stk.". A recipe typed in either language parses to the same rows.
- **Notifications** go to a device, so they use the recipient's own language: their explicit
  choice, else the language the device was reading in when it subscribed.

---

## 10. Appearance (light · dark)

The app paints in **light** (the cream-and-white the design is drawn in) or **dark**, and
follows the device unless told otherwise. Dark mode is **not an inversion**: the palette stays
warm — every grey has more red in it than blue — and depth reads as _elevation_, so a surface
that comes forward gets lighter rather than darker (→ [DECISIONS #119, #120](DECISIONS.md)).

- **Which theme a request gets**: the `theme` cookie, else the device's `prefers-color-scheme`.
  There is no membership column — a theme belongs to the screen you are reading on, not to the
  person or the house, so a phone can be dark while a laptop stays light.
- **Settings → Account → Appearance** offers **System · Light · Dark**. "System" is the absence
  of a choice, not a third theme: it deletes the cookie so the device decides again. The row
  states the _setting_ ("System"); the sheet says what that currently resolves to. Choosing does
  **not** reload — nothing rendered changes, only custom properties, so the repaint is one frame.
- **Cook mode stays the darkest screen in the app in both themes** (§4.6): it goes deeper still
  in dark mode, so "you've left the app, you're at the stove" survives the switch. The undo
  toast is dark in both themes too — in light mode it inverts to stand out, in dark mode it
  _lifts_ above the card and gains a hairline, because a bright bar at night is the one thing it
  must not be.
- **Member colours never change** between themes. A member's colour is household content, and
  someone whose avatar shifted hue at night would stop being recognisable at a glance.
- The **"You're offline" page** follows the device only — it is served by the service worker, which
  can't read the httpOnly cookie.

---

## 11. Expenses — who paid, who owes (→ plans 29, 30)

A shared tally for the household, in the spirit of Splitwise but smaller: log what you paid,
say who it was for, and always know who owes whom. **Easy to log, calm to read.** The tab
answers one question first, "are we square?", and keeps everything else one tap away
(→ [DECISIONS #167](DECISIONS.md)). The app only keeps the tally. No money moves through it,
and it connects to no bank.

Frames: **[`design/Expenses.dc.html`](../design/Expenses.dc.html)**, a page of its own beside
`Hearth.dc.html` (→ [DECISIONS #171](DECISIONS.md)). **[9a]** tab, with its states
`9a-owe` (3 people, overflow open) · `9a-settled` · `9a-tabbar` · `9a-dark` · **[9b]** add
expense, with `9b-suggest` · `9b-edit` · **[9c]** split (amounts, not adding up), with `9c-ok`
(%) · **[9d]** settle up · **[9e]** expense detail · **[9f]** all activity · **[9g]** empty
state · **[9h]** recurring (plan 30), with `9h-stop` · plus the Home line. **[10a]** the
balance card as a sentence (one person · `10a · 2` two owe you · `10a · 3` you owe two ·
`10a · 4` four, collapsed) and **[10b]** the add sheet's sentence come from Lukas's frames of
28 October, not yet in the design file. Mock date: Monday
24 November.

### 11.1 Vocabulary

- **Expense**: something one person paid for others (or for others plus themselves): an
  amount, what it was for, who paid, a date, a category, and how it is split.
- **Person**: anyone who can pay or share: the household's members, **guests** (people outside
  the household, a friend on a trip, → §11.15), and former members who still have a balance
  (→ [DECISIONS #168](DECISIONS.md), [#282](DECISIONS.md)).
- **Balance**: one number per person, `everything they paid − their share of everything`.
  Positive = they are owed, negative = they owe. All balances add up to zero.
- **Settling up**: recording that money changed hands outside the app ("Elisabeth paid me
  €24.50"). It is a payment, not an expense, and is shown differently.

### 11.2 The tab [9a] (fifth tab, after Tasks)

Tab bar order, until a member changes their own (→ §14): **Home · Shopping · Cooking · Tasks ·
Expenses** ("Expenses" / "Ausgaben").
Only the active tab carries its label, in a sage pill; the others are icons — the bar's
own treatment since [01/1d], which is what lets five fit at 390px in both languages
[9a-tabbar] (→ [DECISIONS #171](DECISIONS.md)). Under the title: "{amount} this month", what
the household spent in the calendar month (settle-ups don't count), or "Nothing yet this month".
The header's **•••** menu holds **All activity** · **Expense settings** (→ §11.10), and
**Recurring** (with how many series are running in brackets, "Recurring (2)"), first, then the other two
— each with a 20px icon (→ [DECISIONS #199](DECISIONS.md)). While the undo bar is up after a delete, the
FAB stands down — the two share the corner, and Undo is the one that can't wait.

1. **Balance card** [10a]: the one thing you read, **as a sentence**, the way you would say it,
   on a plain card, with the amount in the answer's colour (sage owed, terracotta owe)
   (→ [DECISIONS #195](DECISIONS.md)). Built from the payments that would settle the house
   (§11.6), the ones involving you, largest first:
   - **One person**: "Elisabeth owes you **€24.50**" with **Mark as paid** and a gentle
     **Remind** · "You owe Marco **€12.00**" with **Settle up**.
   - **Two or three** [10a · 2] [10a · 3]: their avatars stacked above one sentence for the
     total, "Elisabeth and Marco owe you **€41.30**" / "You owe Elisabeth and Marco **€32.40**",
     then a row per person with their own amount and **Settle up** ("Begleichen") whichever way
     the money goes. Owed adds
     **Remind everyone** under the rows.
   - **Four or more** [10a · 4]: the sentence counts instead of naming ("Four people owe you
     **€81.30**", "Vier Personen schulden dir …"), and only the two largest rows show until
     **Show 2 more**.
   - **Payments between the others** follow the sentence as one quiet line each: "Elisabeth also
     owes Marco **€8.40**" ("also" only when you have a payment of your own). Tapping one opens
     [9d] for it, so a payment between two others can still be recorded.
   - Every Mark as paid / Settle up opens [9d] prefilled with that payment; the
     amount can still be lowered there.
   - **Remind** sends the person who owes you a push, "👋 A nudge from Lukas · you owe €24.50"
     (§11.11). The button then reads **Reminded ✓** — only for someone who will hear it:
     with expense notifications off, or no phone set up for push, nobody is nudged and the card
     says so. If the card was out of date (they paid in the meantime), it just redraws. A former member can't be reminded, so the button
     only shows when at least one of the people who owe you is still a member. A guest is
     never reminded either (→ §11.15): **tapping a guest's avatar or name** in a row (the name
     carries a small chevron) opens their sheet [G5], and on a one-person card about a guest a
     quiet **"Jonas's page"** ("Seite von Jonas") stands in Remind's place, owed or owing
     (→ [DECISIONS #286](DECISIONS.md)).
   - **All settled up** (neutral, with a quiet check) when none of the payments involve you,
     with the others' payments under it if there are any, else "Nobody owes anybody anything."
   - These are the _simplified_ payments (→ §11.6). There is no pairwise view and no switch.
2. **Recent**: the 20 latest rows, newest first (→ [DECISIONS #173](DECISIONS.md)): expenses and payments mixed, grouped by
   day like the task history (§5.8). An expense row shows category icon, description, "{payer}
   paid €42.10" — the payer always by name, the reader included, because the right-hand
   column is where "you" is spoken, and on the right **your part** of it: "you lent €21.05" (sage) / "you borrowed
   €21.05" (terracotta) / "not involved" (muted). A payment row reads "Elisabeth paid Lukas
   €24.50" with a transfer icon and no category, wrapping onto a second line rather than
   cutting its amount off. Tap → detail [9e]. Footer link **All
   activity →** [9f].
3. **FAB "+"** → add expense [9b]. The only way to add; settle up lives on the balance card.

Empty state [9g] (no expense ever): a friendly illustration, "Nothing to split yet", "Log the
weekly shop, the rent, the pizza. Haushaltsheld keeps the tally.", button **Add an expense**.

### 11.3 Add / edit an expense [9b]

A bottom sheet. Its fields, in this order:

1. **The sentence** [10b] (→ [DECISIONS #196](DECISIONS.md)): who paid, the amount and what it
   was for as one line, "**You ⌄** paid **€42.10** for **what?**" ("**Du ⌄** hast **€ 42,10** für
   **was?** bezahlt"), each field underlined in place, sage while focused. Each language orders
   the words its own way (`m.expenses.form.sentence`).
   - **Who paid**: a picker of the household's people, **you** preselected. Picking someone
     else is how you log a spend someone else made ("Elisabeth ⌄ paid …"). Its last entry,
     **"Someone else…"** ("Jemand anderes…"), opens Add a guest [G2]; the new guest becomes the
     payer, and closing the sheet without adding leaves the payer as it was (→ §11.15).
   - **Amount**: focused on open, decimal keypad (`inputmode="decimal"`). Accepts `12,50` and
     `12.50` in either language, at most two decimals, more than 0, at most 1 000 000.
     Thousands may be grouped (`1.234,50`), but one mark with three digits after it
     (`12,345`) is refused: a thousand, or three decimals? (→ [DECISIONS #203](DECISIONS.md)). In the
     household currency (§11.10). The currency's mark sits on the side the reader's language
     writes it, a space apart: "€ 42,10" in Austrian German and "€42.10" in English, after the
     number only for a locale that writes "42,10 €" (→ [DECISIONS #199](DECISIONS.md)).
   - **What for?**: description, required, up to 80 characters. Suggests past descriptions as
     you type, matched anywhere inside the words (the household's own vocabulary, like the
     shopping add field §3.1) [9b-suggest]. Picking a past one also proposes its last category.
2. **Category**: one chip from the fixed list (§11.7). Defaults to the guess from the
   description, else **Other**. Optional for the user, never empty in the data.
3. **Date**: "Today" chip. Tapping it opens the date field. A date in the future is refused,
   and so is one before 2000 — a slip in the year, not an expense. Cleared, Save waits for a day.
4. **Split**: one summary row, "Split equally · everyone · €21.05 each", or "Split by % ·
   Lukas 30 · Elisabeth 70". Tapping it opens [9c]. New expenses start from the
   **household default split** (§11.5).
5. **Repeats**: Never · Weekly · Monthly · Quarterly · Yearly · Custom… (§11.9). Custom opens
   **Every** (a 1–99 stepper) and a **unit** (weeks · months · years) under the row, as a
   chore's repeat does (§5.2). Editing an expense that doesn't
   repeat can start a series from it; an occurrence of a running series has no Repeats row,
   since its detail links to the series.

**Save** is disabled until amount, description and a valid split exist. Editing opens the same
sheet filled in, with **Delete** at the bottom. Delete removes the expense right away, with
an undo bar like shopping's (§3.1), up for ten seconds because nothing else brings it back. Any member may add, edit or delete any expense: it is a
household of people who trust each other. The detail shows who did it last.

### 11.4 Split [9c]

A second sheet over [9b]:

- **Who's in**: one row per person, a checkbox and an avatar. Defaults to everyone in the
  default split. At least one person must stay in. The payer doesn't have to be in, so "I
  bought Elisabeth's train ticket" works: Elisabeth's share is 100%. A guest's row has the
  outlined avatar and a "Guest" tag; the last row, **Add a guest** [G1], opens [G2], and the
  new guest comes back ticked in (→ §11.15).
- **How**: segmented control **Equally · Amounts · % · Shares**:
  - _Equally_: everyone in pays the same. Each row shows the result read-only.
  - _Amounts_: type each person's amount. Footer: "€3.20 left to assign" / "€1.00 too
    much" / "Adds up ✓".
  - _%_: type each person's percent (whole numbers or one decimal). Footer: "15% left" / "Adds
    up to 100% ✓". With two people in, typing one fills the other.
  - _Shares_: whole numbers (1, 2, 3 …, default 1). No sum to hit. Each row shows its
    amount live.
- Every row always shows the resulting money amount. **Done** is disabled until it adds up.
- **Make this the household default**: a small link under the rows, for _Equally_, _%_ and
  _Shares_ (_Amounts_ can't be a default because it depends on the total), and only while
  everyone ticked is a current member: never with a guest ticked in (→ §11.15). One confirm line:
  "New expenses will start split 30 / 70." Same setting as Settings → Expenses (§11.10).
- **Rounding** (shown nowhere, true everywhere): shares are computed in cents, and leftover
  cents go one at a time to the people with the largest remainder, ties in the order of the
  list. The shares always add up exactly to the amount (→ [DECISIONS #169](DECISIONS.md)).

### 11.5 Default split

The household has one default: _Equally between everyone_ (out of the box), or a stored
_%_ / _Shares_ split over a set of people. A new member joins the default as follows. With
_Equally_ they are simply in. With _%_ or _Shares_ the default is left as it was, and a
small note on [9c] says "Marco isn't part of the default split", so a percentage nobody
agreed to is never invented. Someone leaving takes their part with them: a _%_ default goes
back to _Equally_ (it no longer adds up), a _Shares_ one just loses their shares
(→ [DECISIONS #203](DECISIONS.md)). _Equally between everyone_ means the **members**: a guest
is never part of the default, except that an equal default also takes in the guests switched to
"Include in new expenses" (→ §11.15, [DECISIONS #283](DECISIONS.md)).

### 11.6 Balances and "who pays whom"

- Balance per person = Σ paid − Σ own shares, over every expense and every payment (a payment
  from A to B counts as A paying an "expense" that is all B's share, so the same sum covers
  both). Always derived from the rows. Nothing is cached, and there is no reset.
- **Simplified payments**: take the people who owe, largest first, and match each with the
  people owed, largest first, until everything is zero. At most _n − 1_ payments. With your
  example of A → B €10, B → C €10, C → A €10, everyone is at 0, so nobody owes anything. Two
  people always see exactly one line, or none (→ [DECISIONS #167](DECISIONS.md)). Guests are
  in the same simplification, so the card can say "Jonas owes Elisabeth" although Jonas only
  shared costs with Lukas. The sums are right either way (→ [DECISIONS #284](DECISIONS.md)).
- Amounts are shown in the household currency, formatted for the reader's language
  (`€24.50` in English, `€ 24,50` in Austrian German).

### 11.7 Categories

Fixed list, not editable (v1), with an icon each: **Groceries · Household · Rent & bills ·
Eating out · Transport · Leisure · Travel · Other**. Payments have none. Stored as keys, named
by the catalog (§9).

### 11.8 Settle up [9d]

A sheet (→ [DECISIONS #198, #202](DECISIONS.md)):

- **From → To**: two boxes, one above the other so a long name keeps the width, each a
  micro-label, the avatar and the name, with a dotted sage arrow down their left from one to
  the other. Each name is a picker of the household's people, guests included, for a payment
  the card didn't suggest. There is no swap: the pair always arrives filled in, and either picker changes it.
  You appear by your own name, marked: "Lukas (you)" / "Lukas (du)", the one form that reads
  right in both slots (German would need "mir" after Von and "mich" after An).
- **Amount**: centred, sized like the add sheet's sentence, not a hero.
- **Date**: the app's ordinary date field, the same plain one as the history filter's From /
  To — no caption, no Today shortcut — starting on today, today at most (→ DECISIONS #202).

Opened from a balance line it comes prefilled with that payment, and the amount can be
lowered for a partial payment ("Elisabeth owes you €24.50 · lower it for a partial payment").
No footnote: the tab already says the app only keeps the tally. Saving shows the balance
card updating. Edit and delete work as they do for expenses.

### 11.9 Recurring expenses [9h] (→ plan 30, DECISIONS #175, #177, #189)

- An expense can **repeat** every N weeks, months or years (N 1–99), starting at its date:
  weekly, monthly, quarterly (every 3 months) and yearly are the quick choices, anything else
  is Custom. A monthly one on the 31st lands on the last day of shorter months; so does every
  N months (quarterly from 31 Jan: 30 Apr, 31 Jul, 31 Oct).
- Each time it comes due, a normal expense is created at **06:00 household-local** with
  the template's amount, payer, category and split, and marked with a small repeat icon. The
  people in it get a push (§11.11). A missed day (server down) is caught up, once per
  occurrence, never twice — with one push per series for the newest of them. While the household
  has Expenses turned off nothing is logged, and those dates are not caught up (→ §14).
- A series starts at most a year back, and only current members can pay or share in one: a
  former member is still pickable for a one-off while they have a balance, but nobody would be
  left to stop a series charging them (→ [DECISIONS #203](DECISIONS.md)).
- Editing a created expense changes only that one. Editing the **template** (from [9h], or
  from "Repeats monthly · Edit series" in the detail) changes future ones only. **Stop
  repeating** ends the series and keeps the past.
- [9h] (`/expenses/recurring`) lists the running series, soonest first: description, amount,
  "Monthly · next 1 Dec" ("Every 2 months · next 1 Dec", "Quarterly · …"), payer avatar. It is
  reached from the tab's overflow menu (which counts the series); the tab has no bottom row
  for it — that row is All activity's, continuing the Recent list. Tapping
  one opens [9h-stop]: "€900.00 · Monthly on the 1st · Lukas pays" ("Every 2 weeks on Monday",
  "Quarterly on the 1st"), the next date, **Edit
  series** (the add sheet [9b] with "Next one" in place of the date — today or later — and the
  repeat; no "Never") and **Stop repeating** ("The 11 already added stay as they are").
- **Add expense** on [9h] — the empty state's button, then a FAB — is the tab's own: the same
  add sheet [9b], Repeats on **Never**, so nothing repeats that wasn't set to (→ [DECISIONS
  #194](DECISIONS.md)). Picking a repeat and saving logs the first one, and the series appears
  in the list; saved without one, it is an ordinary expense on the tab.
- The series starts from the expense saved with Repeats, which is its first occurrence; the next
  is one repeat (N units) after its date. A date logged late is caught up by the next sweep. Each occurrence
  is dated the day it was due, "Added by" whoever set up the series.
- The repeat badge (rows) and "Repeats monthly · Edit series" ("Repeats every 2 months",
  "Repeats quarterly") (detail) show while the series
  runs; a stopped series' expenses look like any others.

### 11.10 Settings

- **Household → Expenses**, also the tab's "Expense settings":
  - **Currency**: ISO list, EUR by default. Changeable **only while the household has no
    expenses**. After that the row says so in one short line ("Can't be changed once expenses
    are added."), since relabelling stored amounts would make them wrong
    (→ [DECISIONS #170](DECISIONS.md), [#204](DECISIONS.md)).
  - **Default split**: opens [9c] in default mode (§11.5). Anyone may set it, here or from
    [9c]'s link: it only pre-fills a form everyone can change (→ [DECISIONS #173](DECISIONS.md)).
  - **Guests** [G4]: one row per active guest, their avatar, name and where they stand ("Owes
    €132.20", "Is owed …", "Settled up"), each opening their sheet [G5]; then **Add a guest**,
    and the caption "People outside the household who share a cost, like a friend on a trip."
    (→ §11.15).
- **Notifications → Expenses**: per member, default **on** (§11.11).

### 11.11 Notifications (→ plan 30, DECISIONS #176)

To the people in an expense, never to the one who did the action, in their own language. The
expense is named by its description, the household's own words:

- added, to everyone with a share: "🧾 Elisabeth added Weekly shop · €42.10 · your share €21.05"
- edited, only to those whose share changed (taken out included):
  "🧾 Elisabeth changed Weekly shop · your share is now €18.00"
- payment to you, named by who paid: "💸 Lukas paid you €24.50" — again when an edit changes
  who paid, who got it, or how much (not for a corrected date)
- a recurring expense was added, to everyone with a share, the payer included (nobody did it):
  "🔁 Rent was added · your share €450.00"

- a nudge from the balance card's **Remind** [10a], to the one who owes the sender, or to
  everyone who does: "👋 A nudge from Lukas · you owe €24.50". One tag per sender, so a second
  nudge replaces the first on the lock screen without buzzing again.

No digest and no automatic "you owe money" nagging. The balance card is the reminder; the only
nudge is one a person sends by hand (→ [DECISIONS #195](DECISIONS.md)).

### 11.12 All activity & search [9f]

`/expenses/history`: a search field (description, case-insensitive), a sliders button, and
three filter chips under it that **name their current value** and start at "all":

- **Time** — All time · This month · Last month · Last 3 months · This year · Pick dates
  (from, to; either may be left open). The Time sheet says under each preset what it covers
  and how the list will be grouped ("November · grouped by day"). "Pick dates" is a radio like
  the presets: choosing it moves the selection there and opens the two date fields under it,
  with Apply. A set chip names the period: "November", "Last 3 months", "2026", "Oct 3 –
  Oct 20".
- **Paid by** — Any payer · You · each member. Who paid for an expense, or who sent a
  settle-up. "You" is what "Only mine" used to stand for (→ [DECISIONS #187](DECISIONS.md)).
- **Category** — All categories · the eight categories · **Payments**, ticked **any number at
  once** (→ [DECISIONS #191](DECISIONS.md)): the list shows rows in any ticked category, and
  settle-ups when Payments is ticked. Settle-ups have no category, so "Payments" stands in for
  one. The chip names the first ticked and counts the rest: "Groceries +2". In the Category
  sheet and on All filters' chips each category wears its list icon, Payments the sage arrows.

Tapping Time or Paid by opens that filter's sheet; a pick applies and closes it. Category's
sheet is checkboxes: each tick applies and the sheet stays open, with "Show 9 expenses" to
close it. The Paid by sheet has no subtitle — its title says it. The sliders button opens **All
filters**: the same three as chip groups, where each pick applies at once and the sheet stays
open, its button counting what it will show ("Show 4 expenses"), "Clear all" in its header.
"Pick dates" there opens the two date fields in place, under the time chips, and each date
applies as it is set — the sheet never hands over to the Time sheet. A set chip turns sage and gets a × of its own that clears just that filter. The
chips wrap onto a second line rather than scroll.

Under the chips: the number of matches ("142 entries", "4 expenses", "3 payments" — entries
when settle-ups and expenses are mixed) and, once
anything is filtered or searched, what they add up to — settle-ups never count as spending —
with **Clear all** beside it.

**Grouping follows the period**: a month or less is grouped by day (Today · Yesterday · Mon 14
Jul, each with its total), anything longer by month with the month's total, and then each row
carries its day ("Lukas paid €42.10 · Oct 28"), since no heading says it. A month or less
shows all of itself. Anything grouped by month is **paged by rows, not by month**: whole months
until at least 50 rows are showing, so fifteen payments across a year show at once, and
"Show 52 more" under the list adds the next 50-odd, again ending on a whole month (→
[DECISIONS #192](DECISIONS.md)). Filters live in the URL, so a refresh keeps them.

### 11.13 Home and the rest of the app

- **Home**: below the stat tiles, one line "You're owed €24.50 · Elisabeth →", or "You owe
  Elisabeth €12 →", linking to the tab. Hidden when you are settled up and when the household
  has no expenses yet. No new tile, so Home doesn't grow.
- **Leaving / removing a member** ([6d], §7): the confirm adds "Lukas still owes €12.00 —
  settle up first?" without blocking. Someone who later joins the same household again picks
  up their old balance where they left it. A former member's balance stays, under their name with
  "Former member", until it is settled. After that they drop out of pickers but stay in
  history (→ [DECISIONS #168](DECISIONS.md)).
- **Recurring expenses stop with the member** (→ [DECISIONS #180](DECISIONS.md)): leaving or
  being removed stops every series they pay or share in, and the confirm says so — "Rent and
  Netflix will stop repeating." What they already logged stays. The others can start a new
  series with the right people from the next expense.
- **Away mode** doesn't affect expenses.
- **Points**: none. Paying for things is not a chore.

### 11.14 Not in v1 (on purpose)

Linking with other
Haushaltsheld households · receipt photos · "log what this shop cost?" after a shopping trip ·
several currencies · statistics and charts · groups or trips inside a household · export.

### 11.15 Guests (→ plan 38, DECISIONS #282–#291)

Someone outside the household who shares a cost, a friend on a trip: a name in the tally and
nothing more. No account, no membership, no chores, lists or points. Frames:
**[`design/sketches/expense-guests.html`](../design/sketches/expense-guests.html)** [G1]–[G8].

- **Adding** [G1] [G2]: from the split sheet's last row, the payer picker's "Someone else…", or
  Expense settings' Guests group [G4]. One sheet, "Add a guest" ("Gast hinzufügen"), a name
  field and **Add Jonas**. From the split sheet the new guest is ticked in; from the payer picker
  they are the payer. Any member may add, rename and remove a guest.
- **The name**: required, trimmed, at most 20 characters (the member limit), refused when a
  member or an active guest already has it in any case ("Someone in the household already goes
  by that name."). At most **10** active guests. The **colour** is the app's: the first palette
  colour no member or active guest wears, else the least worn.
- **How a guest looks**: an outlined avatar (a disc tinted with their colour, the letter and a
  ring in it) and a **"Guest"** tag ("Gast") in pickers and lists. Never under Members, never in
  task or list pickers.
- **In the ledger** a guest shares and pays like a member: the balance card, settle up (from and
  to), the detail, All activity and its "Paid by". Nothing is sent to a guest; members hear about
  an expense with a guest in it as usual (§11.11). **Remind** never targets a guest and "Remind
  everyone" skips them (§11.2).
- **The default split** never includes a guest (§11.5). **Include in new expenses** [G5], one
  switch per guest, off when added: on, a new expense starts with the default people plus that
  guest, split equally. Offered only while the default is _Equally_; under a _%_ or _Shares_
  default the switch is disabled, says "Only with an equal default split", and nobody is added.
  Recurring series keep the people they were made with.
- **One guest** [G5], from [G4] or by tapping them on the balance card: the name as title,
  "Guest · owes €132.20" under it, the **Name** field (with **Save name** once changed), the
  switch ("Added to every new expense automatically."), the link box ("Jonas's page", below), and **Remove guest**.
- **The link** [G5]: `/g/<token>`, the token 32 random bytes as base64url, made when the guest's sheet first opens, stored on the guest's row and the same after that.
  The sheet asks for it each time it opens, so Share and Copy never wait on the network inside
  the tap (→ DECISIONS #292); they are off until it is there, and if it can't be loaded the box
  says so and offers "Try again". **Share link** opens the system share sheet where the browser has one (text
  "Here is what we shared:" and the link), else it copies; Copy says "Link copied". If the
  browser allows neither, the link shows in a field to copy by hand. **Make a new link**
  replaces it after one confirm ("The old link stops working."). Removing the guest clears it. **Removing a member** clears every
  guest's link, because the member may have kept them; leaving doesn't
  (→ [DECISIONS #381](DECISIONS.md)).
- **The guest's page** [G6] [G7], `/g/<token>`, for whoever holds the link, no sign-in: the
  app's icon and name at the top (the deploy's own icon set, as in the tab), "Hi Jonas", the members' avatars and "Shared with Lukas and Elisabeth", then the balance as the
  app's own sentence from the guest's side ("You owe Lukas **€132.20**", one line per payment,
  or "All settled up · Nothing left to pay." [G7]) with "Pay Lukas directly. Once it is marked as
  paid, this page follows." Under **What you shared**, newest first: every expense the guest has
  a share in or paid (description, day, category icon, who paid how much, **your share**) and
  every payment from or to them ("You paid Lukas €132.20"), then a totals line (You paid · Your
  share). Under it one quiet card, "Haushaltsheld for your household · Shopping, cooking, chores
  and shared costs in one app." with **Get the app** (opens this deploy's sign-in) and **No
  thanks**, which hides it for good in that browser (kept in `localStorage`, shown only after the page
  has loaded). Footer: "Read only. Lukas and Elisabeth keep this tally with Haushaltsheld."
  ("Schreibgeschützt. Lukas und Elisabeth verwalten diese Abrechnung mit Haushaltsheld.") and
  the Privacy · Imprint links when the deploy has them (§13; back from them leads to the page).
- **What the page never shows**: any expense the guest is not part of, anyone else's share,
  balances between other people, the household's name, anything outside Expenses. It reads
  through the same balance and simplification code as the tab, so the two never disagree.
  Nothing to do on it: no forms, no actions, no tab bar, no install prompt (the page leaves out
  the manifest), no live stream; a reload shows the current state.
- **A dead link** [G8], unknown, replaced or the guest removed: one page for all three, status
  404, "This link no longer works · Ask the person who sent it to you for a new one.", naming
  nobody.
- **Language and theme**: the request's own language, as for a signed-out visitor (even a
  member opening the link is not signed in there), and the device's light or dark setting.
  Headers: `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `Cache-Control:
private, no-store`.
- **Privacy**: whoever holds the link sees first names and what was bought. That is its point,
  and why it can be replaced.
- **Removing**: only once the guest's balance is zero. Until then the button is disabled, with
  "Possible once Jonas is settled up." A confirm ("Remove Jonas?") names the recurring series it
  stops ("Rent will stop repeating."), as when a member leaves (§11.13). Removed, the guest leaves
  every picker and keeps their name on every old expense; an edit of such an expense keeps them
  in it. A removed guest can't be brought back: the same name again is a new guest.

## 12. Admin mode (→ plan 34)

For whoever runs the server, never for a household. No design frame (DECISIONS #228).

- **Who:** an account whose **verified** email is in the server variable `ADMIN_EMAILS`
  (comma-separated). Unset means nobody. The list never reaches the browser.
- **Turning it on:** tap Settings → About → Version **seven times**, none more than two seconds
  apart. Each tap still copies the version. For an admin the row then reads "Admin mode on"
  and an **Admin** row appears under it. For anyone else nothing at all happens.
- **Turning it off:** **Leave admin mode**, the last row of Settings, under sign out and leave.
  The mode is per device (a cookie) and lasts 30 days otherwise.
- **Admin page** (`/admin`, from that row): tiles for households active in the last 7 and 30
  days, households, accounts, members and devices with push; a bar per week for new households
  and accounts over the last 12 weeks; and every household by name with its member count, the
  day it was created and the day it was last active (or "Never active"), most recent first.
  Active means a person did something: ticked or skipped a chore, added or checked an item,
  planned a dinner, added a recipe or an expense, or had the app open (a session refresh). No
  household content is shown. Outside admin mode `/admin` is a 404, for admins too.
- **Raccoon picker:** in admin mode a tap on Home's raccoon opens a sheet with every raccoon
  Home can show (situations, special days, everyday poses), by name, today's marked; never the
  section raccoons (shopping, cooking, tasks, expenses, head, settings, move-out); picking one shows it on Home, placed as it would be for real
  (`/home?raccoon=<name>`), and "Back to today's raccoon" clears it. Poking is off in admin
  mode. Anyone else's `?raccoon=`, and a section raccoon's for anyone, is ignored by the server.
- **The whole album** ([DECISIONS #240](DECISIONS.md)): in admin mode the raccoon album (→ §6)
  shows every raccoon in colour and opens every card, to check the art and the words. An unmet
  tile is faded inside a dashed edge (and named "…, not met yet"), so the grid still tells met
  from shown. A line
  under the progress card says so ("Admin mode: every raccoon is shown, met or not. Your count
  stays your own."), and an unmet card's footer reads "Not met yet · shown in admin mode"
  where "First met" would be. Nothing is recorded: the count, the "New" badges and the
  sightings stay the admin's real ones, and leaving admin mode locks the unmet ones again.

- **Test environment** ([DECISIONS #365](DECISIONS.md)): in admin mode, on the test deploy or a dev
  server only, Settings has a group of its own above the ways out. On the household's deploy it
  does not exist, and the actions behind it are a 404.
  - **Test data** opens a sheet with a row per tab (Lists, Cooking, Tasks, Expenses, switched off
    or not) and one for **Everything**, each with **Empty** and **Fill** and, for a tab, how much
    is in it. Fill replaces what is there with the demo data of `npm run db:seed`, and adds the
    demo housemate to someone living alone. Empty leaves the tab as onboarding does: three empty
    lists, no recipes, units or planned meals, no tasks, points or history, no expenses, series
    or guests. Neither asks first. Members, settings, the AI keys and the raccoon album stay.
  - **Start over** asks, then deletes the household for everyone in it and goes to onboarding. All
    accounts stay and you stay signed in, in admin mode. This browser's dismissed hints come back.
    The AI keys move to the next household you create, if that is within 30 days. Only the
    household the confirm names is deleted: if another device started over since, it is refused.

## 13. Impressum and Datenschutz (→ [DECISIONS #270](DECISIONS.md))

Two public pages, `/legal/imprint` ("Imprint" / "Impressum") and `/legal/privacy` ("Privacy" /
"Datenschutz"), built to `design/sketches/settings-access.html` (no design frame).

- **The text is the operator's**, from the deploy's `LEGAL_IMPRINT` and `LEGAL_PRIVACY`, shown
  exactly as written whatever the UI language (never translated, like household content). The
  title, the back label and the links are the app's and follow the reader's language. The text
  carries its own `lang`, so a screen reader reads a German Impressum in German on an English
  screen: `LEGAL_LANG`, German when unset ([#281](DECISIONS.md)).
- **Hidden while unset.** A page exists only while its variable has text; otherwise its route is
  a 404 and every link to it is gone. The two are independent.
- **Format:** a blank line starts a paragraph (line breaks inside one are kept), `## ` starts a
  heading, `- ` a list item; `https://…` addresses and email addresses become links (email as
  `mailto:`). A literal `\n` is a line break too. No HTML: anything else is shown as text.
  An address ends before the sentence's punctuation, before any quote mark („…“, »…«, "…")
  and before a closing bracket the address did not open itself, so `…/Verordnung_(EU)` stays
  whole and `(siehe https://…)` loses the bracket ([#281](DECISIONS.md)).
- **Where from:** sign-in and the invite landing (a quiet pair under the footnote / button) and
  Settings → About (two rows). Signed in or out, the pages open; there is no tab bar.
- **The page:** back chevron and title (`SubHeader`), the text in a card, then one row to the
  other page if it exists.
- **Back** returns where you came from: links carry `?from=settings`, `?from=login` or
  `?from=invite-<CODE>` (→ that `/j/<CODE>`). Any other value is ignored, never followed: back
  then goes to Settings for a member and to sign-in for anyone else. The cross-link keeps the
  `from`.

## 14. Which tabs, in which order (→ [DECISIONS #361](DECISIONS.md))

Two settings with two owners. **Which** tabs there are is the household's, set by its owner; the
**order** is each member's own. Home is neither: it is always there and always first, because the
app opens on it and Settings hangs off it.

- **Features** (de "Bereiche"), Settings → Household. The row says "All on" or "3 of 4". The owner
  opens a sheet with four switches, Lists · Cooking · Tasks · Expenses, each with a line saying
  what it is; everyone else reads the row. The last one that is on can't be turned off.
  - Turning one **off** with something in it asks first: the tab goes for everyone, nothing is
    deleted, how much stays behind ("Your 14 recipes…"), and for Expenses how much is not settled
    yet and that repeating expenses pause. Cancel puts the switch back. An empty tab goes without
    a question, and turning one **on** never asks.
- **Tab order** (de "Reihenfolge der Tabs"), Settings → Account, for every member: the tabs under a
  fixed Home row. A tab is moved by **dragging its row** (all of it but the arrows) or by its
  **up and down arrows**, also from the keyboard, and every move is saved. Not
  shown when only one tab is on. A tab that is off keeps its place for when it comes back.
- **Off means off.** The tab, its cards and counts on Home, its notification switches and its other
  settings go: for Tasks the chore cards, the standings, the activity and Away mode; for Cooking
  the AI features, Units and Always at home; for Lists the shop-closing notice, Always at home and every "Add to list" in a recipe
  or the plan sheet. Opening one of its pages (an old notification, a bookmark, a phone that
  hadn't refreshed) lands on Home.
- **Nothing goes on behind it.** No task reminders, no shop-closing pushes, no repeating expenses.
  A cook timer already running still rings. A guest's link (§11.15) still shows what they owe.
- **Back on starts from today.** Everything is as it was left. Repeating expenses go on from their
  next date and the ones missed are not made up; tasks that slipped show as overdue, without a
  push for each of them.
- With two or three tabs the bar spaces them evenly instead of pushing them to the edges.
- Creating a household asks the same question, with everything on to begin with (→ §1.3a).

## 15. Birthdays (→ [DECISIONS #367](DECISIONS.md))

Whoever put a birthday in their profile (§6) has it announced to the rest of the household. Drawn
in `design/sketches/birthday-reminders.html`.

- **When**: the day before. If the shops are shut that day (a Sunday or one of §3.6's holidays, for
  a household in Austria), the last day they are open instead: a Monday birthday is announced on
  Saturday.
- **Who**: everyone **except the birthday person**, so a surprise stays one. They get their birthday
  raccoon on the day (§2) and nothing before it. Being away (§5.5) doesn't stop it: that pauses
  chores, not news.
- **The push**: one, from 08:00 household-local on that day: "🎂 Tomorrow is Anna's birthday", with
  the date under it. Sent early, it names the weekday and says why: "The shops are closed until
  then, so get what you need today." None on the birthday itself, and a phone that was
  off until midnight gets none. Tap → Home. Switch: Settings →
  Notifications → Birthdays, on by default; the card doesn't depend on it.
- **The card** opens Home, above the chores, from that day until the birthday is over. Faces,
  "Tomorrow" ("In 2 days" when early), "Anna's birthday", the date. On the day it dresses up:
  "Today", a terracotta tint, a party hat on every face, confetti along the top. Nothing to tap or
  dismiss.
- **A shared birthday** is one push and one card, naming everyone ("Anna and Ben's birthday"; from
  four people on, the faces end in "+N"). If it is the reader's own day too, they are told about
  the others only: "Ben's birthday too", "You share the day". Somebody who adds their birthday
  after the push went out is still announced, in a push naming everybody that replaces the first and buzzes again.
- **Two days running** are two cards, the nearer first, and a push each.
- **29 February** is kept on the 28th in other years, and shares that day with anyone born on it.
