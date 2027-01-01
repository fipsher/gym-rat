import { exercises } from './catalogue'
import { placeOf } from './days'
import { current, edit, shownItems } from './draft'
import { hurts } from './select'
import type { Data, PlanItem } from './types'

/** Exercises that can be added: none that hurts, is in the workout or, for a saved workout, is `logged` already. */
export function extraChoices(d: Data, date: string, logged: string[] = []): string[] {
  const taken = [...shownItems(current(d, date)).map(x => x.id), ...logged]
  return exercises.filter(e => !taken.includes(e.id) && !hurts(d.profile!, e)).map(e => e.id)
}

/** An exercise the plan has keeps the sets and rep range it has there, and so its weight and Progress line. */
export function extraPlace(d: Data, id: string): PlanItem {
  const { place, main, sets } = d.plan!.days.flatMap(x => x.items).find(i => i.id === id) ?? { place: placeOf(id), main: false }
  return { place, main, id, ...(sets && { sets }), extra: true }
}

/** Adds an exercise at the end of this workout only; the plan stays. */
export const addExtra = (d: Data, id: string, date: string): Data =>
  edit(d, date, draft => (shownItems(draft).some(x => x.id === id) ? draft : { ...draft, workout: [...draft.workout, extraPlace(d, id)] }))

/** Takes an added exercise out again, with what was ticked in it. Later ones move up. */
export const removeExtra = (d: Data, index: number, date: string): Data => edit(d, date, draft => (!draft.workout[index]?.extra ? draft : {
  ...draft, workout: draft.workout.filter((_, i) => i !== index),
  items: Object.fromEntries(Object.entries(draft.items).flatMap(([i, x]) => (+i === index ? [] : [[+i > index ? +i - 1 : +i, x]]))),
}))
