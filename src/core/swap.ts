import { byId, exercises } from './catalogue'
import { candidates, swapOptions } from './days'
import { current, edit, shownItems } from './draft'
import { put } from './plan'
import { hurts } from './select'
import type { Data, DraftItem } from './types'

/** Suitable replacements that are in neither today's list nor the plan behind it, so nothing can appear twice. */
export function optionsFor(d: Data, index: number, date: string): string[] {
  const draft = current(d, date)
  const planned = d.plan!.days.find(x => x.theme === draft.day)?.items ?? []
  const behind = [draft.workout, planned].flatMap(items => items.filter((_, i) => i !== index))
  const find = (swappedOut: string[]) => swapOptions(d.profile!, draft.day, [...shownItems(draft), ...behind], index, swappedOut, date)
  const own = candidates[draft.workout[index].place]
  const wanted = find(d.swappedOut)
  // None of the place's own left: offer the swapped-out ones again, before the fill list.
  return wanted.some(id => own.includes(id)) ? wanted : [...find([]).filter(id => own.includes(id)), ...wanted]
}

/**
 * Three picks, other equipment first (the machine may be broken), and every exercise that does not hurt.
 * `logged` are exercises already saved for that day, which cannot be added again.
 */
export function swapChoices(d: Data, index: number, date: string, logged: string[] = []): { suggested: string[]; all: string[] } {
  const draft = current(d, date)
  const shown = shownItems(draft)
  const now = byId[shown[index].id!]
  const taken = [...shown.map(x => x.id), ...logged]
  const free = (id: string) => !taken.includes(id) && !hurts(d.profile!, byId[id])
  const works = (part: 'primary' | 'secondary') => exercises.filter(e => e[part].some(m => now?.primary.includes(m))).map(e => e.id)
  const ranked = [...new Set([...optionsFor(d, index, date), ...works('primary')])].filter(free)
    .sort((a, b) => Number(byId[a].kind === now?.kind) - Number(byId[b].kind === now?.kind))
  const more = works('secondary').filter(id => free(id) && !ranked.includes(id))
  return { suggested: [...ranked, ...more].slice(0, 3), all: exercises.map(e => e.id).filter(free) }
}

/** A swap clears the item, but not the fact that `leaving` hurt. Choosing an exercise again takes its mark back. */
const hurtBefore = (item: DraftItem | undefined, leaving: string | null, to: string): Pick<DraftItem, 'hurt'> => {
  const hurt = [...new Set([...(item?.hurt ?? []), ...(item?.feedback === 'pain' && leaving ? [leaving] : [])])].filter(id => id !== to)
  return hurt.length ? { hurt } : {}
}

export const swapToday = (d: Data, index: number, id: string, date: string): Data =>
  edit(d, date, draft => ({
    ...draft, items: { ...draft.items, [index]: {
      done: false, ...(id === draft.workout[index].id ? {} : { swap: id }), ...hurtBefore(draft.items[index], shownItems(draft)[index].id, id),
    } },
  }))

/** Changes the workout in progress and, if its day is still in the plan, that day. */
export function swapForGood(d: Data, index: number, id: string, date: string): Data {
  const now = current(d, date)
  const { day, workout } = now
  const { place, id: old } = workout[index]
  const hurt = hurtBefore(now.items[index], shownItems(now)[index].id, id)
  return {
    ...edit(d, date, draft => ({ ...draft, workout: put(draft.workout, index, id), items: { ...draft.items, [index]: { done: false, ...hurt } } })),
    plan: { ...d.plan!, days: d.plan!.days.map(x => (x.theme === day && x.items[index]?.place === place && x.items[index].id === old ? { ...x, items: put(x.items, index, id) } : x)) },
    swappedOut: [...d.swappedOut.filter(x => x !== id && x !== old), ...(old && old !== id ? [old] : [])],
  }
}
