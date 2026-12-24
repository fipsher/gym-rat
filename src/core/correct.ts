import { byId } from './catalogue'
import { CARRY_SECONDS, isLoaded, logged, targetKey } from './dose'
import { resultOf } from './progress'
import { hurts } from './select'
import type { Data, Entry, Goal, Moved, Session, Target, WorkSet } from './types'
import { anyDone, askedFor, draftOn, editItem, putBack, react, todaysWorkout } from './workout'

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

const resultFor = (d: Data, e: Entry, date: string) => resultOf(savedItem(d, e).ex, e, e.goal!, date, d.profile!.birthday)

/**
 * Older saves do not say what the workout asked for. If the target surely came from this one, the corrected
 * number takes the place of the wrong one, and a run of good workouts starts again.
 */
function guessTarget(d: Data, session: Session, before: Entry, after: Entry, old: Target | null): Target | null {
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
  let plan = d.plan!
  const moved = new Map<Entry, Moved[]>()
  for (const { before, after } of changed) {
    const { id } = before
    const key = keyOf(before)
    const was = before.goal ? resultFor(d, before, session.date) : null, now = after.goal ? resultFor(d, after, session.date) : null
    // A later workout may have moved the target on, but it kept the one it started from.
    const next = d.sessions.slice(index + 1).flatMap(s => s.entries).find(e => e.goal && keyOf(e) === key)
    const old = before.goal ? was?.target ?? before.goal.target : next?.goal!.target ?? d.targets[key] ?? null
    let target = before.goal ? now?.target ?? before.goal.target : guessTarget(d, session, before, after, old)
    if (!before.goal && target === old) continue
    // Later workouts started from this target, up to the first one that counted: that one has decided the next weight since.
    let decided: ReturnType<typeof resultFor> = null
    sessions = sessions.map((s, i) => i <= index || decided ? s : { ...s, entries: s.entries.map(e => {
      if (!e.goal || keyOf(e) !== key) return e
      decided ??= resultFor(d, e, s.date)
      const fixed = { ...e, goal: { ...(decided ? e.goal : rebased(d, i, e, old, target)), target } }
      if (!decided) target = resultFor(d, fixed, s.date)?.target ?? target
      return fixed
    }) })
    if (!decided) {
      if (target) targets[key] = target
      else delete targets[key]
    }

    // The same for what the result said about the exercise itself.
    if (was?.event === now?.event) continue
    if (was?.event === 'easier') {
      // Not if it has started to hurt or was swapped out since.
      if (!hurts(d.profile!, byId[id]) && !d.swappedOut.includes(id)) plan = putBack(plan, id, before.goal?.moved ?? [])
      moved.set(after, [])
    }
    if (was?.event && !(decided && later(d, index, key)?.event === was.event)) {
      notices = notices.filter(n => n.from !== id || n.kind !== was.event)
    }
    if (!decided && now?.event) {
      const next = react({ ...d, plan }, id, now.event, session.date)
      plan = next.plan
      moved.set(after, next.moved)
      if (next.notices.length) notices = [...notices.filter(n => n.from !== id), ...next.notices]
    }
  }
  const settle = (e: Entry): Entry => {
    if (!e.goal) return e
    const { moved: old, ...goal } = e.goal
    const days = moved.get(e) ?? old
    return { ...e, goal: { ...goal, ...(days?.length && { moved: days }) } }
  }
  const fixed: Data = {
    ...d, plan, targets, notices, undo: null, draft: plan === d.plan || anyDone(d.draft) ? d.draft : null,
    sessions: sessions.map((s, i) => i === index ? { ...s, entries: s.entries.map((e, j) => same(e, entries[j]) ? e : settle(entries[j])) } : s),
  }
  return keepTicked(d, fixed, changed.map(c => c.after.id), today)
}

/** What a later workout would have asked for, had the target before it been right. */
function rebased(d: Data, index: number, e: Entry, was: Target | null, now: Target | null): Goal {
  const goal = e.goal!
  const { ex } = savedItem(d, e)
  const low = lowOf(e)
  const ask = (target: Target | null) => {
    const { [keyOf(e)]: _, ...others } = d.targets
    const { planned, reps } = askedFor({ ...d, targets: target ? { ...others, [keyOf(e)]: target } : others, sessions: d.sessions.slice(0, index) },
      ex, low, goal.high, d.sessions[index].date)
    return { value: planned, least: reps || (isLoaded(ex) ? CARRY_SECONDS : planned) }
  }
  const wrong = ask(was), right = ask(now)
  // Anything else was typed by hand.
  return goal.value === wrong.value && goal.least === wrong.least ? { ...goal, ...right } : goal
}

/** The last result after this workout that counted. */
const later = (d: Data, index: number, key: string) => d.sessions.slice(index + 1).flatMap(s =>
  s.entries.filter(e => e.goal && keyOf(e) === key).map(e => resultFor(d, e, s.date))).findLast(r => r)

/** Sets ticked in the workout in progress keep the numbers they were done with; the others follow the correction. */
function keepTicked(before: Data, after: Data, ids: string[], today: string): Data {
  const draft = draftOn(before, today)
  if (!draft || after.draft !== draft) return after
  const now = todaysWorkout(after, today).items
  return todaysWorkout(before, today).items.reduce((d, i) => {
    const next = now.find(x => x.index === i.index)
    const edit = draft.items[i.index]
    if (next?.ex.id !== i.ex.id || !ids.includes(i.ex.id) || !(edit?.work || edit?.done)) return d
    const loaded = isLoaded(i.ex)
    const ticked = i.work.some(s => s.done)
    const amount = (x: typeof i) => x.reps || (loaded ? CARRY_SECONDS : x.value)
    const reps = loaded && ticked ? i.reps : next.reps
    return editItem(d, i.index, {
      ...(loaded && ticked && { reps }), ...(!loaded && i.done && { value: Math.min(i.value, next.value) }),
      work: i.work.map(({ weight, ...s }) => s.done ? { ...s, ...(loaded && { weight: weight ?? i.value }) } : {
        ...s, amount: s.amount === amount(i) ? amount({ ...next, reps }) : s.amount,
        ...(weight !== undefined && weight !== i.planned && { weight }),
      }),
    }, today)
  }, after)
}
