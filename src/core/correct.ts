import { byId } from './catalogue'
import { CARRY_SECONDS, isHelp, isLoaded, logged, targetKey } from './dose'
import { resultOf } from './progress'
import { hurts } from './select'
import type { Data, DraftItem, Entry, Exercise, Goal, Session, Target, WarmSet, WorkSet } from './types'
import { anyDone, askedFor, draftOn, editItem, putBack, react, todaysWorkout, type Item } from './workout'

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

/** The exercise with the weight step it had then. */
const exerciseOf = (e: Entry): Exercise => ({ ...byId[e.id], ...(e.goal?.step && { step: e.goal.step }) })
const resultFor = (d: Data, e: Entry, date: string) => resultOf(exerciseOf(e), e, e.goal!, date, d.profile!.birthday)

/**
 * Older saves do not say what the workout asked for. If the target surely came from this one, the corrected
 * number takes the place of the wrong one, and a run of good workouts starts again.
 */
function guessTarget(d: Data, session: Session, before: Entry, after: Entry, old: Target | null): Target | null {
  const others = d.sessions.filter(s => s !== session && s.date === session.date && s.entries.some(e => keyOf(e) === keyOf(before)))
  if (old?.last !== session.date || others.length || before.value === after.value) return old
  // One short or lighter set does not lower the next workout.
  const ex = byId[after.id]
  const numbers = setsOf(after).map(s => s.weight ?? s.amount)
  const value = isHelp(ex) ? Math.min(...numbers) : Math.max(...numbers)
  return { ...old, value, good: 0, hard: 0, ...(old.reps !== undefined && { reps: lowOf(before) }) }
}

/** Replaces the numbers of a saved workout. Later workouts of the same exercise keep deciding its next weight. */
export function correctSession(d: Data, index: number, entries: Entry[], today: string): Data {
  const session = d.sessions[index]
  if (!session || entries.length !== session.entries.length) return d
  const changed = entries.flatMap((after, at) => same(session.entries[at], after) ? [] : [at])
  if (!changed.length) return d
  const fixed = changed.reduce((all, at) => correctOne(all, index, at, entries[at]), d)
  const draft = fixed.plan === d.plan || anyDone(d.draft) ? d.draft : null
  return keepTicked(d, { ...fixed, draft, undo: null }, changed.map(at => entries[at].id), today)
}

interface News { event?: 'easier' | 'offerHarder'; date: string; /** Of the later workout that says it. */ goal?: Goal }

function correctOne(d: Data, index: number, at: number, after: Entry): Data {
  const { date, entries } = d.sessions[index]
  const before = entries[at]
  const { was, now, targets, sessions, decided, news } = followTarget(d, index, before, after)
  const { plan, notices, moved } = followPlan({ ...d, targets }, index, before, was, now, decided ? [] : [{ event: now, date }, ...news])
  const { moved: _, ...goal } = after.goal ?? {}
  const entry = after.goal ? { ...after, goal: { ...goal, ...(moved.length && { moved }) } as Goal } : after
  return {
    ...d, plan, notices, targets,
    sessions: sessions.map((s, i) => i === index ? { ...s, entries: s.entries.map((e, j) => j === at ? entry : e) } : s),
  }
}

/** The next target, also through later workouts that started from the wrong one. */
function followTarget(d: Data, index: number, before: Entry, after: Entry) {
  const session = d.sessions[index]
  const key = keyOf(before)
  const was = before.goal ? resultFor(d, before, session.date) : null
  const now = after.goal ? resultFor(d, after, session.date) : null
  // A later workout may have moved the target on, but it kept the one it started from.
  const next = d.sessions.slice(index + 1).flatMap(s => s.entries).find(e => e.goal && keyOf(e) === key)
  const old = before.goal ? was?.target ?? before.goal.target : next?.goal!.target ?? d.targets[key] ?? null
  let target = before.goal ? now?.target ?? before.goal.target : guessTarget(d, session, before, after, old)
  const news: News[] = []
  // Up to the first later workout that counted: that one has decided the next weight since.
  let decided = false
  const follow = (e: Entry, i: number): Entry => {
    if (!e.goal || keyOf(e) !== key) return e
    const { date } = d.sessions[i]
    // One that counts only because of a correction has not decided anything by itself.
    decided ||= !!resultFor(d, { ...e, goal: { ...e.goal, ...e.goal.asked } }, date)
    const goal = rebased(d, i, e, old, target)
    if (decided) return { ...e, goal: { ...goal, value: e.goal.value, least: e.goal.least } }
    const fixed = { ...e, goal }
    const result = resultFor(d, fixed, date)
    if (result) { target = result.target; news.push({ event: result.event, date, goal }) }
    return fixed
  }
  const sessions = target === old && !before.goal ? d.sessions
    : d.sessions.map((s, i) => i <= index || decided ? s : { ...s, entries: s.entries.map(e => follow(e, i)) })
  const targets = { ...d.targets }
  if (!decided) {
    if (target) targets[key] = target
    else delete targets[key]
  }
  return { was: was?.event, now: now?.event, targets, sessions, decided, news }
}

/** What the wrong result said about the exercise itself goes, unless another result said it too; what the right ones say comes. */
function followPlan(d: Data, index: number, before: Entry, was: News['event'], now: News['event'], news: News[]) {
  const { id, goal } = before
  const key = keyOf(before)
  let { notices } = d
  let plan = d.plan!
  let moved = goal?.moved ?? []
  if (was && was !== now && !eventsOf(d.sessions.slice(index + 1), d, key).includes(was)) {
    const earlier = was === 'offerHarder' && eventsOf(d.sessions.slice(0, index), d, key).includes(was)
    if (!earlier) notices = notices.filter(n => n.from !== id || n.kind !== was)
    if (was === 'easier') {
      if (!hurts(d.profile!, byId[id]) && !d.swappedOut.includes(id)) plan = putBack(plan, id, moved)
      moved = []
    }
  }
  for (const { event, date, goal: later } of news) {
    if (!event || (!later && event === was)) continue
    const next = react({ ...d, plan }, id, event, date)
    plan = next.plan
    if (later) later.moved = next.moved
    else moved = next.moved
    if (next.notices.length) notices = [...notices.filter(n => n.from !== id), ...next.notices]
  }
  return { plan, notices, moved }
}

/** What a later workout would have asked for, had the target before it been right. */
function rebased(d: Data, index: number, e: Entry, was: Target | null, now: Target | null): Goal {
  const { learning: _, asked, ...goal } = e.goal!
  const ex = exerciseOf(e)
  const ask = (target: Target | null) => {
    const { [keyOf(e)]: _, ...others } = d.targets
    const { planned, reps, restart } = askedFor({
      ...d, targets: target ? { ...others, [keyOf(e)]: target } : others, sessions: d.sessions.slice(0, index),
    }, ex, lowOf(e), goal.high, d.sessions[index].date)
    return { restart, value: planned, least: reps || (isLoaded(ex) ? CARRY_SECONDS : planned) }
  }
  const wrong = ask(was), { restart, ...right } = ask(now)
  const followed = asked || (goal.value === wrong.value && goal.least === wrong.least) // anything else was typed by hand
  return { ...goal, ...(followed && { ...right, asked: asked ?? { value: goal.value, least: goal.least } }), target: now, ...((restart || (now?.sessions ?? 0) < 3) && { learning: true as const }) }
}

/** What the results that counted said about the exercise. */
const eventsOf = (sessions: Session[], d: Data, key: string) => sessions.flatMap(s =>
  s.entries.filter(e => e.goal && keyOf(e) === key).map(e => resultFor(d, e, s.date)?.event))

/**
 * Sets ticked in the workout in progress keep the numbers they were done with; the others follow the correction.
 * What was reached under a lower goal still counts, and a goal that was too high does not stay.
 */
function keepTicked(before: Data, after: Data, ids: string[], today: string): Data {
  const draft = draftOn(before, today)
  if (!draft || after.draft !== draft) return after
  // Numbers kept by an earlier correction are not what the workout asks for now.
  const bare = (x?: DraftItem) => x && (({ reps: _r, value: _v, prescribed: _p, warmPlan: _w, ...rest }) => rest)(x)
  const now = todaysWorkout({ ...after, draft: { ...draft, items: Object.fromEntries(Object.entries(draft.items).map(([k, x]) => [k, bare(x)])) } }, today).items
  return todaysWorkout(before, today).items.reduce((d, i) => {
    const next = now.find(x => x.index === i.index)
    const edit = draft.items[i.index]
    if (next?.ex.id !== i.ex.id || !ids.includes(i.ex.id) || !edit) return d
    const patched = edit.work || edit.done ? editItem(d, i.index, workKept(i, next), today) : d
    return edit.warmWeights?.length ? editItem(patched, i.index, { warmPlan: warmUpKept(patched, i, today) }, today) : patched
  }, after)
}

function workKept(i: Item, next: Item): Partial<DraftItem> {
  const loaded = isLoaded(i.ex)
  const ticked = i.work.some(s => s.done)
  const amount = (reps: number, value: number) => Math.max(1, Math.round(reps || (loaded ? CARRY_SECONDS : value)))
  const reps = ticked ? Math.min(i.reps, next.reps) : next.reps
  const value = ticked && !loaded ? Math.min(i.value, next.value) : next.value
  return {
    ...(ticked && { prescribed: Math.min(i.prescribed, next.prescribed), ...(loaded ? { reps } : { value }) }),
    work: i.work.map(({ weight, ...s }) => s.done ? { ...s, ...(loaded && { weight: weight ?? i.value }) } : {
      ...s, amount: s.amount === amount(i.reps, i.value) ? amount(reps, value) : s.amount,
      ...(weight !== undefined && weight !== i.planned && { weight }),
    }),
  }
}

/** Warm-up sets already done, then what is left of the ones for the corrected weight. */
function warmUpKept(d: Data, i: Item, today: string): WarmSet[] {
  const { warmPlan: _, ...item } = d.draft!.items[i.index]!
  const plan = todaysWorkout({ ...d, draft: { ...d.draft!, items: { ...d.draft!.items, [i.index]: item } } }, today).items.find(x => x.index === i.index)!.warmUp
  const done = i.warmUp.filter(w => i.warmWeights.includes(w.weight))
  return [...done, ...plan.slice(done.length).filter(w => !i.warmWeights.includes(w.weight))]
}
