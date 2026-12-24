import { byId } from './catalogue'
import { ageOn } from './dates'
import { CARRY_SECONDS, firstValue, isLegacy, isLoaded, logged, repRange, repsFor, targetKey } from './dose'
import { applyResult } from './progress'
import type { Data, Entry, Session, Target, WorkSet } from './types'
import { draftOn, editItem, todaysWorkout } from './workout'

/** The sets behind an entry. Older entries have only a set count and one number for all sets. */
function setsOf(e: Entry): WorkSet[] {
  const ex = byId[e.id]
  const amount = Math.max(1, Math.round(e.reps || (isLoaded(ex) ? CARRY_SECONDS : e.value)))
  return Array.from({ length: e.sets }, (_, i) => ({
    amount: e.amounts?.[i] ?? amount, ...(isLoaded(ex) && { weight: e.weights?.[i] ?? e.value }), done: true,
  }))
}

const same = (a: Entry, b: Entry) => {
  const other = setsOf(b)
  return a.sets === b.sets && setsOf(a).every((s, i) => s.amount === other[i].amount && s.weight === other[i].weight)
}
/** Bottom of the rep range: it stays, so the corrected result keeps its target and Progress line. */
const lowOf = (e: Entry) => e.low ?? e.reps
const keyOf = (e: Entry) => targetKey(byId[e.id], lowOf(e))

/** An entry in the form the set table shows. */
export function savedItem(d: Data, e: Entry) {
  const step = d.steps?.[e.id]
  return {
    ex: step ? { ...byId[e.id], step } : byId[e.id], sets: e.sets, reps: e.reps, low: e.reps, high: e.reps, value: e.value,
    work: setsOf(e), warmWeights: [], warmUp: [], done: true,
  }
}

export function correctEntry(e: Entry, work: WorkSet[]): Entry {
  const { weights: _, ...rest } = e
  const { weights, ...log } = logged(byId[e.id], work, e)
  return { ...rest, ...log, ...(weights && { weights }), ...((e.low !== undefined || log.reps !== lowOf(e)) && { low: lowOf(e) }) }
}

/**
 * The target after a correction, or null to leave it alone. Targets keep no history, so the corrected result
 * counts like a weight typed in by hand: it becomes the base and a run of good workouts starts again.
 */
function correctedTarget(d: Data, session: Session, before: Entry, after: Entry): Target | null {
  const p = d.profile!
  const { date } = session
  const ex = savedItem(d, after).ex
  const low = lowOf(before)
  const old: Target | undefined = d.targets[keyOf(before)]
  if (after.feedback === 'pain' || (old && old.last > date)) return null

  const short = (e: Entry, least: number) => !!e.weights || Math.min(...setsOf(e).map(s => s.amount)) < least
  const floor = isLoaded(ex) ? low || CARRY_SECONDS : 0
  const counts = after.feedback === 'failed' || after.feedback === 'hard'
  const legacy = isLegacy(session.day)
  const main = d.plan!.days.some(x => x.items.some(i => i.id === ex.id && i.main))
  const range = [main, !main].filter(m => repsFor(p, m, ex, legacy) === low).map(m => repRange(p, m, ex, legacy))[0] ?? null

  if (old?.last === date) {
    // The target came from this workout. A result that falls short earns no progress, but its weight still replaces the wrong one.
    if (!counts && short(after, floor)) return { value: after.value, good: 0, hard: 0, sessions: old.sessions, last: date, ...(range && { reps: range.low }) }
  } else {
    // The workout had not counted. It does now only if the wrong numbers were what held it back.
    const least = isLoaded(ex) ? (low ? old?.reps ?? low : CARRY_SECONDS) : firstValue(p, ex, low, d.targets, date)
    if (!short(before, least) || short(after, least)) return null
  }
  return applyResult(ex, {
    value: after.value, good: 0, hard: 0, last: date, sessions: old ? old.sessions - (old.last === date ? 1 : 0) : 0,
  }, { value: after.value, reps: after.reps, changed: true, feedback: after.feedback },
  { date, goodsNeeded: ageOn(p.birthday, date) >= 50 ? 3 : 2, range }).target
}

/** Replaces the numbers of a saved workout. Later workouts of the same exercise keep deciding its next weight. */
export function correctSession(d: Data, index: number, entries: Entry[], today: string): Data {
  const session = d.sessions[index]
  if (!session || entries.length !== session.entries.length) return d
  const changed = entries.flatMap((after, i) => same(session.entries[i], after) ? [] : [{ before: session.entries[i], after }])
  if (!changed.length) return d

  const targets = { ...d.targets }
  for (const { before, after } of changed) {
    const again = d.sessions.slice(index + 1).some(s => s.date === session.date && s.entries.some(e => keyOf(e) === keyOf(before)))
    const target = again ? null : correctedTarget(d, session, before, after)
    if (target) targets[keyOf(before)] = target
  }
  // What is already ticked in the workout in progress was done with the numbers shown then.
  let kept = d
  if (draftOn(d, today)) for (const i of todaysWorkout(d, today).items) {
    if (changed.some(c => c.after.id === i.ex.id) && i.work.some(s => s.done)) {
      kept = editItem(kept, i.index, { value: i.value, work: i.work }, today)
    }
  }
  return {
    ...kept, targets, undo: null,
    sessions: d.sessions.map((s, i) => i === index ? { ...s, entries: s.entries.map((e, j) => same(e, entries[j]) ? e : entries[j]) } : s),
  }
}
