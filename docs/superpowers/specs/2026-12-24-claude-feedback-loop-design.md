# Claude feedback loop: design

Asked for by the owner in chat, 2026-12-24: the app gives its data to Claude through the owner, and Claude answers for the app, in a form the app reads to adjust the next workouts.

## The loop

1. Progress, Copy for Claude. The summary now also lists the plan with IDs, the numbers each exercise takes, the exercises allowed for a swap, and the form of the answer.
2. The owner pastes it into Claude and copies the answer, one JSON block.
3. Paste Claude's answer shows each change with its reason. The owner can untick any. Apply changes the plan.
4. After the next workout, the next summary shows Claude how it went.

Like the summary, this shows only when Garmin is connected.

## What Claude can change

- Weight, reps or seconds of an exercise. This becomes its target, and the usual progression goes on from there.
- Sets of an exercise in one training day.
- The exercise in a training day.
- The next workout only: one set fewer for every exercise (`easierNext`, cleared when that workout is finished).

Calendar days, goals and painful areas stay with the owner.

## Safety

- Refused, with the reason shown: unknown IDs, exercises that load a painful area, exercises the owner swapped out, over 5 sets, and a load over 25% harder than the plan unless it is one or two steps.
- Weights go to the exercise's own step and reps into its range. The screen shows the numbers after that.
- Changes wait while a workout is in progress. A workout with nothing ticked follows the new plan and keeps its own choices for today.
- `after` is the number of saved workouts. If it differs, the answer is for an older summary and the app says so.
- A target from advice carries `advised`, the day it was set, until a workout counts for it. Correcting or logging an earlier workout leaves it alone, and only time off after that day eases it.
- Undo is offered until the owner leaves Progress or changes the same things.
