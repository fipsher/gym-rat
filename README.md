# Gym Rat

A gym coach that runs in the browser and installs on an iPhone. It builds each workout from your goal, your week and what hurts, says what weight to use and why, and adjusts as you report how it felt. English and Ukrainian. Works offline, except the coach videos.

The app has no account of its own. Everything you enter stays in the browser's `localStorage` on your phone, so save a backup now and then (Me → Backup). The optional Garmin connection goes through a small Worker that stores nothing (see Garmin proxy below). With Garmin connected, Copy for Claude in Progress puts a summary of your workouts, plan and Garmin numbers on the clipboard; the app sends it nowhere. Paste it into Claude, copy the answer, and tap Paste Claude’s answer: the app shows what would change in your next workouts and changes the plan when you apply it.

With an OpenAI API key (Me → GPT), Ask GPT in Progress does the same without copying: the phone sends the summary straight to OpenAI and shows the answer in the same way. It works with or without Garmin. The key stays on the phone and is not in backups. OpenAI bills the API apart from a ChatGPT subscription; some ChatGPT Pro plans include monthly API credits.

The advice is general. It is not from a doctor or a personal trainer.

## Install on an iPhone

Open the site in Safari, tap Share, then Add to Home Screen. Set it up from the Home Screen icon: the installed app keeps its own data, apart from Safari's.

## Run it

Needs Node 22.

```sh
npm ci
npm run dev      # development
npm run lint     # code rules
npm test         # tests
npm run e2e      # browser tests; first run: npx playwright install chromium
npm run build    # production files in dist/
npm run preview  # serve dist/, including offline support
```

`node scripts/check-videos.mjs` checks that every coach video still exists.

## Publish

Every push to `main` runs the tests, builds, and publishes to GitHub Pages: https://fipsher.github.io/gym-rat/

## Garmin proxy

The Worker in `worker/` passes Garmin requests through and stores nothing. The owner deploys it with `npx wrangler deploy`; its address is `PROXY` in `src/garmin.tsx`. The owner's Garmin Personal API key stays on the phone; it goes through the Worker to Garmin only to get a token, is stored nowhere else, and is not in backups.

## iPhone widget

Me → Widget explains the setup. The widget is a script for the free [Scriptable](https://scriptable.app) app, in `widget/`. The app copies the plan to the clipboard and opens Scriptable, which loads it. After a workout, Copy results in the widget and Paste workout in Gym Rat bring the sets, weights and feedback back. Nothing goes through a server. The optional Garmin key is typed into the script, stays in the phone's keychain and goes straight to Garmin.

## Licences

- Exercise animations: made with MakeHuman models, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). See `public/demo/LICENSE.txt`.
- Packages that ship with the app: `public/LICENSES.txt`.
- Videos belong to their authors and play from YouTube.
