# Training day summary: design

Status: approved by the owner 2026-12-03.

**Why:** the day's name alone does not say what it trains.

**What:** two short lines, "Mostly: …" (up to three muscles) and "Also: …" (up to two more), on Today under the day's name, under "Next workout", and in the calendar for an upcoming gym day. English and Ukrainian, with the muscle names the app already has.

**How:** worked out from the exercises shown, so it follows swaps, painful areas, lighter days and "Short on time". A set counts 1 for an exercise's main muscles and ½ for the others. Nothing new is stored.

**Approaches:** calculated lines (chosen); a fixed sentence per theme (wrong after swaps); a muscle map of the whole day (pushes the list down, can be added later).

**Steps:** `dayMuscles` in `src/core/workout.ts` with a test; `DaySummary` in `src/ui/Today.tsx`, used by Today and Calendar, with tests; check at 375 px in both languages; ask before publishing.
