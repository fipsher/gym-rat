# Garmin import: design

Status: approved by the owner 2026-12-03, including every [Call] below. Date: 2026-12-03.

Labels, as in the main design: **[Decided]** = the owner said it or picked it. **[Proposed]** = shown to the owner and not objected to. **[Call]** = the author's decision, first seen here.

## 1. Intent

The owner wears a Garmin watch, but not carefully: sometimes it is only switched on for a workout, sometimes not at all. They want Gym Rat to use what the watch knows, without depending on it:

- see sleep, HRV, Body Battery and resting heart rate for each day of a month, next to their gym days;
- after a workout, attach the Garmin recording of it (time, heart rate, calories);
- be offered an easier workout when they have recovered badly.

**Success:** with Garmin connected, the owner checks the month in Progress, gets a sensible offer on a bad morning, and never loses or corrupts a workout because the watch data was wrong or missing. With Garmin not connected, the app looks and behaves exactly as now.

## 2. Goals, non-goals, anti-goals

**Goals**
- [Decided] Nothing about Garmin is visible unless it is set up. [Proposed] The one exception is a "Garmin" row in Me, because setup needs a way in.
- [Decided] A button after a workout finds that workout's Garmin recording.
- [Decided] Charts of each day of the month, in Progress (mockup A).
- [Decided] On a poor-recovery day the app **offers** an easier workout; the owner taps to accept.

**Non-goals**
- Garmin's own Training Readiness score. The Personal API does not provide it (not in Garmin's endpoint list; reported to answer 404). Gym Rat makes its own recovery call (section 6).
- Sending workouts to the watch. The Personal API is read-only.
- Reading sets, reps or weights from Garmin. Gym Rat's log is always the record.
- Making workouts harder on good days.
- Accounts, a database, or Garmin data for anyone but the person holding the key.
- Steps, stress, weight and other Garmin measures. [Call] Easy to add later; not asked for.

**Anti-goals**
- A missing or wrong watch reading changing a workout without the owner's tap.
- Garmin errors appearing on Today. Today must work exactly as now when Garmin is down, offline or expired.
- Guessing: a day without data is shown as empty, never filled in or averaged in.
- Losing or altering workout history because of a Garmin match.
- The Garmin key ending up in a backup file, the repository or the proxy's logs.

## 3. Constraints

- [Decided, main design] Static site on GitHub Pages, data in `localStorage`, public repository: **no personal data or secrets committed**. The proxy URL is not a secret; the key is.
- [Decided] Garmin Personal API with a key the owner creates in Garmin Connect (it lasts 30 days to one year). Per Garmin, it is for personal use, not for commercial apps serving many people.
- Garmin's token endpoint refuses browser calls (tested: the cross-origin check answered 403 with no CORS headers), so a proxy is required.
- [Decided] The proxy is a Cloudflare Worker on the free plan (100,000 requests a day, 10 ms CPU per request; waiting for Garmin does not count).
- Garmin publishes no rate limits. Range calls are limited to 31 days (sleep, Body Battery) or 1 year (daily summaries); HRV's limit is not stated, so the app asks for at most 31 days per call.
- The app runs on `fipsher.github.io`. Every site published from that GitHub account shares this origin and can read its `localStorage`, including the Garmin key.

## 4. Approaches

How the app reaches Garmin. **[Decided] Option 1.**

1. **Key on the phone, proxy stores nothing (chosen).** The owner pastes the key into Me. The app keeps it in its own storage, exchanges it for a 24-hour token through the proxy, and fetches data when opened. The proxy only forwards allowed calls. No secrets in Cloudflare, anyone else can connect their own key, fits "no accounts, each phone is independent". Cost: the key sits in browser storage, readable by any script running on the origin; it is read-only and can be deleted in Garmin Connect.
2. **Key in the Worker.** The key is a Cloudflare secret and the phone holds a made-up password. A leaked password is easier to contain but still opens the data; one secret per person; renewing the key means editing Cloudflare.
3. **Worker collects and stores history on a schedule.** Health data in a database to look after, for little gain: option 1 can fetch missed days later.

Where the charts go. **[Decided] Mockup A**: a month of charts in Progress, a day's numbers when a day is tapped; Calendar unchanged. Rejected: numbers in each Calendar cell (one measure at a time, trends hard to see); both.

Poor recovery. **[Decided]** Offer, the owner taps. Rejected: changing the workout by itself (a bad reading would cut a workout).

## 5. How it works

### 5.1 The proxy [Call]

A Cloudflare Worker, about 30 lines, in `worker/` in this repository, with its own `wrangler.toml`. The owner deploys it once with `npx wrangler deploy` and their own Cloudflare login; the app has no new npm dependency.

- Accepts requests only from the app's origin (`https://fipsher.github.io`) and the local dev origin, answering CORS preflight for those.
- Forwards only these calls to `https://personal.connectapi.garmin.com`, passing the `Authorization` header through untouched:
  - `POST /personalapitoken-service/personal-api/personal-api-key/token`
  - `GET /usersummary-service/v2/dailysummaries`
  - `GET /sleep-service/sleep/dailySleepSummariesByDate`
  - `GET /hrv-service/hrv/daily/{from}/{to}`
  - `GET /activitylist-service/activities/search/activities`
  Anything else gets 404 from the proxy.
- Stores nothing, logs no headers or bodies, sends `Cache-Control: no-store`, and adds CORS headers to every answer including errors.
- The origin check is not security (a script can fake it); it keeps casual visitors from using the free request allowance. The key itself is what protects the data.
- The Worker's address is a constant in the app. Choose a `workers.dev` subdomain that does not reveal anything personal, since the repository is public.

### 5.2 Storage [Proposed, details Call]

A second `localStorage` entry, `gymrat-garmin`, separate from the main data:

```ts
interface GarminStore {
  key: string
  token?: { value: string; expires: number } // from the JWT's exp claim
  days: Record<string, GarminDay>            // by local date
  answered?: string                          // date the easier-workout offer was answered
}
interface GarminDay {
  sleepMin?: number       // sleepTimeSeconds / 60
  hrv?: number            // lastNightAvg, ms
  hrvLow?: number         // baseline.balancedLow
  hrvHigh?: number        // baseline.balancedUpper
  battery?: number        // bodyBattery.maxValue (see 5.3)
  restingHr?: number      // heartRate.restingValue
}
```

- Not in backups, because days can be fetched again and the key must not travel in a file. Restoring a backup keeps the connection.
- "Delete all data" in Me, and "Start again" on the recovery page, remove it (`clearData` already removes the main entries).
- "Disconnect" in Me removes the whole entry.
- If the entry is unreadable, the app behaves as not connected and removes it.
- A day older than 400 days is dropped when saving. [Call] Keeps storage small; the charts show one month at a time.

**Matched recordings are saved with the workout**, so they are in backups:

```ts
interface Session { /* as now */ garmin?: { id: number; minutes: number; hr?: number; kcal?: number } }
```

The data version stays 2: the field is optional, and the validator ignores unknown fields, so older app versions still read these backups. `parseData` checks the field when present (positive integer id, numbers ≥ 0).

### 5.3 Fetching [Call]

- **Token:** POST to the token endpoint through the proxy with header `Authorization: ApiKey <key>` and no body; the answer body is the JWT as plain text (as Garmin's own Python client does). Data calls send `Authorization: Bearer <token>`. Keep it until one hour before its `exp`. One retry with a fresh token on 401 from a data call.
- **When:** each time the app is opened or returned to (the same `visibilitychange` moment `Update` uses), if the last fetch was over 30 minutes ago: the last 7 days. Opening a month in Progress fetches that month once per app session. Offline or failing: keep showing what is stored, quietly.
- **Calls for a range of days:** daily summaries (resting heart rate and Body Battery), sleep summaries, HRV. Each day's numbers are overwritten by the newest answer, so late syncs from the watch fill in.
- **Body Battery:** Garmin's range call gives the day's highest value, not the value at waking (that needs one call per day). Shown as "Body Battery, highest". [Call, departs from the mockup's "Morning Body Battery".] For a normal night the highest value is close to the waking one.
- **Response shapes** come from Garmin's Swagger file and have not been seen with a real key. Every field is optional when reading: anything missing, null or of the wrong type means "no data" for that measure.
- **Errors the owner sees**, only in Me and Progress, never on Today:
  - key refused: "Garmin no longer accepts this key. Create a new one in Garmin Connect and paste it here."
  - anything else: "Could not reach Garmin. The numbers shown may be out of date."

### 5.4 Setup in Me [Proposed]

A "Garmin" row in Me's list opens a page:

- **Not connected:** one sentence on what it does, a link to Garmin Connect's key page, a field to paste the key, and "Connect". Connect fetches a token; on success it saves the key and fetches the last 31 days. On failure it shows the error and saves nothing.
- **Connected:** when data last arrived, "Paste a new key" (for when it expires) and "Disconnect".
- A short note: the key stays on this phone and is not in backups, and the owner can delete it in Garmin Connect at any time.

### 5.5 Progress: a month of Garmin [Decided: mockup A; details Call]

Shown only when connected, above the existing charts and measurements:

- Month header with ‹ ›, as in Calendar. Opens on the current month.
- A day panel for the selected day (today at first): sleep, HRV, Body Battery, resting heart rate, and the gym workout with its Garmin recording or "Not recorded". "No data" where a measure is missing.
- Four charts, one card each, sharing the same day positions: sleep (bars, hours), HRV (line, with the owner's usual range shaded from `hrvLow`–`hrvHigh`), Body Battery (bars, 0–100), resting heart rate (line). Each card shows the month's average over days with data.
- Gym days (from `sessions`) are dots under every chart.
- Days without data are gaps; lines break at gaps. A day in the future shows nothing.
- Tapping or using the keyboard on any chart selects that day.
- Charts use the app's green on white and existing card styles, plain SVG like the existing progress chart, no chart library. Each chart has a text alternative (the day panel serves as the table view).

### 5.6 Finding the Garmin recording [Decided button; details Call]

A **"Get Garmin training"** button appears, only when connected and only for a workout with no recording attached yet:

- on Today's "Done for today" screen, for today's workout;
- in Progress's day panel, for each workout that day (for workouts done before Garmin was connected, or when the watch synced late).

On tap it asks Garmin for activities whose local start is on that date or the day before, and keeps those that **end** on that date (a workout past midnight is logged on the date it finished) and are not already attached to another workout. Then:

- exactly one strength or cardio activity (type key `strength_training`, `indoor_cardio`, or another type whose parent is `fitness_equipment`): attach it and say so;
- otherwise any activities: list them (name, start time, duration) to pick one, or "None of these";
- none: "No Garmin training that day. If the watch hasn't synced yet, try again later."

Attached: minutes from `duration` (seconds, rounded), average heart rate from `averageHR`, calories from `calories`. Shown as "58 min, 118 bpm, 320 kcal" with a "Remove" button for a wrong match. Garmin's own set and rep counts are ignored.

Undo [Call]: attaching or removing a recording leaves Undo available (it does not go through the `edit()` helper, which clears it). `undoFinish` changes from "restore the saved `sessions` list" to "remove the newest session". Only `finish` adds sessions, so without Garmin the result is identical; with Garmin, recordings attached to older workouts survive an Undo. A recording on the workout being undone is dropped with it; "Get Garmin training" finds it again after the workout is finished again. A workout is identified by its position in `sessions`.

### 5.7 Poor recovery: the easier-workout offer [Decided offer; rule Call]

**When the app offers it,** on Today only, all of these:

- Garmin connected, and today's sleep, HRV and Body Battery are all present (any missing: no offer);
- at least two of the three are poor:
  - sleep under 6 hours;
  - last night's HRV below the owner's usual range (`hrv < hrvLow`);
  - Body Battery highest today under 40;
- no workout finished today, nothing ticked yet, and the offer not answered today.

**What it says:** the reasons, then the offer. For example: "Short sleep and low Body Battery. Take it easier today: one set fewer, same weights." Buttons "Make it easier" and "Keep as planned". Either answer stores today's date in `answered`.

**What "easier" does:** every exercise gets one set fewer, never below 1, at the same weight. An exercise already one set lighter because of tomorrow's climbing or dance gets no further cut. Warm-ups unchanged. Feedback counts as usual. It is stored on the workout in progress as `easier: true` (an optional field on `Draft`, validated like `short`), so it holds if the app is reopened, and is recorded through the existing `finish`. After accepting, a line "Easier today" with "Back to planned" stays on Today until something is ticked.

[Call] The thresholds are a starting point; they are constants in one place so they can be tuned.

## 6. Language and wording

All new text in English and Ukrainian, plain words, no jargon. "HRV" stays as Garmin shows it, with a one-line explanation on the setup page: "Heart rate variability: lower than usual often means you have not recovered."

## 7. Order of work [Call]

1. **Check with a real key first, together with the owner.** Only the owner has the Garmin key and the Cloudflare login. The builder writes the Worker and a small local script that calls the five endpoints through it and saves each answer with every value replaced by a placeholder (keys and types kept). The owner deploys the Worker, creates a key, runs the script, and hands back the cleaned files and the Worker's address. These become the test fixtures; adjust 5.2–5.3 if they differ from Garmin's Swagger file. Nothing after this step starts until it is done.
2. Setup in Me, storage, fetching, and the Progress month.
3. Get Garmin training.
4. The easier-workout offer.

Each step ships on its own; the feature stays invisible until a key is connected.

## 8. Left to the builder

- Exact text, layout spacing and chart sizes, within the existing styles.
- File layout inside `src/`, following the current split (`core/` pure functions with tests, `ui/` screens, `i18n/` strings).
- How the Worker handles CORS preflight details and status codes for refused calls.
- Placeholder values in the cleaned fixtures must not be real health numbers or ids; the repository is public.
- Tests: pure functions for parsing answers, matching, the recovery rule and the easier sets, with fixtures from step 1; the Worker's allowlist.

## 9. Risks

- The key is readable by any script on `fipsher.github.io`, including other sites published from that account.
- Garmin may change or limit the Personal API; it is new (October 2026), with no published rate limits.
- How far back a personal key can read is unknown. If it is short, months missed before connecting stay empty.
