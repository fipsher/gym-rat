import { byId } from './catalogue'
import { CARRY_SECONDS, isLoaded, logged, targetKey } from './dose'
import { resultOf } from './progress'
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

const sameTarget = (a: Target | null, b: Target | null) => a === b || (!!a && !!b
  && a.value === b.value && a.good === b.good && a.hard === b.hard && a.sessions === b.sessions && a.last === b.last && a.reps === b.reps)

/** The target an entry led to; what it started from if the result did not count. */
const outcome = (d: Data, e: Entry, date: string) => {
  const result = resultOf(savedItem(d, e).ex, e, e.goal!, date, d.profile!.birthday)
  return { target: result?.target ?? e.goal!.target, event: result?.event }
}

/**
 * Older saves do not say what the workout asked for. If the target surely came from this one, the corrected
 * number takes the place of the wrong one, and a run of good workouts starts again.
 */
function guessTarget(d: Data, session: Session, before: Entry, after: Entry): Target | undefined {
  const old: Target | undefined = d.targets[keyOf(before)]
  const others = d.sessions.filter(s => s !== session && s.date === session.date && s.entries.some(e => keyOf(e) === keyOf(before)))
  if (old?.last !== session.date || others.length || before.value === after.value) return old
  // One short set of a bodyweight exercise or hold does not lower the next one.
  const value = isLoaded(byId[after.id]) ? after.value : Math.max(...setsOf(after).map(s => s.amount))
  return { ...old, value, good: 0, hard: 0, ...(old.reps !== undefined && { reps: lowOf(before) }) }
}

/** Replaces the numbers of a saved workout. Later workouts of the same exercise keep deciding its next weight. */
export function correctSession(d: Data, index: number, entries: Entry[], today: string): Data {
  const session = d.sessions[index]
  if (!session || entries.length !== session.entries.length) return d
  const changed = entries.flatMap((after, i) => same(session.entries[i], after) ? [] : [{ before: session.entries[i], after }])
  if (!changed.length) return d

  const targets = { ...d.targets }
  let { notices, sessions } = d
  for (const { before, after } of changed) {
    const key = keyOf(before)
    if (!before.goal) {
      const target = guessTarget(d, session, before, after)
      if (target) targets[key] = target
      continue
    }
    const was = outcome(d, before, session.date), now = outcome(d, after, session.date)
    // Another target means that another workout has decided it, unless only this one can have (a new weight step changes the sum).
    const alone = d.targets[key]?.last === session.date
      && !d.sessions.some((s, i) => i !== index && s.date === session.date && s.entries.some(e => keyOf(e) === key))
    if (!alone && !sameTarget(was.target, d.targets[key] ?? null)) continue
    if (now.target) targets[key] = now.target
    else delete targets[key]
    // Later workouts that did not count started from the target replaced here.
    sessions = sessions.map((s, i) => i <= index ? s : { ...s, entries: s.entries.map(e =>
      e.goal && keyOf(e) === key && sameTarget(e.goal.target, was.target) ? { ...e, goal: { ...e.goal, target: now.target } } : e) })
    if (was.event === 'offerHarder' && now.event !== 'offerHarder') notices = notices.filter(n => n.kind !== 'offerHarder' || n.from !== before.id)
  }
  // What is already ticked in the workout in progress was done with the numbers shown then.
  let kept = d
  if (draftOn(d, today)) for (const i of todaysWorkout(d, today).items) {
    if (changed.some(c => c.after.id === i.ex.id) && i.work.some(s => s.done)) {
      kept = editItem(kept, i.index, { value: i.value, work: i.work, reps: i.reps }, today)
    }
  }
  return {
    ...kept, targets, notices, undo: null,
    sessions: sessions.map((s, i) => i === index ? { ...s, entries: s.entries.map((e, j) => same(e, entries[j]) ? e : entries[j]) } : s),
  }
}
