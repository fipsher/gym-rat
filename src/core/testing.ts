import { emptyData } from './data'
import { addDays } from './dates'
import { buildPlan } from './days'
import * as draft from './draft'
import { strongClimber } from './fixtures'
import * as swap from './swap'
import type { Data, DraftItem, Profile, Target } from './types'
import { todaysWorkout } from './view'
import { finish } from './workout'

/** Helpers for workout tests. They name exercises by ID and work on D unless a date is given. */
export const D = '2026-12-03' // Thursday
export const fresh = (p: Profile = strongClimber, n = 2): Data => ({ ...emptyData('en'), profile: p, plan: buildPlan(p, n, [], D) })
/** Day 2 of the plan is next: back, legs & grip for strongClimber. */
export const second = (d: Data = fresh()): Data => ({ ...d, sessions: [{ date: addDays(D, -2), day: d.plan!.days[0].theme, entries: [] }] })
export const index = (d: Data, id: string, date = D) => todaysWorkout(d, date).items.find(i => i.ex.id === id)!.index
export const editItem = (d: Data, id: string, patch: Partial<DraftItem>, date = D) => draft.editItem(d, index(d, id, date), patch, date)
export const setShort = (d: Data, short: boolean) => draft.setShort(d, short, D)
export const swapToday = (d: Data, from: string, to: string) => swap.swapToday(d, index(d, from), to, D)
export const swapForGood = (d: Data, from: string, to: string) => swap.swapForGood(d, index(d, from), to, D)
export const at = (value: number, more: Partial<Target> = {}): Target => ({ value, good: 0, hard: 0, sessions: 5, last: D, ...more })
export const tick = (d: Data, id: string) => editItem(d, id, { done: true })
export const done = (d: Data, date = D) => { const r = finish(d, date); if ('error' in r) throw new Error(r.error); return r.data }
export const item = (d: Data, id: string, date = D) => todaysWorkout(d, date).items.find(i => i.ex.id === id)!
export const shown = (d: Data, date = D) => todaysWorkout(d, date).items.map(i => i.ex.id)
export const planned = (d: Data, n: number) => d.plan!.days[n].items.map(i => i.id)
export const setEasier = (d: Data, on: boolean) => draft.setEasier(d, on, D)
export const options = (d: Data, id: string) => swap.optionsFor(d, index(d, id), D)
export const sets = (d: Data) => Object.fromEntries(todaysWorkout(d, D).items.map(i => [i.ex.id, i.sets]))
/** A bench press target last done on `last`, and workouts on `dates`. */
export const bench = (last: string, dates: string[], more: Partial<Target> = {}): Data =>
  ({ ...fresh(), targets: { 'bench-press@6': at(50, { last, ...more }) }, sessions: dates.map(date => ({ date, day: 'fullB', entries: [] })) })
