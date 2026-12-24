import { byId } from './catalogue'
import { candidates, fillPlace, swapOptions } from './days'
import { isLoaded, targetKey } from './dose'
import { current, noneTicked } from './draft'
import { dismissNotice, has, replaceInPlan } from './plan'
import { afterPain } from './progress'
import type { Data, Notice } from './types'
import { type Item, viewOn } from './view'

/** Exercises marked with Pain in this workout, ticked or not, with the numbers they were planned at. */
export function painful(d: Data, date: string): { item: Item; swappedAway: boolean }[] {
  const draft = { ...current(d, date), short: false }
  const marked = viewOn(d, draft, date).items.filter(i => i.feedback === 'pain').map(item => ({ item, swappedAway: false }))
  const left = Object.entries(draft.items).flatMap(([index, x]) => (x?.hurt ?? []).flatMap(id =>
    viewOn(d, { ...draft, items: { [index]: { done: false, swap: id } } }, date).items.filter(i => i.index === +index)
      .map(item => ({ item, swappedAway: true }))))
  return [...marked, ...left.filter(x => !marked.some(m => m.item.ex.id === x.item.ex.id))]
}

/**
 * A painful exercise makes way for the suitable one that loads the fewest of the same areas, and is lighter if it returns.
 * It stays, only lighter, if nothing else fits or the person swapped it just for the day.
 */
export function easePain(d: Data, date: string): Pick<Data, 'plan' | 'targets' | 'swappedOut' | 'notices'> {
  const marks = painful(d, date)
  const ids = marks.map(m => m.item.ex.id)
  const targets = { ...d.targets }
  const swappedOut = [...d.swappedOut]
  const notices = d.notices.filter(n => !ids.includes(n.from) && !ids.includes(n.to))
  let plan = d.plan!
  for (const { item: { ex, low, planned, value, work }, swappedAway } of marks) {
    const from = ex.id
    const key = targetKey(ex, low)
    // The same exercise may have a target at another rep count, for another place.
    for (const [k, { reps: _, ...t }] of Object.entries(targets)) if (k !== key && k.startsWith(`${from}@`))
      targets[k] = { ...t, value: afterPain(ex, t.value), good: 0, hard: 0 }
    targets[key] = {
      value: afterPain(ex, planned, work.map(s => (isLoaded(ex) ? s.weight ?? value : s.amount))),
      good: 0, hard: 0, sessions: targets[key]?.sessions ?? 0, last: date,
    }
    if (!plan.days.some(x => has(x, from))) continue
    const out = [...swappedOut, ...ids]
    const shared = (id: string) => byId[id].avoid.filter(a => ex.avoid.includes(a)).length
    let to: string | undefined
    if (!swappedAway) plan = replaceInPlan(plan, from, (x, index) => {
      // It must load fewer of these areas; if none of the place's own does, look in the fill list.
      const find = (skip: string[]) => swapOptions(d.profile!, x.theme, x.items, index, skip, date)
        .filter(id => !skip.includes(id) && (!shared(id) || shared(id) < ex.avoid.length)).sort((a, b) => shared(a) - shared(b))
      const own = find(out)
      const fit = own.length ? own : find([...out, ...candidates[x.items[index].place]])
      const pick = to && fit.includes(to) ? to : fit[0]
      to ??= pick
      return pick
    }, true)
    if (to && !swappedOut.includes(from)) swappedOut.push(from)
    notices.push({ kind: 'pain', from, to: to ?? from })
  }
  return { plan, targets, swappedOut, notices }
}

/** Whether the plan still has a stand-in for this painful exercise. */
export const canPutBack = (d: Data, n: Notice): boolean => d.plan!.days.some(x => x.items.some(i => i.was === n.from))

/** The person decides: a painful exercise returns to its places, with the lighter target it already has. */
export const returnPainful = (d: Data, n: Notice): Data => ({
  ...dismissNotice(d, n), undo: null, draft: noneTicked(d), swappedOut: d.swappedOut.filter(id => id !== n.from),
  plan: { ...d.plan!, days: d.plan!.days.map(x => (has(x, n.from) ? x : { ...x, items: x.items.map(i => (i.was === n.from ? fillPlace(i, n.from) : i)) })) },
})
