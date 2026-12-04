# Progression, Variety and Day Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reps-then-weight progression, a steady rhythm of exercise variety, and quick day navigation in the Progress Garmin month.

**Architecture:** Rules live as pure functions in `src/core/` (`dose.ts`, `progress.ts`, `workout.ts`, `days.ts`, `select.ts`) with Vitest tests; screens in `src/ui/` (`Today.tsx`, `Progress.tsx`, `Garmin.tsx`). Stored data gains only optional fields, validated in `src/core/checks.ts` / `data.ts`; no migration.

**Tech Stack:** React 19, TypeScript, Vitest + jsdom, Vite.

**Spec:** `docs/superpowers/specs/2026-12-04-training-variety-design.md`

## Global Constraints

- Rep ranges: Stronger main 6–8, extras 10–12; Shape main 10–12, extras 12–15. The bottom equals today's `repsFor` value, so target keys `<id>@<bottom>` do not change.
- Double progression applies to loaded exercises (`isLoaded`) except `farmer-carry` and `assisted-pull-up`; those and bodyweight/holds keep today's rules.
- No migration: new fields are optional (`Target.reps?`, `Entry.low?`, `Plan.mainSince?`); old data and backups validate and behave as before.
- Extras rotate after 28 days; main-lift variant offer after 56 days; both only when nothing is ticked in the current workout; both clear Undo.
- Every visible string in `en` and `uk`, plain words. Touch targets ≥ 44 px; layout holds at 375 px in both languages.
- Nothing Garmin is visible unless connected (day navigation lives in `GarminMonth`).

## Review Focus

1. A target stored before this change (no `reps`) shows the bottom of the range and progresses from there — Task 1 test `old target without reps starts at the bottom`.
2. Switching style (Stronger ↔ Shape) mid-plan must not reuse a rep count outside the new range — Task 1 test `reps outside the range are clamped`.
3. Opening Today with a workout half ticked when rotation or the variant offer is due changes nothing until the workout is finished — Task 3 and Task 4 tests `nothing changes while something is ticked`.
4. Stepping days across a month edge (1 Dec ← 30 Nov) moves the month and fetches it once — Task 5 test `previous day from the 1st opens the previous month`.
5. A variant that hurts (pain) or is swapped out is never offered — Task 4 test `no offer for a painful or swapped-out variant`.

---

### Task 1: Reps, then weight

**Files:**
- Modify: `src/core/types.ts` (`Target.reps?: number`, `Entry.low?: number`)
- Modify: `src/core/checks.ts` (targets: `reps: maybe(num)`; entries: `low: maybe(num)`)
- Modify: `src/core/dose.ts` (add `repRange`)
- Modify: `src/core/progress.ts` (`applyResult`)
- Modify: `src/core/workout.ts` (`view` shows current reps; `finish` passes reps and writes `low`)
- Test: `src/core/progress.test.ts`, `src/core/workout.test.ts`, `src/core/data.test.ts`

**Interfaces:**
- Produces: `repRange(p: Profile, main: boolean, ex: Exercise): { low: number; high: number } | null` — null when double progression does not apply. `repsFor` stays and returns `low` (or 0) so keys are unchanged.
- Produces: `applyResult(ex, prev: Target, r: { value: number; reps: number; changed: boolean; feedback?: Feedback }, ctx: { date: string; goodsNeeded: 2 | 3; range: { low: number; high: number } | null })` → `{ target: Target; event? }`. With `range` null it behaves exactly as today.
- Produces: `Item.reps` is the current reps (`clamp(target.reps ?? low, low, high)`, back to `low` after a restart); `Item.low` = range bottom (or `Item.reps` when no range).

- [ ] **Step 1: Write failing tests** in `progress.test.ts` (range 6–8 for `bench-press`, start 50 kg, 6 reps):
  - `good adds a rep`: Good → `{ value: 50, reps: 7 }`.
  - `good at the top steps the weight and resets reps`: reps 8, Good → `{ value: 52.5, reps: 6 }`.
  - `from 50 years the weight step needs two goods at the top`: goodsNeeded 3, reps 8: Good → `{ value: 50, reps: 8, good: 1 }`; Good again → `{ value: 52.5, reps: 6 }`.
  - `easy steps the weight and keeps reps`: reps 7, sessions 5, Easy → `{ value: 52.5, reps: 7 }`; sessions 1 → `value: 55`.
  - `hard keeps, two hard lower the weight and keep reps`: reps 7 → Hard `{50,7,hard:1}`, Hard `{47.5,7}`.
  - `typed weight keeps reps`: changed to 45, Good, reps 7 → `{ value: 45, reps: 8 }`.
  - `no range keeps today's rules`: existing tests pass unchanged with `range: null`.
  In `workout.test.ts`: `old target without reps starts at the bottom` (target `bench-press@6` without `reps` → item reps 6); `reps outside the range are clamped` (target reps 12 at `bench-press@6` → item reps 8); `a restart resets reps` (last done 60 days ago, reps 8 → item reps 6); `finish records reps done and low` (entry `{ reps: 7, low: 6 }`, target `reps: 8`).
  In `data.test.ts`: data with `targets['squat@6'].reps = 7` and an entry with `low: 6` is valid; without them still valid.
- [ ] **Step 2: Run** `npx vitest run src/core` → the new tests FAIL.
- [ ] **Step 3: Implement.** Ranges per the Global Constraints. Age rule: with `goodsNeeded` 3, only the weight step at the top waits for a second Good at the top (count in `good`); rep steps happen on every Good. Easy in the first 3 sessions keeps today's two steps.
- [ ] **Step 4: Run** `npm test` → PASS (update existing Today/Calendar test expectations only where the shown reps now legitimately differ, and say which in the report).
- [ ] **Step 5: Commit** `feat: add reps before weight`.

### Task 2: Progress lines follow the range

**Files:** Modify `src/core/progress.ts` (`seriesFor`), `src/ui/Progress.tsx` (`Line`), i18n if text changes. Test: `src/core/progress.test.ts`, `src/ui/Progress.test.tsx`.

**Interfaces:** Consumes `Entry.low?` (Task 1). `Series` gains `last: { sets: number; reps: number }`; `Series.reps` now means the range bottom.

- [ ] **Step 1: Failing tests:** `entries 6, 7, 8 reps with low 6 make one line` (one series `bench-press@6`, 3 points); `old entries without low keep their reps as the line` (existing test unchanged); UI: the card text shows the latest `3 × 8 reps` with the from–to weight.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (key `${id}@${low ?? reps}`; title uses the range bottom as today). **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: keep one progress line while reps grow`.

### Task 3: Extras rotate by themselves every 4 weeks

**Files:** Modify `src/core/select.ts` (`extrasDue`: 28 days), `src/core/types.ts` (`Notice.kind` adds `'rotated'`), `src/core/checks.ts` (notice kinds), `src/core/workout.ts` (add `rotateIfDue`; remove `declineExtras`, keep `acceptExtras` only if still used), `src/ui/Today.tsx` (`Notices`), i18n. Test: `src/core/workout.test.ts`, `src/ui/Today.test.tsx`.

**Interfaces:**
- Produces: `rotateIfDue(d: Data, date: string): Data` — returns `d` itself (same reference) unless `extrasDue` and nothing is ticked in `draftOn(d, date)`; otherwise the plan from `refreshExtras`, `undo: null`, and one `{ kind: 'rotated', from, to }` notice per extra that changed (replacing older `rotated` notices).
- Today calls it in an effect on mount and date change: `update(d => rotateIfDue(d, date))` only when it would change something (compare references to avoid a save loop).

- [ ] **Step 1: Failing tests:** `extras rotate after 28 days` (extrasSince 28 days ago → extras differ, main lifts equal, `extrasSince` = date, notices list each change); `not before 28 days` (27 → same reference); `nothing changes while something is ticked`; UI: Today shows "New this month: Rear delt fly instead of Face pull" (one line per change, English and Ukrainian) with "OK" that removes those notices; the old "Six weeks with the same extras" prompt is gone.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Copy: en `New this month: ${to} instead of ${from}.`; uk `Новинка цього місяця: ${to} замість ${from}.` One tip lists all rotated pairs; one "OK" dismisses them all.
- [ ] **Step 4: Run** `npm test` → PASS. **Step 5: Commit** `feat: rotate extras every four weeks`.

### Task 4: Main-lift variant every 8 weeks

**Files:** Modify `src/core/types.ts` (`Plan.mainSince?: string`; `Notice.kind` adds `'variant'`), `src/core/checks.ts`/`data.ts` (`mainSince: maybe(isDate)`, notice kind), `src/core/progress.ts` (add `variantOf` table, spec §4 verbatim), `src/core/workout.ts` (add `offerVariants`, `acceptVariant`; `buildPlan`/`refreshExtras` keep `mainSince`), `src/core/days.ts` if `buildPlan` sets `mainSince`, `src/ui/Today.tsx`, i18n. Test: `src/core/workout.test.ts`, `src/ui/Today.test.tsx`.

**Interfaces:**
- Produces: `variantOf: Record<string, string>` (spec §4 table).
- Produces: `offerVariants(d: Data, date: string): Data` — same reference unless `daysBetween(plan.mainSince ?? plan.extrasSince, date) >= 56` and nothing is ticked; then sets `plan.mainSince = date` and adds at most one `{ kind: 'variant', from, to }` notice per training day. Per day: the main lift with a `variantOf` entry that is eligible (`isEligible`), not in `swappedOut`, not already on that day; among several, the one first in the day's order. [Call: "longest in the plan" is not tracked, so first in order; alternation over blocks comes from switching back.]
- Produces: `acceptVariant(d: Data, n: Notice): Data` — like `acceptHarder`: replaces `n.from` with `n.to` on days that have `from` and not `to`, removes the notice, `undo: null`.
- Today runs `offerVariants` in the same effect as Task 3 (after `rotateIfDue`).

- [ ] **Step 1: Failing tests:** `offers a variant after 56 days` (squat → leg-press, `mainSince` = date); `mainSince missing uses extrasSince`; `no offer for a painful or swapped-out variant` (knee pain blocks leg-press if it avoids knee — use whichever pair the catalogue's `avoid` blocks; swappedOut blocks); `nothing changes while something is ticked`; `accept swaps the lift on that day only where free`; `keep removes the notice and the plan stays`; UI: "8 weeks of Squat. Switch to Leg press for the next 8 weeks?" with "Switch" and "Keep", and the Ukrainian text.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Copy: en `8 weeks of ${from}. Switch to ${to} for the next 8 weeks?`, buttons `Switch` / `Keep`; uk `8 тижнів ${from}. Замінити на ${to} на наступні 8 тижнів?`, buttons `Замінити` / `Залишити`.
- [ ] **Step 4: Run** `npm test` → PASS. **Step 5: Commit** `feat: offer a main-lift variant every eight weeks`.

### Task 5: Day navigation in the Garmin month

**Files:** Modify `src/ui/Garmin.tsx` (`GarminMonth`), `src/app.css`, i18n. Test: `src/ui/Garmin.test.tsx`.

**Interfaces:** Consumes the existing `month`/`sel` state and `go(first)`. Produces nothing for later tasks.

- [ ] **Step 1: Failing tests:**
  - `week strip shows Monday to Sunday of the selected day` (7 buttons; today `aria-pressed`; days after today disabled; a gym day has the dot).
  - `tapping a chip selects that day` (panel title changes).
  - `previous and next day buttons move one day and stop at today` (› disabled on today).
  - `previous day from the 1st opens the previous month` (sel 2026-12-01 → ‹ → panel shows 30 November, month bar "November 2026", the month is fetched once).
  - `Today button shows only away from today and returns to today`.
  - Ukrainian labels render.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** A single `select(date: string)` helper sets `sel` and, when the month differs, the month (fetch follows from the existing effect). Strip: weekday short names from the existing locale formatter, chips `button` with `aria-pressed`, min-height 44 px, 7 equal columns with 2 px gaps. Title row: ‹ title › and "Today" (en `Today`, uk `Сьогодні`; aria-labels en `Previous day`/`Next day`, uk `Попередній день`/`Наступний день`). Swipe on the strip: pointer down/up with |dx| > 40 px moves a week (±7 days, clamped to today).
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat: pick a day in Progress with a week strip`.

### Task 6: Finish

- [ ] **Step 1:** `npm test && npm run build` → all pass.
- [ ] **Step 2:** Browser check, `preview` from `.claude/launch.json`, 375 px, en and uk, with made-up data: Today shows growing reps after finishing a session; a rotated-extras tip and a variant offer (data with old `extrasSince`); Progress week strip, day buttons and Today button. Restore any changed local data.
- [ ] **Step 3:** Ask the owner before any push.
