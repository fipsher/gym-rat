# App and content

## React and persistence

- Keep screens in src/ui/ and shared styles in src/app.css. Reuse controls
  from src/ui/common.tsx. Check changed screens at phone width in both languages.
- Use `useData()` and its functional `update` for persistent app state. The
  provider in src/store.tsx handles saving, failed writes and cross-tab updates.
  Preserve the recovery path for unreadable data. Starting fresh could overwrite
  the user's only copy.
- Keep Garmin credentials in the separate `gymrat-garmin` store and the OpenAI
  key in `gymrat-gpt`. Backups must exclude credentials and clear undo state. Check src/store.test.tsx for
  changes to backup, reset or storage behavior.
- For flow tests use `useCleanApp()` and `openApp()` from src/ui/testing.tsx.
  Choose `gymDayData()` when Today should show a workout. Exercise controls
  through user events and use `stored()` to verify persisted results.
- Use e2e/ only for journeys that need a real browser, such as reloads, offline
  use and layout. Start them with `setUp()` from e2e/testing.ts.

## Languages and exercises

- Add interface copy to both src/i18n/en.ts and src/i18n/uk.ts. Use `useT()`
  for labels, exercise text, numbers, dates and plural forms. Ukrainian has
  a distinct few form.
- When adding a catalogue ID, supply exercise text in both src/content/en.ts
  and src/content/uk.ts, a video in videos.ts alongside them, and both pictures
  below. Run `npm test -- src/content src/i18n src/core/catalogue`.
- Each exercise has an animation, public/demo/<id>.webp, and a still picture,
  <id>-still.webp. Every phone downloads the whole folder for offline use, so
  keep an animation under 400 KB. The background is transparent and must read
  on light and dark cards. Keep the credits in public/demo/LICENSE.txt true.
- For changed video links, run `node scripts/check-videos.mjs` with network
  access. Keep the written instructions and animations usable offline.
