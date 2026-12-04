import { byId } from './catalogue'
import { ageOn, daysBetween } from './dates'
import { buildPlan, candidates, fillPlace, gripDay, gymDayCount, refreshExtras, swapOptions } from './days'
import { firstValue, repRange, repsFor, setsFor, targetKey, warmUp } from './dose'
import { afterBreak, applyResult, easierOf, harderOf, variantOf } from './progress'
import { changeWeek, lighterTags, nextDay } from './schedule'
import type { Recording } from './garmin'
import { extrasDue, isEligible } from './select'
import type { Data, DayName, Draft, DraftItem, Exercise, Feedback, Muscle, Notice, Place, Plan, PlanItem, Profile, Tag, TrainingDay, WeekDays } from './types'

export interface Item {
  /** In the day's list of places. */ index: number
  ex: Exercise; sets: number
  /** Reps for today, inside low..high; low is the key's rep count. */ reps: number; low: number; high: number
  planned: number; value: number; changed: boolean; done: boolean; feedback?: Feedback
  warmUp: { reps: number; weight: number }[]
  /** Fewer than 3 sessions on this target, or restarted after a long break. */
  learning: boolean
}
export interface View {
  day: DayName; items: Item[]; missing: Place[]; lighter: Tag[]
  /** Something hurts and a place got an exercise from the fill list. */ adjusted: boolean
  /** Grip work for a climber, which the day's name then mentions. */ grip: boolean
}

/**
 * Longest gap between workouts since this exercise was last done, so a break also eases the second workout back.
 * 12 weeks without the exercise itself, after an injury for example, counts as the longest break.
 */
function daysOff(d: Data, ex: Exercise, reps: number, date: string): number {
  const last = d.targets[targetKey(ex, reps)]?.last
    ?? Object.entries(d.targets).filter(([k]) => k.startsWith(`${ex.id}@`)).map(([, t]) => t.last).sort().at(-1)
  if (!last || last >= date) return 0 // a later date means the phone's clock was changed
  const days = [last, ...d.sessions.map(s => s.date).filter(x => x > last && x <= date), date].sort()
  return Math.max(daysBetween(last, date) >= 84 ? 56 : 0, ...days.slice(1).map((x, i) => daysBetween(days[i], x)))
}

function newDraft(d: Data, day: number, date: string): Draft {
  const { theme, items } = d.plan!.days[day]
  return { date, day: theme, short: false, profile: d.profile!, workout: items, items: {} }
}

const anyDone = (draft: Draft) => Object.values(draft.items).some(i => i?.done)

/** The workout in progress. One begun on another day counts only if something in it is ticked. */
export const draftOn = (d: Data, date: string): Draft | null =>
  d.draft && (d.draft.date === date || anyDone(d.draft)) ? d.draft : null

const current = (d: Data, date: string) => draftOn(d, date) ?? newDraft(d, nextDay(d), date)

/** The workout with today's swaps. */
const shownItems = (draft: Draft): PlanItem[] => draft.workout.map((w, i) => ({ ...w, id: draft.items[i]?.swap ?? w.id }))

/** Breaks are measured on breakDate, lighter days on date. */
function view(d: Data, draft: Draft, date: string, breakDate = date): View {
  const { profile: p, day, workout } = draft
  const lighter = lighterTags(d, date)
  const items: Item[] = []
  const shown = shownItems(draft)
  let before = 0
  for (const [index, place] of shown.entries()) {
    const edit = draft.items[index]
    if (!place.id || (++before > 4 && draft.short && !edit?.done)) continue
    const ex = byId[place.id]
    const low = repsFor(p, place.main, ex)
    const range = repRange(p, place.main, ex)
    const rest = afterBreak(ex, firstValue(p, ex, low, d.targets, date), daysOff(d, ex, low, breakDate))
    const reps = range && !rest.restart ? Math.min(range.high, Math.max(low, d.targets[targetKey(ex, low)]?.reps ?? low)) : low
    const value = edit?.value ?? rest.value
    // Easier does not stack with the lighter day: one set off at most.
    const cut = ex.tags.some(t => lighter.includes(t)) || draft.easier ? 1 : 0
    items.push({
      index, ex, reps, low, high: range?.high ?? low, value, planned: rest.value, changed: value !== rest.value,
      sets: Math.max(1, setsFor(p, place, ex) - cut),
      done: edit?.done ?? false, feedback: edit?.feedback, warmUp: warmUp(ex, place.main, value),
      learning: rest.restart || (d.targets[targetKey(ex, low)]?.sessions ?? 0) < 3,
    })
  }
  return {
    day, items,
    missing: workout.filter(i => !i.id).map(i => i.place),
    adjusted: p.pain.length > 0 && workout.some(i => i.filled),
    grip: gripDay(p, shown),
    lighter: lighter.filter(t => items.some(i => i.ex.tags.includes(t))),
  }
}

/** Past midnight the numbers stay as they were shown; a workout left for longer is worked out again. */
export function todaysWorkout(d: Data, date: string): View {
  const draft = current(d, date)
  return view(d, draft, daysBetween(draft.date, date) === 1 ? draft.date : date)
}
/** A later day assumes that training goes on until then, so it shows only a break there has already been. */
export const previewWorkout = (d: Data, day: number, date: string, today: string) => view(d, newDraft(d, day, date), date, today)

/** What a list of exercises trains most: a set counts 1 for main muscles and half for the others. */
export function dayMuscles(items: Pick<Item, 'ex' | 'sets'>[]): { mostly: Muscle[]; also: Muscle[] } {
  const score = new Map<Muscle, number>()
  const add = (muscles: readonly Muscle[], n: number) => muscles.forEach(m => score.set(m, (score.get(m) ?? 0) + n))
  for (const { ex, sets } of items) { add(ex.primary, sets); add(ex.secondary, sets / 2) }
  const order = [...score].sort((a, b) => b[1] - a[1]).map(([m]) => m)
  return { mostly: order.slice(0, 3), also: order.slice(3, 5) }
}

/** Applies a change to the workout in progress, beginning it if needed. */
const edit = (d: Data, date: string, fn: (draft: Draft) => Draft): Data => ({ ...d, undo: null, draft: fn(current(d, date)) })

export const editItem = (d: Data, index: number, patch: Partial<DraftItem>, date: string): Data =>
  edit(d, date, draft => ({ ...draft, items: { ...draft.items, [index]: { done: false, ...draft.items[index], ...patch } } }))

export const setShort = (d: Data, short: boolean, date: string): Data => edit(d, date, draft => ({ ...draft, short }))

export const setEasier = (d: Data, on: boolean, date: string): Data =>
  edit(d, date, ({ easier: _, ...draft }) => (on ? { ...draft, easier: true } : draft))

/** Not through edit(): a recording is not a workout change, so Undo stays. */
export function attachRecording(d: Data, session: number, rec: Recording | null): Data {
  if (!d.sessions[session]) return d
  const { garmin: _, ...s } = d.sessions[session]
  return { ...d, sessions: d.sessions.map((x, i) => (i === session ? (rec ? { ...s, garmin: rec } : s) : x)) }
}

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

export const swapToday = (d: Data, index: number, id: string, date: string): Data =>
  edit(d, date, draft => ({
    ...draft, items: { ...draft.items, [index]: { done: false, ...(id === draft.workout[index].id ? {} : { swap: id }) } },
  }))

const put = (items: PlanItem[], index: number, id: string) => items.map((x, i) => (i === index ? fillPlace(x, id) : x))

/** Changes the workout in progress and, if its day is still in the plan, that day. */
export function swapForGood(d: Data, index: number, id: string, date: string): Data {
  const { day, workout } = current(d, date)
  const { place, id: old } = workout[index]
  return {
    ...edit(d, date, draft => ({ ...draft, workout: put(draft.workout, index, id), items: { ...draft.items, [index]: { done: false } } })),
    plan: { ...d.plan!, days: d.plan!.days.map(x => (x.theme === day && x.items[index]?.place === place ? { ...x, items: put(x.items, index, id) } : x)) },
    swappedOut: [...d.swappedOut.filter(x => x !== id && x !== old), ...(old && old !== id ? [old] : [])],
  }
}

/** Puts another exercise in place of `from` wherever the plan has it; `pick` chooses it per place. */
const replaceInPlan = (plan: Plan, from: string, pick: (day: TrainingDay, index: number) => string | undefined): Plan => ({
  ...plan,
  days: plan.days.map(day => {
    const index = day.items.findIndex(i => i.id === from)
    const to = index < 0 ? undefined : pick(day, index)
    return to ? { ...day, items: put(day.items, index, to) } : day
  }),
})
const has = (day: TrainingDay, id: string) => day.items.some(i => i.id === id)

export function finish(d: Data, date: string): { data: Data } | { error: 'nothingTicked' } {
  const { day, items } = todaysWorkout(d, date)
  const ticked = items.filter(i => i.done)
  if (!ticked.length) return { error: 'nothingTicked' }

  const p = d.profile!
  const targets = { ...d.targets }
  const notices: Notice[] = []
  let plan = d.plan!
  for (const i of ticked) {
    const key = targetKey(i.ex, i.low)
    const old = targets[key]
    const eased = !old || old.value !== i.planned
    const { target, event } = applyResult(i.ex, {
      value: i.planned, last: date, good: eased ? 0 : old.good, hard: eased ? 0 : old.hard,
      sessions: i.learning && (old?.sessions ?? 0) >= 3 ? 0 : old?.sessions ?? 0,
    }, i, { date, goodsNeeded: ageOn(p.birthday, date) >= 50 ? 3 : 2, range: i.high > i.low ? { low: i.low, high: i.high } : null })
    targets[key] = target

    const from = i.ex.id
    if (event === 'easier') plan = replaceInPlan(plan, from, (x, index) => {
      const wanted = easierOf[from]
      const fits = !has(x, wanted) && !d.swappedOut.includes(wanted) && isEligible(p, wanted, date)
      const to = fits ? wanted : swapOptions(p, x.theme, x.items, index, d.swappedOut, date)[0]
      if (to && !notices.some(n => n.from === from)) notices.push({ kind: 'easier', from, to })
      return to
    })
    if (event === 'offerHarder') {
      const to = harderOf[from]
      const free = plan.days.some(x => has(x, from) && !has(x, to))
      if (free && !byId[to].avoid.some(a => p.pain.includes(a))) notices.push({ kind: 'offerHarder', from, to })
    }
  }

  const { undo: _, ...before } = d
  return {
    data: {
      ...d, plan, targets, draft: null, undo: before,
      notices: [...d.notices.filter(n => !notices.some(x => x.from === n.from)), ...notices],
      sessions: [...d.sessions, {
        date, day,
        entries: ticked.map(({ ex, sets, reps, low, high, value, feedback }) =>
          ({ id: ex.id, sets, reps, value, ...(high > low && { low }), ...(feedback && { feedback }) })),
      }],
    },
  }
}

/** Takes back only what finishing changed, so calendar or measurement edits made since then stay. */
export function undoFinish(d: Data): Data {
  if (!d.undo) return d
  const { plan, targets, draft, notices } = d.undo
  // Only finish adds sessions; dropping the newest keeps recordings attached to older ones since.
  return { ...d, plan: plan && { ...plan, extrasSince: d.plan!.extrasSince, mainSince: d.plan!.mainSince }, targets, sessions: d.sessions.slice(0, -1), draft, notices, undo: null }
}

const rebuild = (d: Data, date: string): Data => ({
  ...d, plan: buildPlan(d.profile!, gymDayCount(d.weeks), d.swappedOut, date), notices: [], undo: null,
  draft: d.draft && anyDone(d.draft) ? d.draft : null, // nothing ticked: the change counts at once
})

export function updateProfile(d: Data, p: Profile, date: string): Data {
  const parts = ({ focus, style, experience, pain }: Profile) => JSON.stringify([focus, style, experience, [...pain].sort()])
  if (d.profile && parts(d.profile) === parts(p)) return { ...d, profile: p }
  return rebuild({ ...d, profile: p }, date)
}

/** Training days follow the calendar: another number of gym days gives a new plan at once. */
export function saveWeek(d: Data, days: WeekDays, from: string, today: string): Data {
  const next = changeWeek(d, days, from)
  return gymDayCount(next.weeks) === next.plan!.days.length ? next : rebuild(next, today)
}

export const dismissNotice = (d: Data, n: Notice): Data =>
  ({ ...d, notices: d.notices.filter(x => x.from !== n.from || x.kind !== n.kind) })

export const acceptHarder = (d: Data, n: Notice): Data => ({
  ...dismissNotice(d, n), undo: null, swappedOut: d.swappedOut.filter(id => id !== n.to),
  plan: replaceInPlan(d.plan!, n.from, x => (has(x, n.to) ? undefined : n.to)),
})

/** Every four weeks the extras move on by themselves, between workouts; the Today page says what changed. */
export function rotateIfDue(d: Data, date: string): Data {
  if (!d.plan || !extrasDue(d.plan, date) || Object.values(draftOn(d, date)?.items ?? {}).some(i => i?.done)) return d
  // refreshExtras restarts extrasSince, which mainSince falls back on, so pin it first.
  const plan = { ...refreshExtras(d.profile!, d.plan, d.swappedOut, date), mainSince: d.plan.mainSince ?? d.plan.extrasSince }
  const rotated = plan.days.flatMap((day, n) => day.items.flatMap((item, i) => {
    const from = d.plan!.days[n].items[i].id
    return from && item.id && from !== item.id ? [{ kind: 'rotated' as const, from, to: item.id }] : []
  }))
  return { ...d, plan, undo: null, draft: noneTicked(d), notices: [...d.notices.filter(n => n.kind !== 'rotated'), ...rotated] }
}

/** The stored draft only if something is ticked; otherwise a plan change drops it so Today shows the new plan. */
const noneTicked = (d: Data) => d.draft && anyDone(d.draft) ? d.draft : null

export const acceptVariant = (d: Data, n: Notice): Data => ({
  ...dismissNotice(d, n), undo: null, draft: noneTicked(d), swappedOut: d.swappedOut.filter(id => id !== n.to),
  plan: replaceInPlan(d.plan!, n.from, x => (has(x, n.to) ? undefined : n.to)),
})

/** Every eight weeks, between workouts, each training day may get one main lift offered a variant. */
export function offerVariants(d: Data, date: string): Data {
  const { plan } = d
  if (!plan || daysBetween(plan.mainSince ?? plan.extrasSince, date) < 56 || Object.values(draftOn(d, date)?.items ?? {}).some(i => i?.done)) return d
  const offers = plan.days.flatMap(day => {
    const lift = day.items.find(i => i.main && i.id && variantOf[i.id] && isEligible(d.profile!, variantOf[i.id], date)
      && !d.swappedOut.includes(variantOf[i.id]) && !plan.days.some(x => has(x, variantOf[i.id!])))
    return lift ? [{ kind: 'variant' as const, from: lift.id!, to: variantOf[lift.id!] }] : []
  }).filter((o, i, all) => all.findIndex(x => x.from === o.from) === i) // one tip per lift, even when two days share it
  return { ...d, plan: { ...plan, mainSince: date }, undo: null, draft: noneTicked(d), notices: [...d.notices.filter(n => n.kind !== 'variant'), ...offers] }
}
