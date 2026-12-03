import { byId } from './catalogue'
import { LETTERS, SLOTS } from './data'
import { ageOn, daysBetween } from './dates'
import { firstValue, repsFor, setsFor, targetKey, warmUp } from './dose'
import { afterBreak, applyResult, easierOf, harderOf } from './progress'
import { lighterTags, nextLetter } from './schedule'
import { buildPlan, isEligible, refreshExtras, swapOptions } from './select'
import type { Data, Draft, DraftItem, Exercise, Feedback, Letter, Notice, Plan, Profile, Slot, Tag, Workout } from './types'

export interface Item {
  slot: Slot; ex: Exercise; sets: number; reps: number
  planned: number; value: number; changed: boolean; done: boolean; feedback?: Feedback
  warmUp: { reps: number; weight: number }[]
  /** Fewer than 3 sessions on this target, or restarted after a long break. */
  learning: boolean
}
export interface View { letter: Letter; items: Item[]; missing: Slot[]; lighter: Tag[] }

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

const newDraft = (d: Data, letter: Letter, date: string): Draft =>
  ({ date, letter, short: false, profile: d.profile!, workout: { ...d.plan![letter] }, items: {} })

const anyDone = (draft: Draft) => Object.values(draft.items).some(i => i.done)

/** The workout in progress. One begun on another day counts only if something in it is ticked. */
export const draftOn = (d: Data, date: string): Draft | null =>
  d.draft && (d.draft.date === date || anyDone(d.draft)) ? d.draft : null

const current = (d: Data, date: string) => draftOn(d, date) ?? newDraft(d, nextLetter(d), date)

const shownId = (draft: Draft, slot: Slot) => draft.items[slot]?.swap ?? draft.workout[slot]

/** Breaks are measured on breakDate, lighter days on date. */
function view(d: Data, draft: Draft, date: string, breakDate = date): View {
  const { profile: p, letter } = draft
  const lighter = lighterTags(d, date)
  const items: Item[] = []
  for (const slot of SLOTS) {
    const id = shownId(draft, slot)
    const edit = draft.items[slot]
    if (!id || (draft.short && (slot === 'focus2' || slot === 'core') && !edit?.done)) continue
    const ex = byId[id]
    const reps = repsFor(p, slot, ex)
    const rest = afterBreak(ex, firstValue(p, ex, reps, d.targets, date), daysOff(d, ex, reps, breakDate))
    const value = edit?.value ?? rest.value
    items.push({
      slot, ex, reps, value, planned: rest.value, changed: value !== rest.value,
      sets: Math.max(1, setsFor(p, slot, ex) - (ex.tags.some(t => lighter.includes(t)) ? 1 : 0)),
      done: edit?.done ?? false, feedback: edit?.feedback, warmUp: warmUp(ex, slot, value),
      learning: rest.restart || (d.targets[targetKey(ex, reps)]?.sessions ?? 0) < 3,
    })
  }
  return {
    letter, items,
    missing: SLOTS.filter(s => !draft.workout[s]),
    lighter: lighter.filter(t => items.some(i => i.ex.tags.includes(t))),
  }
}

/** Past midnight the numbers stay as they were shown; a workout left for longer is worked out again. */
export function todaysWorkout(d: Data, date: string): View {
  const draft = current(d, date)
  return view(d, draft, daysBetween(draft.date, date) === 1 ? draft.date : date)
}
/** A later day assumes that training goes on until then, so it shows only a break there has already been. */
export const previewWorkout = (d: Data, letter: Letter, date: string, today: string) => view(d, newDraft(d, letter, date), date, today)

/** Applies a change to the workout in progress, beginning it if needed. */
const edit = (d: Data, date: string, fn: (draft: Draft) => Draft): Data => ({ ...d, undo: null, draft: fn(current(d, date)) })

export const editItem = (d: Data, slot: Slot, patch: Partial<DraftItem>, date: string): Data =>
  edit(d, date, draft => ({ ...draft, items: { ...draft.items, [slot]: { done: false, ...draft.items[slot], ...patch } } }))

export const setShort = (d: Data, short: boolean, date: string): Data => edit(d, date, draft => ({ ...draft, short }))

/** Suitable replacements that are in neither today's list nor the plan behind it, so nothing can appear twice. */
export function optionsFor(d: Data, slot: Slot, date: string): string[] {
  const draft = current(d, date)
  const shown = Object.fromEntries(SLOTS.map(s => [s, shownId(draft, s)])) as Workout
  const behind = [...SLOTS.filter(s => s !== slot).flatMap(s => [draft.workout[s], d.plan![draft.letter][s]])]
  return swapOptions(d.profile!, shown, draft.letter, slot, d.swappedOut, date).filter(id => !behind.includes(id))
}

export const swapToday = (d: Data, slot: Slot, id: string, date: string): Data =>
  edit(d, date, draft => ({
    ...draft, items: { ...draft.items, [slot]: { done: false, ...(id === draft.workout[slot] ? {} : { swap: id }) } },
  }))

export function swapForGood(d: Data, slot: Slot, id: string, date: string): Data {
  const { letter, workout } = current(d, date)
  const old = workout[slot] ?? d.plan![letter][slot]
  return {
    ...edit(d, date, draft => ({ ...draft, workout: { ...draft.workout, [slot]: id }, items: { ...draft.items, [slot]: { done: false } } })),
    plan: { ...d.plan!, [letter]: { ...d.plan![letter], [slot]: id } },
    swappedOut: [...d.swappedOut.filter(x => x !== id && x !== old), ...(old && old !== id ? [old] : [])],
  }
}

/** Puts `to` in place of `from` wherever the plan has it; `pick` may choose something else per place. */
function replaceInPlan(plan: Plan, from: string, pick: (w: Workout, letter: Letter, slot: Slot) => string | undefined): Plan {
  const next = { ...plan }
  for (const letter of LETTERS) for (const slot of SLOTS) if (next[letter][slot] === from) {
    const to = pick(next[letter], letter, slot)
    if (to) next[letter] = { ...next[letter], [slot]: to }
  }
  return next
}
const has = (w: Workout, id: string) => Object.values(w).includes(id)

export function finish(d: Data, date: string): { data: Data } | { error: 'nothingTicked' } {
  const { letter, items } = todaysWorkout(d, date)
  const ticked = items.filter(i => i.done)
  if (!ticked.length) return { error: 'nothingTicked' }

  const p = d.profile!
  const targets = { ...d.targets }
  const notices: Notice[] = []
  let plan = d.plan!
  for (const i of ticked) {
    const key = targetKey(i.ex, i.reps)
    const old = targets[key]
    const eased = !old || old.value !== i.planned
    const { target, event } = applyResult(i.ex, {
      value: i.planned, last: date, good: eased ? 0 : old.good, hard: eased ? 0 : old.hard,
      sessions: i.learning && (old?.sessions ?? 0) >= 3 ? 0 : old?.sessions ?? 0,
    }, i, { date, goodsNeeded: ageOn(p.birthday, date) >= 50 ? 3 : 2 })
    targets[key] = target

    const from = i.ex.id
    if (event === 'easier') plan = replaceInPlan(plan, from, (w, l, slot) => {
      const wanted = easierOf[from]
      const fits = !has(w, wanted) && !d.swappedOut.includes(wanted) && isEligible(p, wanted, date)
      const to = fits ? wanted : swapOptions(p, w, l, slot, d.swappedOut, date)[0]
      if (to && !notices.some(n => n.from === from)) notices.push({ kind: 'easier', from, to })
      return to
    })
    if (event === 'offerHarder') {
      const to = harderOf[from]
      const free = LETTERS.some(l => has(plan[l], from) && !has(plan[l], to))
      if (free && !byId[to].avoid.some(a => p.pain.includes(a))) notices.push({ kind: 'offerHarder', from, to })
    }
  }

  const { undo: _, ...before } = d
  return {
    data: {
      ...d, plan, targets, draft: null, undo: before,
      notices: [...d.notices.filter(n => !notices.some(x => x.from === n.from)), ...notices],
      sessions: [...d.sessions, {
        date, letter,
        entries: ticked.map(({ ex, sets, reps, value, feedback }) => ({ id: ex.id, sets, reps, value, ...(feedback && { feedback }) })),
      }],
    },
  }
}

/** Takes back only what finishing changed, so calendar or measurement edits made since then stay. */
export function undoFinish(d: Data): Data {
  if (!d.undo) return d
  const { plan, targets, sessions, draft, notices } = d.undo
  return { ...d, plan: plan && { ...plan, extrasSince: d.plan!.extrasSince }, targets, sessions, draft, notices, undo: null }
}

export function updateProfile(d: Data, p: Profile, date: string): Data {
  const parts = ({ focus, style, experience, pain }: Profile) => JSON.stringify([focus, style, experience, [...pain].sort()])
  if (d.profile && parts(d.profile) === parts(p)) return { ...d, profile: p }
  const draft = d.draft && anyDone(d.draft) ? d.draft : null // nothing ticked: the change counts at once
  return { ...d, profile: p, plan: buildPlan(p, d.swappedOut, date), draft, notices: [], undo: null }
}

export const dismissNotice = (d: Data, n: Notice): Data =>
  ({ ...d, notices: d.notices.filter(x => x.from !== n.from || x.kind !== n.kind) })

export const acceptHarder = (d: Data, n: Notice): Data => ({
  ...dismissNotice(d, n), undo: null, swappedOut: d.swappedOut.filter(id => id !== n.to),
  plan: replaceInPlan(d.plan!, n.from, w => (has(w, n.to) ? undefined : n.to)),
})

export const acceptExtras = (d: Data, date: string): Data =>
  ({ ...d, undo: null, plan: refreshExtras(d.profile!, d.plan!, d.swappedOut, date) })
export const declineExtras = (d: Data, date: string): Data => ({ ...d, plan: { ...d.plan!, extrasSince: date } })
