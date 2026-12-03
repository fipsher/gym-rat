# Gym Rat: design

Status: approved by the owner 2026-12-03. Date: 2026-12-03.

Labels: **[Decided]** = the owner said it or approved it in a mockup. **[Proposed]** = shown to the owner in conversation and not objected to. **[Call]** = the author's decision, first seen here.

## 1. Intent

A gym coach installed from a website onto an iPhone, for people who already go to the gym but are not experts and do not know their limits. The app should be the one who knows what to do: open it, see today's workout, follow it, and have it adapt. Each phone is fully independent.

Two invented sample profiles are used in examples and tests: *sample 1* (`strongClimber`: upper body, climbing, get stronger) and *sample 2* (`shapeGlutes`: glutes, back, arms, shape and tone).

**Success:** after three or four months the app is still in use, logged weights have risen, and nobody had to understand training theory.

## 2. Goals, non-goals, anti-goals

**Goals**
- A plan built from goals, body data, experience and painful areas.
- Safe first weights without asking for anyone's maximum, then automatic adjustment.
- Warm-up sets where relevant.
- For every exercise: a demonstration (stand-in drawing now, good-quality animation in the separate step), muscle map, plain tips, coach video.
- A calendar, with moving, skipping, adding and changing the usual week.
- English and Ukrainian throughout; videos may be English.
- A one-page food and supplement guide.
- Works offline except for videos.

**Non-goals (first version):** backend, accounts, live Garmin or Apple Watch sync (a website cannot read Apple Health; Garmin's API needs a server), workout file import, seeing each other's progress, notifications, rest timer, "start workout" step, calorie counting, meal plans, live AI.

**Anti-goals**
- Anything that feels like a spreadsheet, or makes sets and reps hard to read. An earlier mockup failed on exactly this.
- Jargon (RPE, 1RM, hypertrophy) in the interface.
- A missed workout causing guilt, doubling up, or a broken plan.
- Losing history.
- Pressure to lose weight.

## 3. Constraints [Decided]

- UI only. React. Data in `localStorage`. No auth.
- Deployed to GitHub Pages. On a free plan that means a public repository, so **no personal data may ever be committed**.
- Target device: iPhone, installed to the Home Screen. Must remain usable in a desktop browser.

## 4. Approaches

**How workouts are chosen**

1. **Recipe with slots: chosen by the owner.** Fixed workout shape; goals fill the slots from about 50 exercises. Balanced by design, predictable, testable. Workouts look similar in shape.
2. Ready-made programs. Best fit for fixed goals; new goals need new code; swaps and injuries are special cases.
3. Full generator from weekly muscle targets. More flexible, harder to trust and debug, little gain at two sessions a week.

The owner compared 1 and 3 in detail and picked 1. History is stored by exercise id, so a generator could replace the selection later.

**How exercises are demonstrated**

- The owner first chose "photo pairs + embedded YouTube coach videos", using photos from `free-exercise-db`. While writing this document the source turned out to be unusable: the upstream project says the photos were [scraped off the internet](https://github.com/wrkout/exercises.json/issues/305). **They must not be used.**
- **[Decided] Good-quality animations are a separate step**, with its own design, after the app works. The owner wants them in good quality, so the source (licensed, commissioned, 3D-rendered or drawn) and the quality bar are settled there, not here.
- **[Call] Stand-ins until then:** line drawings from [Workout Guide](https://github.com/bryllim/workout-guide) (three SVG frames each, artwork CC BY-SA 4.0, based on Everkinetic). All 49 exercises in section 7 exist there. They are placeholders so the list and exercise page are usable, not the final look.
- **Requirement on this build:** every exercise's demonstration comes from one component and one media folder per exercise id, so replacing the media needs no change to screens, plan rules or stored data.
- YouTube coach videos stay as decided.
- Not used in this build: Gym visual (paid, license unconfirmed), WorkoutX (paid, needs a secret key, no offline). Gym visual can be reconsidered in the animation step.

## 5. Screens [Decided unless marked]

Reference mockups, in `.superpowers/brainstorm/4898-1796292091/content/`: `clickable-v5.html` (list, exercise page, progress, me, both languages), `onboarding.html` (setup, schedule changes; also the newest calendar behaviour), `demo-drawings.html` (drawings). They settle layout and behaviour, not code. Where they disagree with this document, this document wins. Their photos must not be reused.

Bottom tabs: **Today, Calendar, Progress, Me**.

**Install first [Proposed].** On an iPhone in Safari (not standalone), show "Add to Home Screen" instructions before setup, because the installed app and Safari can keep separate data. A small "continue in the browser anyway" link remains.

**Setup.** Seven steps with Back and a progress bar:
1. Language, or restore a backup file.
2. Sex (female/male), **birthday** (native date picker, not age), height cm, weight kg.
3. Up to 3 focus areas: Upper body, Climbing, Glutes, Back, Arms, Legs, Core, All-round. Style: *Get stronger* or *Shape and tone*. [Call] All-round is exclusive of the others.
4. Experience: just starting / a few months / about a year / longer. Painful areas: knee, lower back, shoulder, elbow, wrist, fingers.
5. Weights normally used for the main lifts of workout A: the first candidate for legs, push and pull not excluded by pain, ignoring level (sample 1: squat, bench press, seated row; sample 2: hip thrust, shoulder press, lat pulldown). [Call: the mockup shows a fixed squat, bench, lat pulldown, two of which would do nothing for sample 2.] All optional, with a clear "I don't know, skip".
6. Usual week: a Mon–Sun grid for gym, climbing, dance, sport; or "No fixed gym days, I'll decide as I go". Non-blocking hints for gym on consecutive days and gym the day before climbing.
7. Summary, then Calendar.

Steps 2 and 3 require answers; validate birthday (age 14–90), height (120–230), weight (35–250).

**Today.** The next workout as a list. Each row: drawing, name, "3 × 10 reps, 40 kg", an arrow, and a separate round tick button. Tapping the row opens the exercise page. "Finish workout" at the bottom. After finishing: "Done for today", Undo, and a preview of the next workout; the next day it is simply the next workout. No timer, no start button. A "Short on time" switch [Proposed] keeps legs, push, pull and focus 1 and hides the rest.

**Exercise page.** In this order: back and Swap; name and muscles; moving drawing; "1. Warm up first" (rows of reps and kg, only when relevant); "2. Then do" with sets × reps as the largest text, then weight with large − and + buttons (tapping the number allows typing [Call]); "How was it?" Easy / Good / Hard, optional; "Done, back to list"; how-to tips; a one-line "why this exercise"; video; muscle map. Sets, reps and weight must be visible without scrolling on a 390 × 844 screen.

**Swap.** Lists other suitable exercises for that slot. "Just today" is the default; "From now on" changes the plan and adds the old exercise to a "swapped out" list that plan rebuilds and the 6-week refresh respect; Me shows the list with "Allow again". [Call]

**Calendar.** Month view with arrows and a Today button; Monday first; coloured dots plus text labels in the day panel. Tapping a day shows its contents.
- Gym day, today or later: workout letter, lighter-day note ("Fewer pulling and grip sets: climbing is the next day"), **Move** (then tap a new day; past days and days already containing gym are refused with a message), **Skip**, and the full exercise list on tap.
- Day without gym: **+ Add gym**. Climbing, dance and sport can be toggled on any day.
- Past day: what was done, or "missed". A completed workout opens read-only.
- **Change my usual week:** same grid, starting tomorrow or next Monday. Before saving it warns that one-off changes after that date are replaced. History and weights stay.

Using the calendar is optional. Today always works without it.

**Progress.** A line chart per exercise (weight, reps or seconds), workouts in the last 6 weeks, optional measurements: body weight, waist, hips, upper arm.

**Me.** Language, goals and style, body details, painful areas, food guide, backup, credits, and delete all data (with confirmation). Changing goals, painful areas or experience rebuilds the plan and keeps history.

**Look [Call].** As in the mockups: light theme, dark green accent, system font, touch targets at least 44 px, visible focus, text contrast at least 4.5:1, respects `prefers-reduced-motion` (first frame only).

## 6. Plan rules

Pure functions, separate from React, covered by tests. Numbers here are [Call] unless marked, chosen to be conservative.

### 6.1 Slots

Every workout: legs/hips, push, pull, focus 1, focus 2, core. Each person has two workouts, A and B, taking turns forever [Proposed].

| Slot | A | B |
|---|---|---|
| Legs, default | squat, goblet-squat, leg-press, hip-thrust, glute-bridge | romanian-deadlift, dumbbell-romanian-deadlift, cable-pull-through, seated-leg-curl |
| Legs, if Glutes is a focus | hip-thrust, glute-bridge, cable-pull-through | same as default B |
| Push, *Get stronger* | bench-press, dumbbell-bench-press, machine-chest-press, incline-push-up, tricep-pushdown | seated-dumbbell-press, machine-shoulder-press, incline-push-up, tricep-pushdown |
| Push, *Shape and tone* | seated-dumbbell-press, machine-shoulder-press, incline-push-up, tricep-pushdown | dumbbell-bench-press, machine-chest-press, push-up, incline-push-up, tricep-pushdown |
| Pull, *Get stronger* | seated-row, machine-row, one-arm-dumbbell-row | lat-pulldown, assisted-pull-up, machine-row |
| Pull, *Shape and tone* | lat-pulldown, assisted-pull-up, seated-row | one-arm-dumbbell-row, machine-row |
| Core | hanging-knee-raise (only if Climbing is a focus), plank, dead-bug | pallof-press, side-plank, dead-bug |

tricep-pushdown is the last resort for push when a shoulder hurts.

| Focus | A candidates | B candidates |
|---|---|---|
| Upper body | assisted-pull-up, lateral-raise, incline-dumbbell-press | incline-dumbbell-press, face-pull, rear-delt-fly |
| Climbing | dead-hang, scapular-pull-up, wrist-extension | pull-up (level 3), assisted-pull-up, farmer-carry, wrist-curl, face-pull |
| Glutes | split-squat, hip-abduction-machine, cable-kickback | step-up, cable-kickback, reverse-lunge |
| Back | seated-row, face-pull, machine-row | one-arm-dumbbell-row, rear-delt-fly, back-extension |
| Arms | bicep-curl, tricep-pushdown | hammer-curl, overhead-tricep-extension |
| Legs | leg-press, standing-calf-raise, bulgarian-split-squat | lying-leg-curl, split-squat, seated-leg-curl |
| Core | pallof-press, side-plank | dead-bug, plank |
| All-round | lateral-raise, split-squat, face-pull | face-pull, bicep-curl |

Focus slots by number of focuses chosen, in the order picked: one → that focus fills all; two → focus 1 then 2 in both workouts; three → A uses 1 and 2, B uses 3 and 1.

**Selection:** take the first candidate that (a) is not excluded by a painful area, (b) has level ≤ the person's level (just starting 1, a few months 2, about a year or longer 3), (c) is not already in this workout, (d) is not swapped out. If (d) alone empties a list, ignore (d). Prefer one not used in the other workout; allow a repeat if nothing else fits. If a focus list is exhausted, try the All-round list, then the core slot list, then leave the slot out and say so. Legs, push, pull and core never borrow from All-round; with several painful areas one of them may be left out, with an explanation. A throwaway simulation of these tables was run over every focus, style and level with each single painful area; keep that as a real test. Order in the workout is the order of the slots.

Every 6 weeks [Proposed] the app offers fresh extras. Accepting moves the focus and core slots to their next valid candidate; legs, push and pull stay. Declining asks again after 6 weeks.

### 6.2 Sets and reps

| | Legs, push, pull | Focus extras | Core and holds |
|---|---|---|---|
| Get stronger | 6 reps | 10 reps | 10 reps, or the hold time |
| Shape and tone | 10 reps | 12 reps | 12 reps, or the hold time |

3 sets for focus slots and for main lifts whose catalogue focus tags include a chosen focus; otherwise 2. All-round: 3 for mains, 2 for the rest. A test asserts that, for both sample profiles, at least 60% of sets serve the focus areas (the agreed aim is about two thirds) and that legs, push and pull appear in every workout. Bodyweight exercises ignore the rep table: they start at 10 reps, except push-up, scapular-pull-up and hanging-knee-raise at 5 and pull-up at 3. Holds start at 20 s (dead-hang) or 30 s (planks). farmer-carry is always 30 s; only its weight progresses.

### 6.3 First weight

`body weight × start fraction × experience × age factor`, rounded **down** to the exercise's step. Start fractions are in section 7 (female / male). Experience: 1, 1.2, 1.4, 1.6. Age factor: 0.85 from 50, else 1. Cap the body weight used at 100 kg. Barbells never go below the 20 kg bar; if the estimate is under 20 kg, skip to the next candidate in the slot. Any estimate that rounds to 0 becomes one step. A known weight from setup replaces the estimate at 90%, and makes that exercise eligible regardless of level and of the bar rule; a barbell still never goes below 20 kg. Height is used only for food.

### 6.4 Adjusting [Proposed, details Call]

Stored per exercise **and rep count** for loaded exercises (`seated-row@6` and `seated-row@10` are separate), per exercise for bodyweight and holds. When a loaded exercise first appears at a new rep count and another count has history, start from the most recently used one: weight × (1 + old reps / 30) ÷ (1 + new reps / 30), rounded down. A move to fewer reps keeps the old weight. So a style change never prescribes a 6-rep weight for 10 reps. Progress shows one line per exercise, labelled with reps.

- Ticked without touching the weight = done as planned at the planned weight. No feedback = Good.
- A changed weight becomes the base for next time, then feedback applies to it and the Good count restarts at 1.
- **Easy:** up one step. In the first 3 sessions of an exercise: up two steps.
- **Good:** twice in a row: up one step (three times if 50 or older).
- **Hard:** keep. Twice in a row: down one step, or 5% if larger.
- Any step change resets both counts. Not ticked = not done, nothing changes.
- During an exercise's first 3 sessions the feedback row is highlighted, still optional.
- **Bodyweight:** a "step" is 1 rep, from 5 (pull-up: 3) to 15. **Holds:** 5 s, from 10 to 60 s. At the bottom, two Hards in a row switch to the easier exercise from the next workout and say so: pull-up → assisted-pull-up, push-up → incline-push-up, scapular-pull-up → dead-hang, hanging-knee-raise → plank. At the top, offer the harder one where it exists (incline-push-up → push-up, glute-bridge → hip-thrust), otherwise stay there. If the replacement is already in the workout or excluded, use the slot's next valid candidate.
- **assisted-pull-up:** the number is help in kg, so "up" means less help. First value: 50% of body weight for females, 35% for males. At 0, offer to switch to pull-up.

Steps: barbell 2.5 kg; machine and cable 2.5 kg; dumbbell (per hand) 1 kg up to 10 kg, then 2 kg.

### 6.5 Warm-up

Screen text at the top of each workout: "5 minutes easy cardio first". Warm-up sets appear only for loaded legs, push and pull exercises in positions 1–3. Under 60 kg: 50% × 8, 75% × 5. From 60 kg: 40% × 8, 60% × 5, 80% × 3. Round to the step; barbell sets never below 20 kg; drop duplicates and any set at or above the working weight. They follow the weight live as it changes.

### 6.6 Schedule effects

- A and B alternate by **completed** workouts. Missed, moved or skipped workouts stay next in line. Never double up [Decided behaviour].
- Finishing with at least one exercise ticked completes the workout. With none ticked, the app asks and records nothing. After finishing, "Undo" is available until the next workout is begun.
- A workout is logged on the local date it is finished, planned or not. Only one workout per date counts for the calendar display; a second the same day is allowed.
- **Lighter days:** if tomorrow has climbing, exercises tagged pull or grip get one set fewer (minimum 1) at the **same weight**. If tomorrow has dance, the same for tag legs. Sport has no effect. Feedback counts as usual. [Call] Weight is not reduced because the same workout often falls on the same weekday, so a Friday before a Saturday climb would otherwise never progress.
- **After a break** since the last workout: 14+ days: 90% of the weight; 28+: 80%; 56+: 70% and first-3-sessions behaviour restarts. Bodyweight reps and holds scale too; help rises instead. The reduced value becomes the new target once ticked.
- Added after the final review [Call]: an exercise not done for 12 weeks (84 days) gets the 56+ day rule even if training went on. A last workout dated in the future is no break. Future days in the calendar show only a break there has already been.
- Unfinished workout [Call]: one begun on an earlier day with something ticked shows a notice: carry on, save it for that day, or start again. With nothing ticked it is dropped the next day, and a change of goals or painful areas replaces it at once. Just past midnight the numbers stay as they were shown.

### 6.7 Painful areas

Excluded by tag (section 7). Show: "Stop if it hurts. If pain lasts, see a doctor or physio." Not medical advice. This also appears at the end of setup.

## 7. Exercise catalogue

Ids are Workout Guide asset folder names; all 49 were checked to exist. Kind: B barbell, D dumbbell (weight per hand), M machine/cable, W bodyweight, H hold. Start = female / male fraction of body weight. Avoid: K knee, L lower back, S shoulder, E elbow, W wrist, F fingers. Tags drive focus share and lighter days.

| Id | Kind | Lvl | Start F / M | Avoid | Tags |
|---|---|---|---|---|---|
| squat | B | 2 | .35 / .45 | K L | legs glutes |
| goblet-squat (one dumbbell) | D | 1 | .12 / .15 | K | legs glutes |
| leg-press | M | 1 | .60 / .80 | K | legs glutes |
| hip-thrust | B | 1 | .40 / .45 | L | legs glutes |
| glute-bridge | W | 1 | | | legs glutes |
| romanian-deadlift | B | 2 | .35 / .40 | L | legs glutes back |
| dumbbell-romanian-deadlift | D | 1 | .10 / .12 | L | legs glutes |
| cable-pull-through | M | 1 | .15 / .18 | L | legs glutes |
| back-extension | W | 1 | | L | legs back |
| lying-leg-curl | M | 1 | .15 / .20 | | legs |
| seated-leg-curl | M | 1 | .18 / .22 | | legs |
| split-squat | D | 1 | .05 / .07 | K | legs glutes |
| bulgarian-split-squat | D | 2 | .05 / .07 | K | legs glutes |
| step-up | D | 1 | .05 / .07 | K | legs glutes |
| reverse-lunge | D | 1 | .05 / .07 | K | legs glutes |
| cable-kickback | M | 1 | .05 / .06 | | legs glutes |
| hip-abduction-machine | M | 1 | .30 / .30 | | legs glutes |
| standing-calf-raise | W | 1 | | | legs |
| bench-press | B | 2 | .25 / .40 | S E W | push upper |
| dumbbell-bench-press | D | 1 | .08 / .14 | S E | push upper |
| incline-dumbbell-press | D | 1 | .07 / .12 | S E | push upper |
| machine-chest-press | M | 1 | .20 / .35 | S | push upper |
| push-up | W | 2 | | S W | push upper core |
| incline-push-up | W | 1 | | W | push upper |
| seated-dumbbell-press | D | 1 | .06 / .10 | S E | push upper |
| machine-shoulder-press | M | 1 | .12 / .22 | S | push upper |
| lateral-raise | D | 1 | .03 / .05 | S | upper |
| lat-pulldown | M | 1 | .30 / .45 | S E | pull upper back climbing |
| assisted-pull-up | M | 1 | see 6.4 | S E F | pull grip upper back climbing |
| pull-up | W | 3 | | S E F | pull grip upper back climbing |
| seated-row | M | 1 | .25 / .40 | | pull upper back climbing |
| machine-row | M | 1 | .25 / .40 | | pull upper back climbing |
| one-arm-dumbbell-row | D | 1 | .12 / .18 | L | pull upper back climbing |
| face-pull | M | 1 | .10 / .14 | | pull upper back climbing |
| rear-delt-fly | D | 1 | .03 / .05 | S | upper back |
| bicep-curl | D | 1 | .05 / .09 | E | pull arms upper |
| hammer-curl | D | 1 | .05 / .09 | E | pull arms upper climbing |
| tricep-pushdown | M | 1 | .12 / .18 | E | arms upper |
| overhead-tricep-extension (one dumbbell) | D | 1 | .06 / .10 | E S | arms upper |
| dead-hang | H | 1 | | S F E | grip climbing upper |
| scapular-pull-up | W | 2 | | S F | pull grip climbing upper |
| wrist-curl | D | 1 | .04 / .06 | W E F | grip climbing |
| wrist-extension | D | 1 | .02 / .03 | W E | grip climbing |
| farmer-carry | D, held for seconds | 1 | .15 / .20 | L F | grip climbing |
| plank | H | 1 | | S | core climbing |
| side-plank | H | 1 | | S | core climbing |
| dead-bug | W | 1 | | | core |
| pallof-press | M | 1 | .08 / .10 | | core |
| hanging-knee-raise | W | 2 | | S F | core grip climbing |

Focus tag names: Upper body = upper; the rest match their names. Dead hang is a normal bar hang. No fingerboard in the first version: tendons adapt slowly and the users are not experts. [Call]

Per exercise the builder also writes: name, 3–5 tips, one-line "why" and muscle list, in both languages; frame order; video id. Tips are original text, not copied.

**Stand-in frames:** some sets change viewpoint between frames (lat-pulldown does). Where a quick look shows a jump, use a still or two matching frames. Do not spend time polishing them.

**Videos:** one short YouTube video per exercise from an established coach or physio, embed allowed (check via YouTube oEmbed and by playing it), ids in one file. Load the player only after a tap, from `youtube-nocookie.com`, with `referrerpolicy="strict-origin-when-cross-origin"`. Always show a "Search YouTube" link as the fallback. Offline: say a connection is needed. The owner watches the list once before release.

**Muscle map [Decided]:** `react-body-highlighter` 2.x (MIT), front and back, primary muscle darker than secondary. It has no separate lats; use `upper-back`. Same figure for everyone.

## 8. Food guide [Proposed]

One page, no tracking, no meal plans. Protein 1.6–2.0 g per kg (from BMI 30, use the weight at BMI 25). Maintenance calories: Mifflin-St Jeor × 1.5, rounded to 50 and labelled a rough estimate. Three example meals and a plate rule. Supplements: creatine 3–5 g daily (worth it), protein powder (convenient), caffeine (optional), vitamin D (if low; ask a doctor); skip BCAA, fat burners, testosterone boosters. Ask a doctor first if pregnant, with kidney disease, on medication or under 18. Under 18: hide the numbers.

## 9. Data

One versioned JSON object in `localStorage` key `gymrat`:
- `profile`, `language`
- `plan` (chosen exercise per slot in A and B, since when)
- `targets["id@reps"]`, or `targets["id"]` for bodyweight and holds (target, counts, sessions done, last date)
- `swappedOut[]` (exercise ids)
- `weeks[]` (start date, days per activity), `days[date]` (activities for one date, overriding the week)
- `sessions[]` (date, letter, entries: exercise id, sets, reps or seconds, weight, feedback)
- `draft` (the workout in progress, saved on every tap), `measurements[]`, `lastBackup`

Dates are local `YYYY-MM-DD` strings. Writes are synchronous after each change. If the stored data cannot be read, keep the raw text, never overwrite it, and offer "save the raw file", "restore a backup" or "start again". If a write fails, show an error. Ask for persistent storage once.

**Backup [Proposed]:** "Save backup" uses the share sheet with a JSON file, falling back to download. "Restore" validates the version and shape, then asks before replacing. A dismissible monthly reminder appears on Today.

## 10. Language [Decided]

Every visible string in English and Ukrainian, in typed dictionaries where a missing key fails the build. Use `Intl` for dates, decimals (42,5 кг) and plurals (1 підхід, 2 підходи, 5 підходів). Default from the phone's language, changeable in setup and Me. Videos are labelled "(англ.)". Layout must hold at 375 px wide in Ukrainian. The author writes the Ukrainian; **a fluent reader reviews it before release**. Only kg and cm.

## 11. Technology [Proposed]

React, TypeScript, Vite, plain CSS, Vitest. Runtime dependencies: React and `react-body-highlighter`. `vite-plugin-pwa` for the manifest and offline cache. Tabs are React state, no router. Charts are small hand-written SVG. Copy only the 49 needed drawing folders into the repository. Use a relative base path so it works under any repository name. GitHub Actions runs tests and build, then publishes Pages. An update takes effect on next launch, never mid-workout. App icon: simple, original.

**Credits screen and repository notice:** Workout Guide artwork by Bryl Lim, based on Everkinetic, CC BY-SA 4.0 with link, noting recolouring and frame selection; adapted artwork stays CC BY-SA 4.0. `react-body-highlighter`, MIT.

**Tests:** all of section 6, both sample profiles, every focus/style/experience combination (a valid workout always results, with each painful area too), calendar letters after move/skip/miss, DST and year boundaries, backup round trip, unreadable data.

**Manual check before release, on a real iPhone:** install, setup, airplane mode, a full workout in both languages, backup and restore, video playback.

## 12. Left to the builder

Component structure, file layout, CSS details, chart drawing, exact wording, icon, manifest values, choice of videos within the rules above.

## 13. Setup outside the code

Repository: `fipsher/gym-rat` on GitHub, private for now. GitHub Pages on a free plan needs it public; the owner decides when, and before that this document and the history are checked for anything personal. `.superpowers/` stays ignored (it contains the scraped sample photos).

Order of work: (1) this app with stand-in drawings, (2) good-quality animations, as their own design and plan.
