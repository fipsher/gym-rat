# Progression, variety and day navigation — design

Status: approved by the owner on 2026-12-04 ("Yes, all three"), on the recommendations below. Items marked [Call] are the builder's decisions inside that approval.

## 1. Why

The owner sees the same exercises, weights and set counts every week. Some of this is by design but it feels flat:

- Weight goes up only after two sessions in a row marked Good. With two gym days and each lift once a week, that is one step every two weeks at best, and a typed weight starts the count again.
- Extras change only when the owner accepts a prompt after 6 weeks; main lifts never change.
- In Progress, a day of Garmin numbers can only be picked by tapping a small chart.

Success: something visibly moves every week (a rep or a weight), the plan changes on a steady, predictable rhythm without hurting progress, and any day in Progress is one or two taps away.

Anti-goals: changing exercises so often that progress cannot be tracked; new buttons or questions after each set; losing or corrupting existing targets, sessions or plans.

Research (summary of what the owner was shown):
- Adding reps or adding weight both grow muscle similarly; weight favours strength slightly (Plotkin et al. 2022).
- ACSM: add 2–10 % load once the current load can be lifted 1–2 reps past the target.
- Systematic exercise variation is as good as fixed selection; very frequent rotation can hurt (Kassiano et al. 2022).
- Visible controls beat hidden gestures for date navigation; day toggles and week strips are the common quick pattern.

## 2. Approaches

- **Progression.** Chosen: reps, then weight (double progression). Rejected: one good session per weight step (faster, more failed sessions); adding sets over time (more fatigue than benefit here).
- **Variety.** Chosen: extras rotate by themselves every 4 weeks; main lifts get an offer to switch to a variant every 8 weeks. Rejected: alternating main variants weekly (slower progress on each); doing nothing (the owner's complaint).
- **Day navigation.** Chosen: a week strip plus previous/next day and a "Today" button. Rejected: a full date picker (clutter for a 31-day range); swipe only (hidden).

## 3. Progression: reps, then weight

Applies to loaded exercises (barbell, dumbbell, machine) except `farmer-carry` (fixed time, weight-only) and `assisted-pull-up` (help in kg). Bodyweight reps, holds, farmer carry and assisted pull-up keep today's rules.

**Rep ranges.** The bottom of each range is today's fixed rep count, so stored targets keep their keys and no migration is needed. [Call]

| Style | Main lifts | Extras |
|---|---|---|
| Stronger | 6–8 | 10–12 |
| Shape | 10–12 | 12–15 |

**The rule after each finished session**, per exercise, using the feedback (no mark counts as Good, as now):

- **Good:** one more rep next time at the same weight. At the top of the range, the weight goes up one step instead and reps go back to the bottom.
- **Easy:** the weight goes up one step; reps stay. In the first three sessions, Easy still goes up two steps, as now.
- **Hard:** nothing changes. Hard twice in a row: one weight step down, reps stay, and the easier-exercise offer works as now.
- **A typed weight** becomes the new weight; reps stay where they were.
- **Ages 50 and over** [Call]: the weight step at the top of the range needs two Good sessions at the top (today's 3-instead-of-2 caution, applied only to weight).
- **After a long break** (8 weeks or more, today's restart): reps go back to the bottom as well as the weight easing.
- Sets stay as today (3 for main lifts or focus, 2 otherwise, minus the lighter-day and easier-day cuts).

**Storage.** `Target` gets `reps?: number`: the current reps inside the range; missing means the bottom. The key stays `<id>@<bottom>`. Each session entry already records the reps done; it also gets `low?: number`, the range bottom, so Progress can keep one line per exercise and range while reps change. [Call] Entries without `low` use their `reps`, which was the bottom when they were written.

**Where it shows.** Today and the exercise page show the current reps (for example "3 × 9 reps, 40 kg"). Progress keeps one weight line per exercise and range; the card's text says the latest sets × reps.

## 4. Variety

**Extras rotate by themselves every 4 weeks.** When at least 28 days have passed since `plan.extrasSince` and nothing is ticked in today's workout, the app moves extras on to their next exercise (today's `refreshExtras`) without asking. One tip on Today lists what changed, for example "New this month: Rear delt fly instead of Face pull", with an "OK" button. Main lifts stay. The 6-week prompt and its "Keep" button go away. Weights carry over because targets are stored per exercise: an exercise that comes back starts where it was left.

**Main lifts: an 8-week variant offer.** `Plan` gets `mainSince?: string` (missing means `extrasSince`). When 56 days have passed and nothing is ticked, the app offers, per training day, at most one main lift a variant from a fixed list [Call]:

| Lift | Variant |
|---|---|
| squat | leg-press |
| leg-press | squat |
| bench-press | dumbbell-bench-press |
| dumbbell-bench-press | bench-press |
| romanian-deadlift | dumbbell-romanian-deadlift |
| dumbbell-romanian-deadlift | romanian-deadlift |
| seated-row | one-arm-dumbbell-row |
| one-arm-dumbbell-row | seated-row |
| lat-pulldown | machine-row |
| machine-row | lat-pulldown |
| seated-dumbbell-press | machine-shoulder-press |
| machine-shoulder-press | seated-dumbbell-press |
| incline-dumbbell-press | machine-chest-press |

It picks the first main lift on that day that has a variant [Call: how long each lift has been in the plan is not stored], only if the variant is eligible (level, pain), not swapped out, and not already on that day. Text: "8 weeks of Squat. Switch to Leg press for the next 8 weeks?" with "Switch" and "Keep". Showing the offers sets `mainSince` to that date, so the next offer comes 8 weeks later whatever the answer. Accepting swaps the lift in the plan, like accepting a harder exercise does now; switching back next time gives the alternation.

Both changes happen only between workouts, never in a workout in progress. Like today's plan changes, they clear Undo.

## 5. Picking a day in Progress (Garmin month)

Shown only when Garmin is connected, as the month itself is.

- **Week strip** above the day panel: seven chips, Monday to Sunday, for the week of the selected day. Each shows the weekday's short name and the date number. Gym days have a dot, today has a ring, the selected day is filled. Days after today are disabled. Chips are at least 44 px high and fill the width at 375 px.
- **Day panel title** gets ‹ and › for the previous and next day, at least 44 px each. › stops at today. Moving past the first or last day of the month moves the month too, and fetches it as the month bar does.
- **"Today"** button in the panel title row whenever the selected day is not today.
- **Swipe** left or right on the strip moves a week. [Call] An extra, not the only way.
- The month bar, tapping a chart and ← → on a focused chart keep working.
- Everything is in both languages and keyboard-reachable (chips are buttons; the selected one has `aria-pressed`).

## 6. Constraints

- No change to the backup format other than the optional fields above; old backups and data keep working without migration.
- All new text in English and Ukrainian, plain words.
- Touch targets at least 44 px; layout holds at 375 px in both languages.
- Core rules stay pure functions with tests (`src/core/`); screens in `src/ui/`.

## 7. Left to the builder

Exact wording, spacing and chip styling within the existing styles; where the variant list lives; test layout.
