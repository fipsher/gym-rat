import { byId } from './catalogue'
import { daysBetween } from './dates'
import { candidates, gripDay } from './days'
import { CARRY_SECONDS, firstValue, isHelp, isLoaded, repRange, repsFor, roundDown, setsFor, stepUp, targetKey, warmUp } from './dose'
import { current, newDraft, shownItems, started } from './draft'
import { afterBreak } from './progress'
import { isNext, lighterTags } from './schedule'
import { hurts } from './select'
import type { Data, DayName, Draft, DraftItem, Exercise, Feedback, Muscle, Place, PlanItem, Profile, Tag, WorkSet } from './types'

export interface Item {
  /** In the day's list of places. */ index: number
  ex: Exercise; sets: number
  /** Reps for today, inside low..high; low is the key's rep count. */ reps: number; low: number; high: number
  planned: number; value: number; changed: boolean; done: boolean; feedback?: Feedback
  work: WorkSet[]; warmWeights: number[]; prescribed: number
  warmUp: { reps: number; weight: number }[]
  /** Days since the last workout that ease it. */ off: number
  /** Fewer than 3 sessions on this target, or restarted after a long break. */
  learning: boolean
  /** Added to this workout by the person. */ extra?: true
}

export interface View {
  day: DayName; items: Item[]; missing: Place[]; lighter: Tag[]
  /** Something hurts and a place got an exercise from the fill list. */ adjusted: boolean
  /** Grip work for a climber, which the day's name then mentions. */ grip: boolean
  /** One set fewer than planned. */ easier: boolean
}

/** Longest time without a workout since that day. */
const gapSince = (d: Data, last: string, date: string): number => {
  const days = [last, ...d.sessions.map(s => s.date).filter(x => x > last && x <= date), date].sort()
  return Math.max(0, ...days.slice(1).map((x, i) => daysBetween(days[i], x)))
}

/**
 * Longest gap between workouts since this exercise was last done, so a break also eases the second workout back.
 * 12 weeks without the exercise itself, after an injury for example, counts as the longest break.
 */
function daysOff(d: Data, ex: Exercise, reps: number, date: string): number {
  const last = d.targets[targetKey(ex, reps)]?.last
    ?? Object.entries(d.targets).filter(([k]) => k.startsWith(`${ex.id}@`)).map(([, t]) => t.last).sort().at(-1)
  if (!last || last >= date) return 0 // a later date means the phone's clock was changed
  // An easy workout leaves the target as it was, but the exercise was done.
  const done = d.sessions.filter(s => s.light && s.date <= date && s.entries.some(e => e.id === ex.id)).map(s => s.date)
  return Math.max(daysBetween([last, ...done].sort().at(-1)!, date) >= 84 ? 56 : 0, gapSince(d, last, date))
}

/** What a workout on this date asks for: the last target, eased after a break. `low` and `high` are the rep range. */
export function askedFor(d: Data, ex: Exercise, low: number, high: number, date: string, off = daysOff(d, ex, low, date)) {
  const target = d.targets[targetKey(ex, low)]
  // Claude knew of a break before its advice, so only the time since then eases the numbers. The start stays careful.
  const since = target?.advised ? Math.min(off, target.advised < date ? gapSince(d, target.advised, date) : 0) : off
  const { restart } = afterBreak(ex, 0, off)
  const rest = afterBreak(ex, firstValue(d.profile!, ex, low, d.targets, date), since)
  const reps = high > low && !rest.restart ? Math.min(high, Math.max(low, target?.reps ?? low)) : low
  const floor = roundDown(ex, rest.value)
  const planned = !ex.step ? rest.value : isHelp(ex) && floor < rest.value ? stepUp(ex, floor) : floor
  return { planned, reps, restart, off }
}

const isFullBody = (day: DayName) => day === 'fullA' || day === 'fullB'
/** Days of the older plans, which have their own rep counts. */
const LEGACY: DayName[] = ['A', 'B', 'chestShouldersArms', 'backLegs', 'legsGlutes']

/** The exercise with the weight step chosen for it. */
const withStep = (d: Data, id: string): Exercise => (d.steps?.[id] ? { ...byId[id], step: d.steps[id] } : byId[id])

function rangeOf(p: Profile, day: DayName, main: boolean, ex: Exercise): { low: number; high: number } {
  const legacy = LEGACY.includes(day)
  const low = repsFor(p, main, ex, legacy)
  return { low, high: repRange(p, main, ex, legacy)?.high ?? low }
}

/** What the plan holds for a place, before a lighter day or a careful start takes sets off. */
export function plannedAt(d: Data, day: DayName, place: PlanItem & { id: string }, date: string) {
  const ex = withStep(d, place.id)
  const { low, high } = rangeOf(d.profile!, day, place.main, ex)
  const { planned: value, reps, off } = askedFor(d, ex, low, high, date)
  return { ex, low, high, value, reps, off, sets: setsFor(d.profile!, place, ex) }
}

/** Counts visits since the last long pause, including when returning to an existing installation. */
function startingUp(d: Data, { profile, day }: Draft, breakDate: string): boolean {
  const ramp = profile.experience === 0 ? 4 : 2
  const recent = d.sessions.slice(-ramp)
  return isFullBody(day) && (recent.length < ramp ||
    recent.some((s, i) => daysBetween(s.date, recent[i + 1]?.date ?? breakDate) >= 28))
}

interface Conditions { date: string; breakDate: string; starting: boolean; lighter: Tag[] }

function itemAt(d: Data, draft: Draft, index: number, place: PlanItem, ex: Exercise, { date, breakDate, starting, lighter }: Conditions): Item {
  const { profile: p, day } = draft
  const edit: DraftItem = draft.items[index] ?? { done: false }
  const { low, high } = rangeOf(p, day, place.main, ex)
  const { planned, reps, restart, off } = askedFor({ ...d, profile: p }, ex, low, high, date, daysOff(d, ex, low, breakDate))
  const value = edit.value ?? planned
  // Easier does not stack with the lighter day: one set off at most.
  const cut = ex.tags.some(t => lighter.includes(t)) || draft.easier ? 1 : 0
  const normal = setsFor(p, place, ex)
  const prescribed = edit.asked ?? Math.max(1, (starting || restart ? Math.min(2, normal) : normal) - cut)
  const work: WorkSet[] = edit.work ?? Array.from({ length: prescribed }, () => ({
    amount: Math.max(1, Math.round(reps || (isLoaded(ex) ? CARRY_SECONDS : value))), done: edit.done,
  }))
  return {
    index, ex, off, reps, low, high, value, planned, changed: value !== planned,
    sets: work.length, prescribed, work, warmWeights: edit.warmWeights ?? [],
    done: edit.done, feedback: edit.feedback, warmUp: edit.warmPlan ?? warmUp(ex, place.main, work[0].weight ?? value),
    learning: restart || (d.targets[targetKey(ex, low)]?.sessions ?? 0) < 3, ...(place.extra && { extra: true as const }),
  }
}

/** Breaks are measured on breakDate, lighter days on date. */
function view(d: Data, draft: Draft, date: string, breakDate = date): View {
  const { profile: p, day, workout } = draft
  const lighter = lighterTags(d, date)
  const conditions = { date, breakDate, starting: startingUp(d, draft, breakDate), lighter }
  const items: Item[] = []
  const shown = shownItems(draft)
  let before = 0
  for (const [index, place] of shown.entries()) {
    if (!place.id || (!place.extra && ++before > 4 && draft.short && !started(draft.items[index]))) continue
    items.push(itemAt(d, draft, index, place, withStep(d, place.id), conditions))
  }
  return {
    day, items,
    missing: workout.filter(i => !i.id).map(i => i.place),
    adjusted: p.pain.length > 0 && (workout.some(i => !i.extra && (i.filled || hurts(p, byId[candidates[i.place][0]])))
      || (isFullBody(day) && p.pain.includes('knee'))),
    grip: gripDay(p, shown), easier: !!draft.easier,
    lighter: lighter.filter(t => items.some(i => i.ex.tags.includes(t))),
  }
}

/** Past midnight the numbers stay as they were shown; a workout left for longer is worked out again. */
export function todaysWorkout(d: Data, date: string): View {
  return viewOn(d, current(d, date), date)
}

export const viewOn = (d: Data, draft: Draft, date: string) => view(d, draft, daysBetween(draft.date, date) === 1 ? draft.date : date)

/** A later day assumes that training goes on until then, so it shows only a break there has already been. */
export const previewWorkout = (d: Data, day: number, date: string, today: string) => 
  view(d, newDraft(d, day, date, isNext(d, date, today)), date, today)

/** What a list of exercises trains most: a set counts 1 for main muscles and half for the others. */
export function dayMuscles(items: Pick<Item, 'ex' | 'sets'>[]): { mostly: Muscle[]; also: Muscle[] } {
  const score = new Map<Muscle, number>()
  const add = (muscles: readonly Muscle[], n: number) => muscles.forEach(m => score.set(m, (score.get(m) ?? 0) + n))
  for (const { ex, sets } of items) { add(ex.primary, sets); add(ex.secondary, sets / 2) }
  const order = [...score].sort((a, b) => b[1] - a[1]).map(([m]) => m)
  return { mostly: order.slice(0, 3), also: order.slice(3, 5) }
}
