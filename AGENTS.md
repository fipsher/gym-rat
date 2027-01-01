# Gym Rat

Gym Rat is a mobile-first React and TypeScript workout coach. The installed app
must support a full workout offline. Videos and optional Garmin sync need a
connection. Keep the main workout flow independent of both.

## Find the relevant guide

Apply this file throughout the repository and read the nested guides for the
files you change. Paths in all guides are relative to the repository root.

- [App and content](src/AGENTS.md) covers React, storage, localization and media.
- [Core](src/core/AGENTS.md) covers training rules, dates and saved data.
- [Garmin Worker](worker/AGENTS.md) covers the proxy and its tests.
- [Widget](widget/AGENTS.md) covers the Scriptable widget for the iPhone.

See README.md for installation and deployment. The dated plans and specs in
docs/superpowers/ explain prior decisions. Check current code and tests before
relying on a plan.

## Run and verify

Use Node 22 to match CI. Run commands from the repository root.

- Install locked dependencies with `npm ci`. Start Vite with `npm run dev`.
- Focus Vitest with a path, e.g. `npm test -- src/core/workout.test.ts`.
  The npm script sets `TZ=Europe/Kyiv` for calendar-sensitive tests.
- For code changes, run `npm run lint`, `npm test` and `npm run build` as CI
  does. The build runs TypeScript checks before Vite generates dist/. Edit
  source files only.
- `npm run e2e` builds the app and runs the Playwright tests in e2e/ at phone
  size, including a workout that resumes offline. Run it for changes to screens,
  storage, offline use or installation. If Chromium is missing, run
  `npx playwright install chromium` first.

## Keep files easy to read

- Keep code files, tests included, under 500 lines and functions under a
  complexity of 20. The linter enforces both. Split by subject before a file
  reaches the limit. Translations and exercise text are exempt.
- .oxlintrc.json lists the older files that exceed a limit. Remove a file from
  the list when you fix it. Do not add files to it.
- Keep new lines under about 160 characters, except for text and data tables.
- When a lint rule must be broken, disable it for one line and give the reason.

## Pull requests

The owner does not review pull requests. The agent that opens one does this:

1. Review the full diff for errors and for rules in these guides. Fix what you find.
2. Check the result in the running app as a user would, at phone width. Compare
   it with what was asked for. Passing tests are not enough for a changed screen.
3. Merge when CI passes and no comment or problem is open. A merge publishes the app.

## Publishing

GitHub Pages publishes pushes to main under /gym-rat/. Keep asset paths and
PWA scope relative. Preserve the update prompt so a new service worker cannot
interrupt an active workout. The Worker has a separate deployment.
