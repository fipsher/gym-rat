# Training days: design

Status: approved by the owner 2026-12-03, with the full reset button (section 8) added. Date: 2026-12-03. Replaces sections 6.1 and 6.2 of `2026-12-03-gym-rat-design.md` and the parts of 5 and 6.6 named below. Everything else there stays.

**[Decided]** = the owner said or picked it. **[Call]** = the author's decision, open to correction.

## 1. Why

Workouts A and B are both full body, so no visit feels like a leg, glute or arm day. Choosing Glutes also replaced squats with hip thrusts, so some plans had no squats at all.

**Goals**
- Each visit has a clear theme with several exercises for it. [Decided]
- The number of days follows the calendar. [Decided]
- Squats (or goblet squats) are in every plan unless pain or a swap removes them. [Decided]
- Weights and history already on the phones survive the update.

**Not in this change:** choosing a theme per calendar day, a "do another day instead" button, new exercises, animations.

**Would be a failure:** lost history, a theme day with two exercises because something hurts, or a plan that changes while someone is in the middle of a workout.

## 2. Approaches

1. **The app picks the themes from goals and number of gym days. Chosen by the owner.** No planning knowledge needed; themes cannot be picked by hand.
2. The person picks a theme for each calendar day. Full control, but easy to leave something out for weeks, and moved days get confusing.
3. Option 1 plus "Do another day instead". Can be added later.

## 3. Which days

**Number of days** = gym days in the usual week: 1, 2, 3, or 4 and more. No fixed gym days counts as 2. One-off moves, skips and added days change nothing. [Call]

**Plan** by goals [Call]:
- **Glutes** is chosen → Glutes plan.
- otherwise Legs or All-round is chosen, or Core is the only goal → Balanced plan.
- otherwise (Upper body, Climbing, Back, Arms, with or without Core) → Upper plan.

| Days | Glutes plan | Upper plan | Balanced plan |
|---|---|---|---|
| 1 | Full body | Full body | Full body |
| 2 | Legs & glutes · Back & arms | Chest, shoulders & arms · Back & legs | Legs & core · Upper body |
| 3 | Legs & core · Back & arms · Glutes | Chest & shoulders · Legs & core · Back | Legs & core · Chest & shoulders · Back |
| 4+ | Legs & core · Back · Glutes · Shoulders & arms | Chest · Back · Legs & core · Shoulders & arms | Legs & core · Chest · Back · Shoulders & arms |

If Climbing is a goal, "Back" is shown as "Back & grip" and "Back & legs" as "Back, legs & grip" when the day contains grip work.

Days take turns in this order, by **completed** workouts. A missed, moved or skipped day stays next in line, as now.

## 4. What is in each day

Each place has an ordered list of candidates (section 5). Main lifts come first.

| Day | Main lifts | Extras |
|---|---|---|
| Full body | squat, chest, row | one leg, shoulders, core |
| Legs & glutes | squat, hip, hinge | one leg, glute |
| Legs & core | squat, hinge, leg press | leg curl, calves, core |
| Glutes | hip, one leg, hinge | glute, glute, core |
| Back & arms | pulldown, row, shoulders | biceps, triceps, core |
| Back & legs | squat, pull-up, row | hinge, biceps, grip |
| Back, Glutes or Balanced plan | pulldown, row, second row | rear shoulder, biceps, core |
| Back, Upper plan | pull-up, row | rear shoulder, biceps, grip, second grip |
| Chest | chest, incline, more chest | triceps, side shoulder, hanging core |
| Chest & shoulders; Chest, shoulders & arms | chest, shoulders, incline | side shoulder, triceps, hanging core |
| Shoulders & arms | shoulders | side shoulder, biceps, triceps, hammer, more triceps |
| Upper body | chest, row, shoulders | pulldown, biceps, triceps |

- Without Climbing: grip → rear shoulder, second grip → side shoulder, hanging core → core, pull-up → pulldown.
- With Climbing in a Glutes or Balanced plan: the core place of Back & arms and of Back becomes grip. In the Upper body day the biceps place does. [Call]

**Example, 2 days, a few months of experience, no pain**
- *Sample 1* (upper body, climbing):
  - Chest, shoulders & arms: bench press, seated shoulder press, incline dumbbell press, lateral raise, triceps pushdown, hanging knee raise.
  - Back, legs & grip: squat, assisted pull-up, seated row, Romanian deadlift, biceps curl, dead hang.
- *Sample 2* (glutes, back, arms):
  - Legs & glutes: squat, hip thrust, Romanian deadlift, split squat, cable kickback.
  - Back & arms: lat pulldown, seated row, seated shoulder press, biceps curl, triceps pushdown, plank.

## 5. Candidates

Order is preference.

| Place | Exercises |
|---|---|
| squat | squat, goblet-squat, leg-press, hip-thrust, glute-bridge, seated-leg-curl |
| hip | hip-thrust, glute-bridge, cable-pull-through |
| hinge | romanian-deadlift, dumbbell-romanian-deadlift, cable-pull-through, seated-leg-curl, lying-leg-curl |
| one leg | split-squat, step-up, reverse-lunge, bulgarian-split-squat, hip-abduction-machine |
| glute | cable-kickback, hip-abduction-machine, glute-bridge |
| leg press | leg-press, bulgarian-split-squat, split-squat, hip-abduction-machine |
| leg curl | lying-leg-curl, seated-leg-curl |
| calves | standing-calf-raise |
| chest | bench-press, dumbbell-bench-press, machine-chest-press, incline-push-up |
| incline | incline-dumbbell-press, push-up, machine-chest-press, incline-push-up |
| more chest | machine-chest-press, push-up, dumbbell-bench-press, incline-push-up |
| shoulders | seated-dumbbell-press, machine-shoulder-press, face-pull |
| side shoulder | lateral-raise, rear-delt-fly, face-pull |
| rear shoulder | face-pull, rear-delt-fly |
| pulldown | lat-pulldown, assisted-pull-up, machine-row, one-arm-dumbbell-row |
| pull-up | pull-up, assisted-pull-up, lat-pulldown, machine-row |
| row | seated-row, machine-row, one-arm-dumbbell-row |
| second row | one-arm-dumbbell-row, machine-row, back-extension |
| biceps | bicep-curl, hammer-curl |
| hammer | hammer-curl, bicep-curl |
| triceps | tricep-pushdown, overhead-tricep-extension |
| more triceps | overhead-tricep-extension, tricep-pushdown |
| grip | dead-hang, farmer-carry, wrist-curl, wrist-extension |
| second grip | scapular-pull-up, farmer-carry, wrist-extension, wrist-curl |
| core | plank, side-plank, dead-bug, pallof-press |
| hanging core | hanging-knee-raise, pallof-press, dead-bug, plank |

**Fill lists**, used only when a place has no suitable candidate left:
- **Lower days:** cable-kickback, hip-abduction-machine, seated-leg-curl, lying-leg-curl, standing-calf-raise, glute-bridge, dead-bug, plank, pallof-press.
- **Upper days:** seated-row, machine-row, face-pull, incline-push-up, tricep-pushdown, bicep-curl, hammer-curl, wrist-curl, dead-bug, pallof-press, plank.
- **Full body and Back & legs:** upper, then lower.

**Selection** is as before: not excluded by pain, level fits, a barbell estimate is at least 20 kg, not already in this day, not swapped out (ignored if it empties the list). Prefer an exercise not used on another day; repeat if nothing else fits. If even the fill list is empty, leave the place out and say so.

Checked with a throwaway simulation of every plan and day count with 3 body weights, 3 levels, climbing or not, no pain, each painful area, and two pairs (1,944 combinations). Every day had at least 5 exercises, and every plan without pain had squat or goblet-squat. The build keeps the whole check as a test.

With a painful shoulder, a chest day becomes mostly rows, arms and core under the same name; the day then says "Adjusted for your painful areas". [Call]

## 6. Sets, reps, warm-up

- Reps as before: main lifts 6 (get stronger) or 10 (shape and tone); extras 10 or 12. Holds and bodyweight as before.
- Main lifts 3 sets. Extras 3 if their tags include a chosen goal, otherwise 2. All-round: extras 2. [Call]
- Warm-up sets for the main lifts. An exercise that a warmed-up lift already prepares still shows its own; skipping it is the person's choice. [Call]
- "Short on time" keeps the first four exercises, and any already ticked.
- Lighter days before climbing or dance, breaks, feedback, weights and painful areas: unchanged.
- The old test "60% of sets serve the goals" becomes: for both samples at 2 days, at least 60% of sets over the whole plan have a chosen goal in their tags.

## 7. When the plan changes

- **Saving a new usual week** with a different number of gym days rebuilds the days at once, even if the week starts later, and says so: "You now have 3 training days: …". Same number: nothing is rebuilt. [Call: simpler than two plans at once; at most a week early.]
- **Changing goals, style, experience or painful areas** rebuilds as now.
- A workout in progress with something ticked is never touched; the new days apply from the next one.
- **Which day is next after a rebuild:** the one after the last theme if that theme still exists, otherwise the first day with no main lift in common with the last workout, otherwise the first.
- "From now on" swaps change that exercise in the current day. Swapped-out exercises stay out after a rebuild, as now.
- The six-week offer of fresh extras changes the extras only.

## 8. Screens

- **Today:** the heading is the theme ("Legs & glutes"), with "Day 1 of 2" under it. "Next workout" also names the theme.
- **Calendar:** gym days show the theme instead of the letter. Move, skip and add messages name it too.
- **Setup summary** lists the training days.
- **Calendar → Change my usual week** shows, before saving, which days the new week gives.
- **Me → Goals** is unchanged.
- **Me → Full reset** [Decided: the owner asked for a button]. Its own box at the bottom of Me replaces the small "Delete all data" link. It says what goes (plan, goals, weights, history, measurements, calendar), has "Save a backup first" and a red "Full reset" button, asks once more, then removes everything the app stored on this phone, including `gymrat-v1`, and opens setup. Only the language stays. [Call] Saved backup files are not touched.
- **Setup, "weights you use"** asks for three lifts [Call]: squat, chest and row; with Glutes, squat, hip and row. Each is the first candidate not excluded by pain.
- English and Ukrainian for every new text.

## 9. Data already on the phones

The stored format goes from version 1 to 2. [Call]

- The update runs when the app opens, and when an old backup is restored.
- Kept as they are: profile, weights and progress per exercise, calendar, history, measurements, swapped-out list, language.
- Old workouts keep their names, "Workout A" and "Workout B", in history.
- The plan is rebuilt with training days. "From now on" replacements are lost, but their swapped-out exercises stay out. Notices about the old plan are dropped.
- A workout in progress is kept with its ticks, and can be finished as it was. Undo of an old workout is dropped.
- Before the first save in the new format, the old data is copied to the key `gymrat-v1`. "Full reset" removes it too.
- If the old data cannot be converted, the existing recovery screen appears and nothing is overwritten.
- The old version of the app refuses a new backup with its existing "newer version" message.

Weights for a changed rep count follow the existing conversion rule, so nobody starts again from estimates.

## 10. Left to the builder

File layout, type names, how a day and its places are stored (a list of places, not six fixed slots), and the exact wording of the new texts.

## 11. Done means

- The tables above are in code and tested over every combination, with every pair of painful areas added.
- Migration is tested with the full version 1 sample, with and without a workout in progress, and with an old backup file.
- The suite and build pass; the new screens are checked at 375 px in both languages.
- It is published only after the owner says so, because every push to `main` goes live.
