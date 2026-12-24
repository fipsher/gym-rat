# Copy for Claude: design

Status: approved by the owner in chat, 2026-12-24.

## Intent

The owner wants recommendations from Claude based on their workouts and Garmin numbers. They have a Claude Pro plan, which includes no API credits, and an app may not sign in with a personal plan. So the app writes a summary, the owner pastes it into their Claude app and reads the advice there.

## Decided

- A "Copy for Claude" button in Progress.
- **Shown only when a Garmin key is connected.** The owner's girlfriend uses the app without Garmin and must not see anything new.
- The Garmin key is never in the text.
- The text includes other Garmin recordings, such as climbing and dance.
- Claude's advice changes nothing in the app. *Replaced the same day: see 2026-12-24-claude-feedback-loop-design.md.*

## Approaches

1. **Copy a summary (chosen).** Works with any plan and costs nothing extra. The answer stays in Claude.
2. **The owner's API key in the app.** The answer appears in the app, but Pro includes no credits, and any site on `fipsher.github.io` could read a key that spends money. It could reuse this summary later.
3. **A Claude connector to Garmin.** Needs a new server, and Claude still would not see the workouts, which are only on the phone.

## What the text holds

In the app's language, in this order:

1. The questions for Claude, asking it to say when data is missing and not to guess.
2. Today's date, age, sex, weight, focus, style, experience and painful areas. No birthday.
3. Workouts of the last 28 days, newest first: date, name, attached recording, then sets, load and feedback for each exercise.
4. Garmin numbers for each of the last 14 days, or "no data".
5. Garmin recordings of the last 14 days that are not attached to a workout: name, Garmin's type, minutes, heart rate, calories and training load. All types are kept, because how Garmin labels climbing and dance has not been seen with real data.
6. Activities planned for the next 7 days.
7. The next workout with its date, as Calendar shows it for that day. A workout already begun today comes first.

## Details

- Recordings come from the activity search the app already uses, so the Worker does not change. They and the last 14 days are fetched when Progress opens, not on the tap: iPhones refuse a copy that waits for the network. The button is off until Garmin answers or fails.
- If the recordings or the daily numbers cannot be fetched, the text says so instead of looking like there were none.
- If the phone refuses to copy, the text appears in a box to select by hand.
- Nothing new is saved.

## Order of work

1. `parseActivities` also reads Garmin's type and training load; `activities(date, days)` can ask for more than one day back.
2. `src/ui/Claude.tsx` with the button and the text; wording in English and Ukrainian; README.
3. Tests: hidden without Garmin, text contents, no key or birthday, attached recordings not repeated, failed fetch, refused copy, Ukrainian.
