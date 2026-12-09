# Arithmetic Game — tracked

A rebuild of [arithmetic.zetamac.com](https://arithmetic.zetamac.com)'s speed drill with
zetamac's exact mechanics, plus the part zetamac never had: a local history of every
round, monkeytype-style charts, a settings page, and an importer for score logs you
already have.

The static site runs on GitHub Pages. Google sign-in enables optional private score sync with Firebase.

---

## Running it

Use Node.js 24 or newer. The first command uses `npx` to fetch the project's pinned pnpm version.

```bash
cd zetamac-tracker
npx --yes pnpm@11.21.0 install
npx --yes pnpm@11.21.0 dev
```

Open `http://localhost:8000`. Use the same host and port as your previous
local server to keep your existing browser history. If the address changes
or you used to open the HTML directly, export a JSON backup from the old
address and import it at the new one.

Run `npx --yes pnpm@11.21.0 typecheck` to check TypeScript and
`npx --yes pnpm@11.21.0 build` to produce a static website in `dist/`.
Serve that directory over HTTP or run `npx --yes pnpm@11.21.0 preview`.

The four screens are **start**, **game**, **stats**, and **settings**.

---

## The drill is exactly zetamac

The game is a line-by-line port of zetamac's own client script
(`arithmetic.zetamac.com/dist/app.js`), so the behaviour matches rather than merely
resembles it:

| Behaviour | Rule (ported from the original) |
| --- | --- |
| Random generator | `min + floor(random() * (max - min + 1))` — inclusive on both ends |
| Addition | `L + R`, L in the addition-left range, R in the addition-right range |
| Subtraction | addition reversed: `(a + b) − a = b`, printed with an en dash `–` |
| Multiplication | `L × R`, L in the multiplication-left range, R in the multiplication-right range |
| Division | multiplication reversed: `(a × b) ÷ a = b`, printed with `÷` |
| Problem choice | uniform random among the enabled operations |
| Submit rule | the typed value must equal the answer exactly (after trimming) — an answer is submitted the moment it is complete, no Enter needed |
| Invalid input | a pasted value, a non-numeric value, or a value longer than *answer + 1* invalidates that problem's entry log, exactly as upstream |
| Timer | one-second ticks, `duration - floor(elapsed / 1000)`, ends at 0 and disables the input |
| Score | one point per accepted answer |
| Leaving a round | a round abandoned before the timer ends (Stats, Settings or Test clicked mid-round) is discarded — nothing is saved |

Defaults match zetamac's own: all four operations on, addition `2–100 + 2–100`,
multiplication `2–12 × 2–100`, duration 120 seconds (30/60/120/300/600 available).

The *screens* were modernised on purpose — same dashboard language as the stats page —
but nothing about the drill itself changed, and every tracking extra is opt-in and off by
default.

---

## Importing a score log you already have

**Settings → Data → Import JSON** accepts two shapes:

**1. This app's own backup** — `{ "version": 1, "tests": [...], "settings": {...} }`.
Importing it *replaces* your history, which is the restore behaviour you want for a
backup.

**2. A zetamac score log** — `{ "settings": {}, "scores": [{ "t": …, "s": …, "d": …, "k": "…" }] }`.
Importing it *merges* into your history, skipping anything already there.

`k` packs the settings of that round:

```
1111|2,100,2,100|2,12,2,100|120
ops |  add ranges  |  mul ranges   | duration
```

The four operation flags are add, sub, mul, div — `1` means enabled. The range groups are
`left_min,left_max,right_min,right_max`. Field names are also accepted in long form
(`timestamp`, `score`, `duration`, `settings`), and a bare array of score objects works
too.

Imported rounds keep their score, timestamp, duration, operations and ranges. They carry
no keystroke data, so accuracy and average solve time show as `—` rather than a misleading
zero — the stats page distinguishes "no data" from "zero" everywhere.

---

## The stats page

Filtered by session length, chart range and operation. Everything recalculates instantly.

- **Summary cards** — tests run, best score, average of the last 10 and last 100 tests,
  questions per minute, accuracy.
- **Performance over time** — one dot per round, a smoothed trend line and a flatter
  long-term average, on a plain round-number x axis (round 1, 2, 3 …) so the shape of your
  progress reads at a glance. The score axis is a fixed 0–100 so rounds stay comparable.
  The trend window (3/5/10/20 rounds) is configurable; the long line is always a 10-round
  average. Switch the metric to questions/min, accuracy or average time per problem.
- **Target** card and goal line — see *Target score* below.
- **Progress** — the latest *N* rounds against the *N* before them (5, 10, 20 or 50), as a
  table: average and best score, questions/min, accuracy, time per problem and consistency,
  then solve time and accuracy for each operation. Every row shows both values, the change
  and the percentage change, coloured green (better) or red (worse) with an arrow, so colour
  is never the only signal; for times, lower is better. It follows the session-length and
  operation filters but ignores the chart range, because a comparison is about rounds, not
  dates. Operations you have no data for are left out, and rounds imported from a plain
  score log (no per-problem data) contribute to the score rows only.
- **Activity** — GitHub-style calendar heatmap of problems solved per day.
- **Score distribution** — histogram of scores.
- **Per operation** — average solve time and accuracy for `+`, `−`, `×`, `÷`.
- **Personal bests** — best score per session length.
- **Test history** — every round with score, accuracy, q/min, average time, operations and a
  sparkline trend. The list scrolls inside its own panel with a sticky header, so it never
  runs down the page, and a control caps it to the last 25 / 50 / 100 rounds (or all).
  Click a row to expand the per-problem breakdown: every question, how long it took, which
  ones you fumbled, and which ones you never answered. Opening a round folds the previous
  one away.

### How the metrics are computed

| Metric | Definition |
| --- | --- |
| **Score** | accepted answers (zetamac's own score) |
| **Accuracy** | correct keystrokes ÷ total keystrokes. A keystroke counts as correct when it extends the correct prefix of the answer; a paste is counted as unverified input. |
| **Questions / min** | score ÷ (duration ÷ 60) |
| **Avg time** | mean time from a problem appearing to it being answered |
| **Consistency** | `100 − (stdev ÷ mean) × 100` of per-problem solve times, floored at 0 — the steadier you are, the closer to 100 |
| **Per-operation time** | mean solve time of that operation's problems, including the ones you got wrong |

---

## Settings

**Game defaults** — duration, operations and both operand ranges pre-fill the start
screen. **Appearance** — theme (Dark, Light or **8008**, after Monkeytype's theme of the same
name), font (Inter, or **Atkinson Hyperlegible**), interface size, compact cards,
animations. **Gameplay** — opt-in sound on answer, live stats under the card,
keep-screen-awake, and keyboard shortcuts. **Target score** — a goal per round length.
**Colours** — a "theme default" swatch (yellow on Dark and Light, pink on 8008) plus nine
accents (yellow, green, blue, purple, red, orange, pink, cyan, monochrome), and custom colour pickers for the accent, the trend line, the average
line and the round dots; each row also accepts a hex value and a "default" button to fall
back to the theme. A custom accent re-tints the heat map to match. **Stats** — default
chart range, default metric, activity metric, trend window, always show decimals. **Data**
— history limit (100/500/2000/unlimited), export JSON, import JSON, clear history, reset
settings. Anything destructive asks first: *Clear history* and *Reset settings* both open
an in-app confirmation dialog (Cancel / red confirm) rather than a browser popup, and
Escape cancels it.

---

## Themes and font

Picking **8008** in Settings → Appearance re-colours the whole app (background `#333a45`,
panels `#2b333e`, text `#e9ecf0`, accent `#f44c7f`) and switches the accent to the theme's
own; picking Dark or Light keeps a palette you chose. A custom accent colour overrides any
theme until you press *Reset colours*. To add another theme, add it to `THEMES` in
`src/ui.ts`, to the dropdown in `src/settings.tsx`, and write its `html[data-theme='…']` block in
`css/app.css`.

**Atkinson Hyperlegible** is not bundled (the app stays free of binary files and network
calls). It is used when it is installed on the computer or when its files are in `fonts/`
(see `fonts/README.md`); otherwise the page falls back to Inter and the settings page says
the font was not found.

## Target score

Settings → Target score holds one number per round length (30, 60, 120, 300, 600 seconds;
0 turns it off). Because a score only means something for a given length, the target is
used wherever one length is in play: the stats **session length** filter, or all the data
when every round has the same length. Then you get a dashed goal line on the performance
chart (for *questions/min* the same goal is shown as questions per minute), a **Target**
card with how many rounds reached it, a ✓ beside those rounds in the history, a *Target 50 ·
5 short* line under the last test, and the same note on the line shown after each round.

## Keyboard shortcuts

| Keys | Does |
| --- | --- |
| `Enter` | start a round on the start screen, or play again after one |
| `Tab` | restart the round in progress (the unfinished round is discarded) |
| `Esc` | leave the round (discarded) · back to the start screen after a round · close the help window |
| `T` / `S` / `,` | Test / Stats / Settings |
| `?` | list the shortcuts |

Letters only work when you are not typing in a field and never during a round; a
pressed digit also pulls focus back to the answer box if it slipped away. Hints are shown
under the card, and all shortcuts can be switched off in Settings → Gameplay.

---

## Your data

Preferences and guest history live in this browser under the localStorage key
`zetamac-tracker:v1`. Use **Export JSON** to back up the current history.

Open the **Settings** cog to sign in under **Score sync**. Existing browser rounds sync
automatically when your account history loads. Sign in with the same Google account
on another device to see those rounds and any new ones. While signed in, JSON imports
merge rounds into the account and **Clear history** deletes account rounds across devices.
The history limit controls how many synced rounds are shown. Browsers cache account
scores and queue writes in IndexedDB for offline use.

### Firebase configuration

The registered web app for `mentalmath-f6516` uses `src/firebase-web.json`. If using a named
Firestore database, include its ID as `databaseId` and set `database` in the
`firestore` section of `firebase.json`.

`firebase.json` configures Google sign-in for GitHub Pages and local development.
You can check `zdylas.github.io` and `localhost` under **Authentication → Settings →
Authorized domains** in the Firebase console.

Deploy the Firestore rules to the existing project before publishing the build.
If that database already serves another app, merge the score rules into its
current ruleset before deploying.

```bash
npx -y firebase-tools@latest deploy --only auth,firestore:rules --project mentalmath-f6516
```

---

## Layout

```
index.html            Vite entry page
src/App.tsx           Solid application shell and navigation
src/{setup,game,stats-view,settings}.tsx
                      The four screens
src/engine.ts         Problem generation, input rules, timer and scoring
src/store.ts          localStorage persistence and JSON import/export
src/charts.ts         SVG performance chart, distribution, heatmap and sparklines
src/stats.ts          History and metrics
src/ui.ts             View state, routing and event handlers
css/app.css           Layout and themes
fonts/                Optional Atkinson Hyperlegible font files
tests/                Playwright checks and screenshots
```

## Tests

```bash
npx --yes pnpm@11.21.0 install
node tests/score_sync_test.mjs
pip install playwright && playwright install chromium
python3 tests/smoke_test.py     # 193 checks: fidelity, input rules, storage, charts, settings, import, regressions, themes, target, progress, shortcuts
python3 tests/visual_check.py   # screenshots the start/game/stats/settings screens
```

`smoke_test.py` asserts the mechanics against the original algorithm: operand ranges,
reverse subtraction and division, the exact-match submit rule, paste/length invalidation,
timer behaviour, score tracking, localStorage persistence, chart rendering, empty states,
settings persistence, and importing a foreign score log (including duplicate detection).
