# Training Days Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the full-body A/B workouts with themed training days that follow the number of gym days, keep existing phone data, and add a full reset.

**Architecture:** `src/core/days.ts` holds the tables and builds a plan as a list of days, each a list of places. The rest of the core works on that list instead of six fixed slots. `src/core/migrate.ts` turns version 1 data into version 2 inside `parseData`, so phones and old backups take the same path.

**Tech Stack:** unchanged (React 19, TypeScript, Vite, Vitest). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-03-training-days-design.md` ("Spec N" below). Its tables in sections 3–5 are copied into code from there, not from memory. The first design still applies where the new one does not replace it.

## Global Constraints

- Work on branch `training-days`. **Never push to or merge into `main` without the owner's yes: every push to `main` goes live.**
- Runtime dependencies stay `react`, `react-dom`, `react-body-highlighter`.
- Every visible string exists in `en` and `uk`. No RPE, 1RM or "hypertrophy".
- Touch targets at least 44 px; layout holds at 375 px in both languages.
- Core functions are pure, with dates passed in as local `YYYY-MM-DD`.
- No personal data in the repository. Sample profiles are `strongClimber` and `shapeGlutes`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; the repo-local git identity stays.

## Review Focus

1. A phone updates with a half-ticked version 1 workout: ticks, weights and set counts are as they were, and Finish logs them as "Workout A". → Task 3
2. A version 1 backup restored after the update: converted, not refused. → Task 3
3. The usual week changes from 2 to 3 gym days with a workout half ticked: that workout is untouched; new days from the next one. → Task 2
4. Full reset, then closing and reopening the app: still at setup, and the old data does not come back from `gymrat-v1`. → Task 5
5. A painful shoulder on a chest day: at least five exercises, none that hurt, and the notice. → Tasks 1, 4

## Files

| File | Change |
|---|---|
| `src/core/days.ts` + test | new: tables, `planKind`, `gymDayCount`, `buildPlan`, `swapOptions`, `refreshExtras` |
| `src/core/select.ts` + test | keeps `rawFirstWeight`, `isEligible`, `extrasDue`; the slot code goes |
| `src/core/migrate.ts` + test | new: version 1 → 2 |
| `src/core/{types,data,dose,schedule,workout,fixtures}.ts` + tests | days and places instead of letters and slots |
| `src/store.tsx` + test | safety copy, `resetAll` |
| `src/ui/{Today,Calendar,Setup,Me,testing}.tsx`, `src/i18n/*` + tests | theme names, reset box |

---

### Task 1: Day tables and plan building

**Files:** Create `src/core/days.ts`, `src/core/days.test.ts`. Modify `src/core/types.ts` (add types only; old ones stay until Task 2).

**Interfaces, produces:**

```ts
type Place = 'squat'|'hip'|'hinge'|'oneLeg'|'glute'|'legPress'|'legCurl'|'calves'|'chest'|'incline'|'chestMore'|'shoulders'|'side'|'rear'
  |'pulldown'|'pullUp'|'row'|'rowMore'|'biceps'|'hammer'|'triceps'|'tricepsMore'|'grip'|'gripMore'|'core'|'hangingCore'
type Theme = 'fullBody'|'legsGlutes'|'legsCore'|'glutes'|'backArms'|'backLegs'|'back'|'backUpper'|'chest'|'chestShoulders'|'chestShouldersArms'|'shouldersArms'|'upperBody'
/** filled: from the fill list, because nothing in the place's own list was suitable. */
interface PlanItem { place: Place; main: boolean; id: string | null; filled?: true }
interface TrainingDay { theme: Theme; items: PlanItem[] }
interface DayPlan { days: TrainingDay[]; extrasSince: string }   // renamed Plan in Task 2

candidates: Record<Place, string[]>                              // spec 5
placeOf(id: string): Place                                       // first place whose candidates contain it
planKind(p: Profile): 'glutes' | 'upper' | 'balanced'            // spec 3
gymDayCount(weeks: Week[]): 1 | 2 | 3 | 4                        // week with the latest `from`; 0 → 2; over 4 → 4
buildDays(p, gymDays: number, swappedOut: string[], date: string): DayPlan
swapChoices(p, theme: Theme | 'A' | 'B', items: PlanItem[], index: number, swappedOut, date): string[]
refreshDayExtras(p, plan: DayPlan, swappedOut, date): DayPlan
liftsToAsk(p: Profile): string[]                                 // spec 8, Setup
```

`swapChoices` gives the place's own suitable candidates not in the day; if none, the fill list (both fill lists for `'A'`/`'B'`).

- [ ] **Step 1: Write the failing tests**

```ts
const ids = (d: TrainingDay) => d.items.map(i => i.id)
test('sample 1, two days', () => {
  const { days } = buildDays(strongClimber, 2, [], D)
  expect(days.map(d => d.theme)).toEqual(['chestShouldersArms', 'backLegs'])
  expect(ids(days[0])).toEqual(['bench-press', 'seated-dumbbell-press', 'incline-dumbbell-press', 'lateral-raise', 'tricep-pushdown', 'hanging-knee-raise'])
  expect(ids(days[1])).toEqual(['squat', 'assisted-pull-up', 'seated-row', 'romanian-deadlift', 'bicep-curl', 'dead-hang'])
})
test('sample 2, two days', () => {
  const { days } = buildDays(shapeGlutes, 2, [], D)
  expect(days.map(d => d.theme)).toEqual(['legsGlutes', 'backArms'])
  expect(ids(days[0])).toEqual(['squat', 'hip-thrust', 'romanian-deadlift', 'split-squat', 'cable-kickback'])
  expect(ids(days[1])).toEqual(['lat-pulldown', 'seated-row', 'seated-dumbbell-press', 'bicep-curl', 'tricep-pushdown', 'plank'])
})
test('themes per kind and day count', () => { /* the whole spec 3 table, 3 kinds × 4 counts */ })
test('kinds', () => {
  const k = (...focus: Focus[]) => planKind({ ...strongClimber, focus })
  expect([k('upper', 'glutes'), k('legs', 'arms'), k('allRound'), k('core'), k('core', 'back'), k('climbing')])
    .toEqual(['glutes', 'balanced', 'balanced', 'balanced', 'upper', 'upper'])
})
test('gym days', () => { /* no weeks → 2; [] → 2; 1 → 1; 5 → 4; two weeks: the later `from` wins even if it is in the future */ })
test('climbing puts grip work in other plans', () => { /* focus glutes+climbing, 2 days: backArms ends with place 'grip' 'dead-hang'; without climbing 'plank' */ })
test('every combination has at least 5 suitable, different exercises a day, and a squat without pain', () => {
  /* every focus pick (the `picks` helper from select.test.ts) × style × experience 0,1,2 × f 45 kg, f 60 kg, m 80 kg × 4 counts
     × no pain, each area, every pair; also after refreshDayExtras. Collect problems, expect []. Squat = squat or goblet-squat, only for no pain and before refresh. */
})
test('a painful shoulder fills a chest day and marks it', () => { /* strongClimber shoulder: day 0 has filled items, all isEligible */ })
test('swapped out stays out unless nothing is left', () => { /* ['squat'] → goblet-squat */ })
test('refresh keeps main lifts and moves extras to the next candidate', () => { /* shapeGlutes day 1 biceps: bicep-curl → hammer-curl; calves stay; extrasSince = date */ })
test('lifts to ask', () => {
  expect(liftsToAsk(strongClimber)).toEqual(['squat', 'bench-press', 'seated-row'])
  expect(liftsToAsk(shapeGlutes)).toEqual(['squat', 'hip-thrust', 'seated-row'])
  expect(liftsToAsk({ ...strongClimber, pain: ['knee'] })[0]).toBe('hip-thrust')
})
```

If the pair combinations leave a day under 5, lengthen a fill list with existing catalogue exercises, record it as a ruling and update spec 5.

- [ ] **Step 2:** `npx vitest run src/core/days.test.ts` → FAIL, module missing.
- [ ] **Step 3:** Implement. Tables exactly from spec 3–5, with the climbing replacements of spec 4 applied when a day is built. Reuse `isEligible`. Selection order: own list, then fill list; in each, prefer one not used on another day.
- [ ] **Step 4:** Run again → PASS. Full `npm test` and `npx tsc --noEmit` → PASS (old code is untouched).
- [ ] **Step 5:** Commit `feat: training day tables`.

### Task 2: The core works on days

**Files:** Modify `types.ts`, `select.ts`, `dose.ts`, `schedule.ts`, `workout.ts`, `data.ts`, `fixtures.ts` and their tests. Screens do not compile until Task 4; the gate here is `npx vitest run src/core`.

**Interfaces, produces:**

```ts
type DayName = Theme | 'A' | 'B'                    // 'A' and 'B' only from version 1
interface Plan { days: TrainingDay[]; extrasSince: string }
interface Session { date: string; day: DayName; entries: Entry[] }
/** sets: fixed count of a workout begun in version 1. */
interface PlanItem { place: Place; main: boolean; id: string | null; filled?: true; sets?: number }
interface Draft { date: string; day: DayName; short: boolean; profile: Profile; workout: PlanItem[]; items: Record<string, DraftItem> } // key = index
Data.version: 2
Item.index: number                                  // replaces slot
View { day: DayName; items: Item[]; missing: Place[]; lighter: Tag[]; adjusted: boolean; grip: boolean }

nextDay(d: Data): number                            // schedule.ts, spec 7
dayOn(d, date, today): number | null                // replaces letterOn, index into plan.days
hasGrip(ids: (string | null)[]): boolean            // any id in candidates.grip or gripMore
setsFor(p, item: PlanItem, ex): number; repsFor(p, main: boolean, ex): number; warmUp(ex, main: boolean, weight)
previewWorkout(d, dayIndex: number, date, today): View
editItem(d, index, patch, date); swapToday(d, index, id, date); swapForGood(d, index, id, date); optionsFor(d, index, date)
saveWeek(d, days: WeekDays, from: string, today: string): Data   // changeWeek, plus a rebuild when gymDayCount changed
```

Names from Task 1 become `buildPlan`, `swapOptions`, `refreshExtras`, `mainLiftsToAsk`. `SLOTS`, `LETTERS`, `Slot`, `Letter`, `Workout` go.

- [ ] **Step 1: Write the failing tests.** Convert the existing core tests to the new shapes without weakening an assertion; where a value changes, it must follow from the spec. Add:

```ts
test('days take turns by completed workouts', () => { /* 3-day plan: none done → 0; last session of plan.days[2] → 0; dayOn gives 0,1,2,0 on the next four gym days */ })
test('after a rebuild the next day shares no main lift with the last workout', () => {
  /* shapeGlutes 2 days, last session day 'A' with squat and hip-thrust → nextDay 1; last session theme still present → the one after it */
})
test('sets', () => { /* main → 3; extra serving a goal → 3; other extra → 2; allRound extra → 2; item.sets wins */ })
test('at least 60% of sets serve the goals, two days, both samples')
test('short on time keeps the first four and anything ticked')
test('a new week with another number of gym days rebuilds at once', () => { /* 2 → 3: plan.days.length 3, undo null, notices [] */ })
test('a new week with the same number keeps the plan, including From now on', () => {})
test('a half-ticked workout survives a change to three gym days', () => { /* todaysWorkout deep-equal before and after; finish logs it; next workout comes from the 3-day plan */ })
test('a changed week replaces a begun workout with nothing ticked')
test('From now on changes only that day of the plan; if the day is gone, only the workout in progress and the swapped-out list')
test('adjusted is true only with pain and a filled place')
test('missing lists places with no exercise')
```

- [ ] **Step 2:** `npx vitest run src/core` → the new and converted tests FAIL.
- [ ] **Step 3:** Implement. Validation in `data.ts`: `plan.days` is a non-empty list of days with known themes and places; draft item keys are indexes of `workout`; `profile.focus` must not be empty (closes a known gap).
- [ ] **Step 4:** `npx vitest run src/core` → PASS.
- [ ] **Step 5:** Commit `feat: plan, calendar and workout use training days`.

### Task 3: Data already on the phones

**Files:** Create `src/core/migrate.ts`, `src/core/migrate.test.ts`. Modify `data.ts`, `store.tsx`, `store.test.tsx`.

**Interfaces, produces:** `migrateV1(old: unknown): Data | null` (validates version 1 strictly with the old shape, moved here from `data.ts`; `null` if invalid). `parseData` returns `{ ok: true, data, migrated?: true }`. `loadData` copies the raw text to `gymrat-v1` when `migrated`, unless that key exists. `fullDataV1` (the old `fullData`, verbatim) lives in `fixtures.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
test('keeps everything that is history or a choice', () => { /* profile, targets, weeks, days, measurements, swappedOut, language, lastBackup, reminded equal fullDataV1; sessions same with day: 'A' instead of letter */ })
test('rebuilds the plan for the gym days of the usual week', () => { /* fullDataV1 has gym [1,4] → 2 days; undo null, notices [] */ })
test('a workout in progress keeps exercises, ticks, weights, sets and reps', () => { /* from a v1 draft of strongClimber with squat ticked at 2 sets: the view shows squat done, 2 sets, 6 reps; finish logs day 'A' */ })
test('its places come from its exercises, so Swap works')
test('version 1 data without setup migrates to empty version 2 data')
test('damaged version 1 is refused', () => expect(parseData(/* plan with unknown id */)).toEqual({ ok: false, reason: 'invalid' }))
test('version 3 is newerVersion')
// store.test.tsx
test('opening old data keeps a copy under gymrat-v1 and does not replace an existing copy')
test('unreadable old data stays untouched and shows recovery')
// Me.test.tsx is converted in Task 4; the restore of an old backup file is tested there
```

- [ ] **Step 2:** Run both files → FAIL.
- [ ] **Step 3:** Implement. Old slots map to `main: true` for legs, push, pull, else `false`; `place: placeOf(id)` (empty slots: legs → squat, push → chest, pull → row, others → core); `sets` by the old rule: all-round 3 for mains, else 2; focus slots 3; mains 3 if a tag is a chosen goal, else 2; core 2.
- [ ] **Step 4:** `npx vitest run src/core src/store.test.tsx` → PASS.
- [ ] **Step 5:** Commit `feat: carry version 1 data over`.

### Task 4: Screens and texts

**Files:** Modify `src/i18n/{en,uk,index}.ts`, `src/ui/{Today,Calendar,Setup,testing}.tsx` and all UI tests that name a workout.

**Interfaces, produces:** `useT().dayName(day: DayName, grip: boolean): string`; `t.place: Record<Place, string>` replaces `t.slot`. Calendar messages take a day name instead of a letter.

Theme names (English / Ukrainian): Full body / Усе тіло; Legs & glutes / Ноги та сідниці; Legs & core / Ноги та кор; Glutes / Сідниці; Back & arms / Спина та руки; Back & legs / Спина та ноги; Back / Спина; Chest / Груди; Chest & shoulders / Груди та плечі; Chest, shoulders & arms / Груди, плечі та руки; Shoulders & arms / Плечі та руки; Upper body / Верх тіла; with grip: Back & grip / Спина та хват; Back, legs & grip / Спина, ноги та хват; old: Workout A / Тренування A. `back` and `backUpper` share a name.

- [ ] **Step 1: Write the failing tests**
  - Today shows "Chest, shoulders & arms" and "Day 1 of 2"; after finishing, "Next workout: Back, legs & grip"
  - a version 1 workout in progress shows "Workout A" and no "Day"
  - painful shoulder: "Adjusted for your painful areas" on the chest day
  - Calendar: a gym day names its theme; Move, Skip and Add messages name it; a finished version 1 session reads "Workout A"
  - Change my usual week: choosing a third gym day shows the three day names before saving; afterwards the message is "You now have 3 training days: …"; with the same number, the old message only
  - Setup with two gym days: the summary lists both day names, and the stored plan has two days
  - restoring `fullDataV1` as a backup file works
  - both languages have a name for every `Theme` and `Place` (tsc enforces it; the "no jargon" test still passes)
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. Setup builds the plan with `gymDayCount` of the week just entered.
- [ ] **Step 4:** `npm test && npm run build` → PASS.
- [ ] **Step 5:** Commit `feat: show training days`.

### Task 5: Full reset

**Files:** Modify `src/store.tsx`, `src/ui/Me.tsx`, `src/i18n/{en,uk}.ts`, `src/app.css` if needed, tests.

**Interfaces, produces:** `clearData()` removes `gymrat` and `gymrat-v1` (Recovery uses it too). `useData().reset()` calls it, then sets `emptyData(language)` and saves it, so the language stays.

- [ ] **Step 1: Write the failing tests**

```ts
test('full reset asks, then removes everything but the language', async () => {
  /* data in uk and a gymrat-v1 copy; cancel confirm → nothing changed; accept → setup opens in Ukrainian,
     gymrat-v1 is null, stored() equals emptyData('uk'); reopen the app → still setup */
})
test('the reset box offers a backup first', async () => { /* "Save a backup first" starts the same save as Backup */ })
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the box of spec 8. English: title and button "Full reset"; text "Removes your plan, goals, weights, history, measurements and calendar from this phone, and starts setup again. Backup files you saved stay."; "Save a backup first"; confirm "Reset everything on this phone? This cannot be undone." Ukrainian: "Повне скидання"; "Видаляє з цього телефона план, цілі, ваги, історію, виміри та календар і починає налаштування заново. Збережені файли резервних копій залишаться."; "Спершу зберегти копію"; "Скинути все на цьому телефоні? Це не можна скасувати." The old "Delete all data" link and its texts go.
- [ ] **Step 4:** `npm test && npm run build` → PASS.
- [ ] **Step 5:** Commit `feat: full reset`.

### Task 6: Check in the browser, stop before publishing

- [ ] **Step 1:** Run the live version's data path for real: build `main` into a temporary folder, use it to set up and half-tick a workout, then serve the new build from the same address. Expected: the update takes over on relaunch, the workout in progress is intact, history is kept.
- [ ] **Step 2:** At 375 px in English and Ukrainian: Today, a chest day with a painful shoulder, Calendar, week editor, Setup summary, reset box. Expected: no sideways scrolling, targets at least 44 px, long Ukrainian names wrap.
- [ ] **Step 3:** Update the README if a sentence no longer fits. `npm test && npm run build` → PASS. Commit.
- [ ] **Step 4:** One fresh whole-branch review, one fix pass. Then stop and ask the owner before merging or pushing: it goes live.

---

## Spec coverage

| Spec | Task |
|---|---|
| 3, 4, 5 | 1 |
| 6 | 1, 2 |
| 7 | 2 |
| 8 | 4, reset 5 |
| 9 | 3, 5 |
| 11 | 1–6 |
