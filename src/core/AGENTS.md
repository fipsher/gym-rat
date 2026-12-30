# Training rules and saved data

## Where changes belong

- The workout lifecycle is split by subject. draft.ts holds the workout in
  progress, view.ts works out what a workout asks for, swap.ts exchanges
  exercises, extra.ts adds ones the plan does not have, and workout.ts finishes a workout and undoes that. pain.ts handles
  Pain marks, plan.ts changes the plan, past.ts logs an earlier day and
  correct.ts corrects a saved one. advice.ts reads Claude's answer and applies it.
- These files call schedule.ts for calendar decisions, days.ts for plan
  construction, select.ts for eligibility, dose.ts for sets and loads, and
  progress.ts for feedback. Keep these rules independent of React and return
  structured results for the UI to translate.
- Use dates.ts for local YYYY-MM-DD values and day arithmetic. Monday is 0.
  Derive today from the local calendar. UTC arithmetic inside the helpers
  avoids daylight-saving shifts.
- Add adjacent Vitest cases using fixtures.ts, the helpers in testing.ts and
  explicit dates. For selection changes, cover pain exclusions and what happens
  when no eligible replacement exists. For plan changes, check a partially
  completed draft as well as a fresh workout.

- The form of Claude's answer is described to Claude in `claude.ask` in both
  languages, checked in advice.ts and given to GPT as a schema in gpt.ts. Change
  them together. Treat the
  answer as untrusted input: refuse what is unsafe and say why.

## Compatibility

- Treat exercise IDs as persistent keys. Renaming or deleting one can invalidate
  saved plans, targets and history. Account for existing records and backups.
- For saved fields, review `Data` in types.ts, `emptyData` and `parseData` in
  data.ts, shared validators in checks.ts and migration in migrate.ts. Shared
  checks also run on version 1 input. Keep older saves readable through
  optional fields, defaults or an explicit migration.
- Test old and current payloads, malformed input and newer versions when
  changing parsing. Preserve completed draft items and distinguish an unreadable
  save from an empty store. Run `npm test -- src/core src/store.test.tsx`.
