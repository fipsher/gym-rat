import { byId } from './catalogue'
import { isHelp, isLoaded, roundDown, roundNearest, stepDown, stepUp } from './dose'
import { ageOn, daysBetween, weekday } from './dates'
import type { Data, Entry, Exercise, Feedback, Goal, Muscle, Target } from './types'

export const WEIGH_EVERY = 14

/** Counts from the last measurement, the last dismissal or the first workout, whichever is latest. */
export const weighDue = (d: Data, date: string) => {
  const since = [d.measurements.at(-1)?.date, d.weighReminded, d.sessions[0]?.date].filter(x => x != null).sort().at(-1)
  return !!since && daysBetween(since, date) >= (d.weighEvery ?? WEIGH_EVERY)
}

export const easierOf: Record<string, string> = {
  'pull-up': 'assisted-pull-up', 'push-up': 'incline-push-up', 'scapular-pull-up': 'dead-hang', 'hanging-knee-raise': 'plank',
}
export const harderOf: Record<string, string> = {
  'incline-push-up': 'push-up', 'glute-bridge': 'hip-thrust', 'assisted-pull-up': 'pull-up',
}

/** Main lifts offered as a change every 8 weeks; the pairs go both ways, so switching back gives the alternation. */
export const variantOf: Record<string, string> = {
  'squat': 'leg-press', 'leg-press': 'squat', 'bench-press': 'dumbbell-bench-press', 'dumbbell-bench-press': 'bench-press',
  'romanian-deadlift': 'dumbbell-romanian-deadlift', 'dumbbell-romanian-deadlift': 'romanian-deadlift',
  'seated-row': 'one-arm-dumbbell-row', 'one-arm-dumbbell-row': 'seated-row', 'lat-pulldown': 'machine-row', 'machine-row': 'lat-pulldown',
  'seated-dumbbell-press': 'machine-shoulder-press', 'machine-shoulder-press': 'seated-dumbbell-press', 'incline-dumbbell-press': 'machine-chest-press',
}

/** Reps and holds only move inside these limits on their own; a typed value may be outside. */
const limits = (ex: Exercise) =>
  ex.kind === 'W' ? { low: ex.id === 'pull-up' ? 3 : 5, high: 15 }
    : ex.kind === 'H' ? { low: 10, high: 60 } : { low: 0, high: Infinity }

const harder = (ex: Exercise, v: number) =>
  isHelp(ex) ? stepDown(ex, v) : v >= limits(ex).high ? v : stepUp(ex, v)

const lighter = (ex: Exercise, v: number) =>
  isHelp(ex) ? Math.max(stepUp(ex, v), roundNearest(ex, v * 1.05))
    : v <= limits(ex).low ? v
      : ex.kind === 'W' || ex.kind === 'H' ? stepDown(ex, v)
        : Math.min(stepDown(ex, v), roundDown(ex, v * 0.95))

const ease = (ex: Exercise, value: number, factor: number) =>
  isHelp(ex) ? roundNearest(ex, value / factor)
    : Math.min(value, Math.max(limits(ex).low, roundDown(ex, value * factor)))

/** Planned value after time off. A clock that moved backwards gives negative days, which is no break. */
export function afterBreak(ex: Exercise, value: number, daysOff: number): { value: number; restart: boolean } {
  const factor = daysOff >= 56 ? 0.7 : daysOff >= 28 ? 0.8 : daysOff >= 14 ? 0.9 : 1
  if (factor === 1) return { value, restart: false }
  return { value: ease(ex, value, factor), restart: factor === 0.7 }
}

/**
 * After a Pain mark: 10% easier, like two weeks off, than the easiest of the plan and what was used.
 * Help rises at least one step. The lowest weight, reps or hold stays.
 */
export function afterPain(ex: Exercise, planned: number, used: number[] = []): number {
  if (isHelp(ex)) {
    const help = Math.max(planned, ...used)
    return Math.max(stepUp(ex, help), ease(ex, help, 0.9))
  }
  return ease(ex, Math.max(Math.min(planned, ...used), Math.min(planned, limits(ex).low)), 0.9)
}

/** prev.value is the planned value, after any break reduction. */
export function applyResult(
  ex: Exercise, prev: Target, r: { value: number; reps?: number; changed: boolean; feedback?: Feedback },
  ctx: { date: string; goodsNeeded: 2 | 3; range?: { low: number; high: number } | null },
): { target: Target; event?: 'easier' | 'offerHarder' } {
  const feedback = r.feedback ?? 'good'
  const base = r.changed ? r.value : prev.value
  const good = feedback === 'good' ? (r.changed ? 0 : prev.good) + 1 : 0
  const hard = feedback === 'hard' ? (r.changed ? 0 : prev.hard) + 1 : 0
  const { range } = ctx
  const reps = range ? r.reps ?? range.low : undefined
  const next = (value: number, counts = { good: 0, hard: 0 }, to = reps): Target =>
    ({ value, ...counts, sessions: prev.sessions + 1, last: ctx.date, ...(to !== undefined && { reps: to }) })

  // Good inside a rep range adds a rep; at the top the weight waits for goodsNeeded - 1 goods there (2 from age 50).
  if (range && feedback === 'good' && reps! < range.high) return { target: next(base, undefined, reps! + 1) }
  if (range && feedback === 'good' && good < ctx.goodsNeeded - 1) return { target: next(base, { good, hard: 0 }) }

  if (feedback === 'easy' || good >= ctx.goodsNeeded - (range ? 1 : 0)) {
    const value = harder(ex, base)
    const atTop = isHelp(ex) ? value === 0 : value === base
    return { target: next(value, undefined, feedback === 'good' ? range?.low : reps), ...(atTop && harderOf[ex.id] ? { event: 'offerHarder' } : {}) }
  }
  if (feedback === 'failed' || hard >= 2) {
    const value = lighter(ex, base)
    return { target: next(value), ...(value === base && easierOf[ex.id] ? { event: 'easier' } : {}) }
  }
  return { target: next(base, { good, hard }) }
}

/**
 * What a logged result makes of the target the workout started from.
 * Null keeps that target: the workout was an easy one, or a set was missed or cut short. Pain makes it lighter.
 */
export function resultOf(ex: Exercise, e: Entry, goal: Goal, date: string, birthday: string): ReturnType<typeof applyResult> | null {
  if (goal.light) return null
  const least = Math.min(...(e.amounts ?? [e.reps || e.value]))
  const incomplete = !!e.weights || goal.missed || least < goal.least
  const old = goal.target
  if (e.feedback === 'pain') {
    const used = isLoaded(ex) ? e.weights ?? [e.value] : [least]
    return { target: { value: afterPain(ex, goal.value, used), good: 0, hard: 0, sessions: old?.sessions ?? 0, last: date } }
  }
  if (incomplete && e.feedback !== 'failed' && e.feedback !== 'hard') return null
  const low = e.low ?? e.reps
  const eased = !old || old.value !== goal.value
  return applyResult(ex, {
    value: goal.value, last: date, good: eased ? 0 : old.good, hard: eased ? 0 : old.hard,
    sessions: goal.learning && (old?.sessions ?? 0) >= 3 ? 0 : old?.sessions ?? 0,
  }, { value: e.value, reps: e.reps, changed: e.value !== goal.value, feedback: e.feedback },
  { date, goodsNeeded: ageOn(birthday, date) >= 50 ? 3 : 2, range: goal.high > low ? { low, high: goal.high } : null })
}

// Each completed working set counts once for each primary muscle.
export function weeklySets(d: Data, today: string) {
  const totals = new Map<Muscle, number>()
  for (const session of d.sessions) {
    const age = daysBetween(session.date, today)
    if (age < 0 || age > weekday(today)) continue
    for (const entry of session.entries) for (const muscle of byId[entry.id].primary)
      totals.set(muscle, (totals.get(muscle) ?? 0) + entry.sets)
  }
  return [...totals].sort((a, b) => b[1] - a[1])
}

export interface Series { id: string; reps: number; unit: 'kg' | 'reps' | 'seconds'; points: { date: string; value: number }[]; last: { sets: number; reps: number; amounts?: number[]; weights?: number[] } }

/** One line per exercise and rep count, most recently done first. Easy workouts would look like lost strength. */
export function seriesFor(d: Data): Series[] {
  const lines = new Map<string, Series>()
  for (const s of d.sessions) if (!s.light) for (const { id, sets, reps, value, low, amounts, weights } of s.entries) {
    const bottom = low ?? reps
    const key = `${id}@${bottom}`
    const line = lines.get(key)
    if (line) { line.points.push({ date: s.date, value }); line.last = { sets, reps, amounts, weights } }
    else {
      const { kind } = byId[id]
      lines.set(key, { id, reps: bottom, unit: kind === 'W' ? 'reps' : kind === 'H' ? 'seconds' : 'kg', points: [{ date: s.date, value }], last: { sets, reps, amounts, weights } })
    }
  }
  const last = (s: Series) => s.points.at(-1)!.date
  return [...lines.values()].sort((a, b) => (last(a) === last(b) ? 0 : last(a) < last(b) ? 1 : -1))
}
