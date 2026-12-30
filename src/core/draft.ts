import { byId } from './catalogue'
import { nextDay } from './schedule'
import { hurts } from './select'
import type { Data, Draft, DraftItem, PlanItem } from './types'

/** next: this is the very next workout, which may have been asked to be easier. */
export function newDraft(d: Data, day: number, date: string, next = false): Draft {
  const { theme, items } = d.plan!.days[day]
  return { date, day: theme, short: false, profile: d.profile!, workout: items, items: {}, ...(next && d.easierNext && { easier: true as const }) }
}

export const started = (i?: DraftItem) => !!(i?.done || i?.feedback === 'pain' || i?.hurt?.length || i?.warmWeights?.length || i?.work?.some(s => s.done))

export const anyDone = (draft?: Draft | null) => Object.values(draft?.items ?? {}).some(started)

/** The workout in progress. One begun on another day counts only if something in it is ticked or marked with Pain. */
export const draftOn = (d: Data, date: string): Draft | null =>
  d.draft && (d.draft.date === date || anyDone(d.draft)) ? d.draft : null

export const current = (d: Data, date: string) => draftOn(d, date) ?? newDraft(d, nextDay(d), date, true)

/** The workout with today's swaps. */
export const shownItems = (draft: Draft): PlanItem[] => draft.workout.map((w, i) => ({ ...w, id: draft.items[i]?.swap ?? w.id }))

/** Applies a change to the workout in progress, beginning it if needed. */
export const edit = (d: Data, date: string, fn: (draft: Draft) => Draft): Data => ({ ...d, undo: null, draft: fn(current(d, date)) })

export const editItem = (d: Data, index: number, patch: Partial<DraftItem>, date: string): Data =>
  edit(d, date, draft => {
    const item = { done: false, ...draft.items[index], ...patch }
    if (item.work) {
      if (patch.done !== undefined) item.work = item.work.map(s => ({ ...s, done: item.done }))
      item.done = item.work.every(s => s.done)
    }
    return { ...draft, items: { ...draft.items, [index]: item } }
  })

export const setShort = (d: Data, short: boolean, date: string): Data => edit(d, date, draft => ({ ...draft, short }))

/** An easy workout by choice: it is logged, but the next weights, charts and records leave it out. */
export const setLight = (d: Data, on: boolean, date: string): Data =>
  edit(d, date, ({ light: _, ...draft }) => (on ? { ...draft, light: true } : draft))

export const setEasier = (d: Data, on: boolean, date: string): Data =>
  ({ ...edit(d, date, ({ easier: _, ...draft }) => (on ? { ...draft, easier: true } : draft)), ...(!on && { easierNext: undefined }) })

/** Carries the added exercises over to a workout made anew, unless it has them now or they hurt since. */
export function keepExtras(from: Draft, to: Draft): Draft {
  const now = shownItems(to).map(x => x.id)
  const extras = shownItems(from).filter(x => x.extra && !now.includes(x.id) && !hurts(to.profile, byId[x.id!]))
  return extras.length ? { ...to, workout: [...to.workout, ...extras] } : to
}

/** After a plan change: a draft with nothing ticked goes so that Today shows the new plan. An easy workout and added exercises stay. */
export function dropUnticked(d: Data): Data {
  if (!d.draft || anyDone(d.draft)) return d
  const { date, light, workout } = d.draft
  if (!light && !workout.some(i => i.extra)) return { ...d, draft: null }
  return { ...d, draft: keepExtras(d.draft, { ...newDraft(d, nextDay(d), date, true), ...(light && { light }) }) }
}
