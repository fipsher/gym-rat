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

See README.md for installation and deployment. The dated plans and specs in
docs/superpowers/ explain prior decisions. Check current code and tests before
relying on a plan.

## Run and verify

Use Node 22 to match CI. Run commands from the repository root.

- Install locked dependencies with `npm ci`. Start Vite with `npm run dev`.
- Focus Vitest with a path, e.g. `npm test -- src/core/workout.test.ts`.
  The npm script sets `TZ=Europe/Kyiv` for calendar-sensitive tests.
- For code changes, run `npm test` and `npm run build` as CI does. The build
  runs TypeScript checks before Vite generates dist/. Edit source files only.
- For offline or installation changes, run `npm run preview` after building.
  Load the app online, then reload offline and check that a workout resumes.

GitHub Pages publishes pushes to main under /gym-rat/. Keep asset paths and
PWA scope relative. Preserve the update prompt so a new service worker cannot
interrupt an active workout. The Worker has a separate deployment.
