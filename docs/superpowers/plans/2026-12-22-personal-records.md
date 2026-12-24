# Personal records

First release • 22 December 2026

**Goal** — After Finish, show which exercises improved and the exact sets that earned those records. In Progress, let people look up their best performances offline, including workouts saved before this release.

## What the user sees

A lifter benches 60 kg for 8 reps, then 60 kg for 10 in the next session. The completion screen shows one compact section above the next workout.

> **New personal record**<br>
> **Bench press** · More reps at 60 kg<br>
> 10 reps · Previous best 8

Later they lift 62.5 kg for 6. Show “Heaviest set · 62.5 kg × 6” and “Previous best 60 kg × 10”. Keep both dimensions visible so the user can see what changed. Avoid implying that a heavier single beats a lighter set of ten on every measure.

- **Today** — Show at most one highlight per exercise in workout order. If several records qualify, use the priority below. Omit the section when nothing improved. Keep Undo accessible. No modal, sound or extra tap to finish.
- **Progress** — Add a collapsed Personal records section above the exercise charts. Show one row per exercise, newest record first, with localized name, all-time best set and date. Expand loaded exercises to see best reps or seconds at each recorded weight and the dates earned. This keeps lighter-load achievements discoverable. Hide the section until there is an eligible set.
- **First attempt** — Put the initial best in Progress. Reserve “new record” celebrations for improvements over a previous session. No celebration for matching a best or trying a new lighter weight.
- **Later** — Consider a small best-at-this-weight hint in the exercise screen after testing the two surfaces above. Defer estimated one-rep max, volume awards, streaks and badges.

## Scoring contract

Compare completed working sets within the same catalogue ID across all plans, goals and rep ranges. Use the logged units, including per-dumbbell and per-side conventions. Never double the load or add body weight. Group by exact saved kg, independent of later equipment increment changes.

| Exercise | Primary record | Secondary record at an existing load |
| --- | --- | --- |
| Barbell, dumbbell, ordinary machine | Highest kg | Most reps |
| Assisted pull-up | Least assistance in kg, including zero | Most reps at that assistance |
| Farmer carry | Highest kg per hand | Longest time at that load |
| Bodyweight | Most reps in one set | — |
| Timed hold | Most seconds in one set | — |

1. Read saved session entries only. Ignore warm-ups, drafts, skipped sets and Garmin recordings. Skip entries marked Pain. For partial sessions, Hard or Missed reps, count only the completed amounts saved by Finish. Never infer extra reps from the target.
2. Pair each `amounts[i]` with `weights?.[i] ?? value` for loaded exercises. The session summary can contain the minimum weight and minimum reps from different sets. Never combine those minima into a fictional performance.
3. For older entries without arrays, evaluate the uniform result once. Use `value` for bodyweight reps or hold seconds and `value` with `reps` for loaded lifts. A legacy carry with unknown duration can establish a weight best only. Display kg alone and omit it from duration comparisons. Ignore zero-set entries, nonpositive known amounts and nonpositive loads except zero assistance.
4. Process sessions by local date, then original array index for same-day ties. Preserve the original index for UI lookup. Compare the best candidates from the entire session against the history **before** it. Then update all bests. Equal scores retain the earliest date. For equal loads display the best known amount at that load.
5. Highlight a primary improvement first. Otherwise, among improved existing loads, highlight the hardest load improved (lowest assistance for assisted pull-ups). Show the previous best at that exact load. Save all improvements in the derived results. Count highlighted exercises once each.
6. Treat assisted and unassisted pull-ups as separate IDs. Keep records independent of the coaching engine. A top set can earn a record even when the next prescription stays unchanged.

## Implementation checklist

### 1. Core and fixtures

- [x] Write failing examples in `src/core/records.test.ts` using adjacent fixtures and explicit dates. Cover the matrix below.
- [x] Add a pure `recordsFor(sessions)` in `src/core/records.ts`. Reuse `byId`, `isLoaded` and `isHelp`. Return bests by exercise, bests by load and highlights by original session index. Include record kind, winning set, prior set and date. Keep labels out of core.
- [x] Sort a copy of indexed sessions, scan sets once and merge per-session candidates. Avoid rescanning the history for every exercise. Leave `seriesFor`, `finish`, targets and stored schemas unchanged. Derive results from sessions so undo, reset and backup restore need no synchronization.
- [x] Run `npm test -- src/core/records.test.ts`.

### 2. Completion and Progress

- [x] Add shared record formatting and components in `src/ui/Records.tsx`. Use `useT()` for names, dates, decimals and plurals. Add English and Ukrainian labels in `src/i18n/en.ts` and `src/i18n/uk.ts`. Make assistance, seconds and per-hand units explicit.
- [x] In `src/ui/Today.tsx`, use the latest saved session index only when its date matches today's completion screen. Never replay a previous session's highlights for a record-free second workout. Saving a past unfinished workout updates Progress without a celebration today.
- [x] In `src/ui/Progress.tsx`, render the all-time section separately from the existing rep-range charts. Use native disclosures and existing styles in `src/app.css`. Compute records only on relevant screens. Memoize by sessions reference if needed.
- [x] Add flow tests in `src/ui/Today.test.tsx` and `src/ui/Progress.test.tsx` using `useCleanApp()`, `openApp()` and `stored()`. Verify the displayed result and unchanged saved data shape.

## Acceptance examples

| History → latest session | Expected result |
| --- | --- |
| No history → 60 kg × 8, then 60 × 10 in one workout | Baseline 60 × 10, no celebration |
| 60 × 10 → 60 × 10 | No highlight, original date retained |
| 60 × 8 → 60 × 10 and 62.5 × 6 | One weight highlight, both load bests updated |
| 60 × 8 and 65 × 5 → 60 × 9 | Rep highlight at 60, headline remains 65 × 5 |
| 60 × 8 → 55 × 12 | New load baseline only |
| 60 × 8 → 65 × 6 and 55 × 10 | Show 65 × 6 exactly |
| 10 kg assistance × 6 → 0 kg assistance × 4 | Least assistance, zero displayed |
| Carry 20 kg × 30 s → 20 kg × 40 s | Duration highlight, no rep label |
| Pull-ups 5 → 6, plank 30 s → 35 s | Two distinct highlights |
| Heavier warm-up, pain entry or unfinished draft | No record from any of these |
| Same-day second session beats first, then Undo | Compare by index, restore earlier best after Undo |
| Restore older backup or save a backdated session | Recompute in date order without duplicate awards |

### 3. Release checks

- [x] Run `npm test` and `npm run build` under Node 22.
- [x] Check 375 px phone width in English and Ukrainian with long exercise names, fractional weights, multiple records and no records. Ensure disclosures are keyboard accessible and no result depends on color alone.
- [x] In production preview, load online, go offline, complete a record, reload, check Progress and undo. Confirm the result disappears and the previous best returns without Garmin or video access.
