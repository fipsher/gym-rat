import { byId } from './catalogue'
import { CARRY_SECONDS, isHelp, isLoaded, logged, targetKey } from './dose'
import { draftOn, dropUnticked, editItem } from './draft'
import { putBack, react } from './plan'
import { afterPain, resultOf } from './progress'
import { hurts } from './select'
import type { Data, DraftItem, Entry, Exercise, Goal, Moved, Session, Target, WarmSet, WorkSet } from './types'
import { askedFor, type Item, todaysWorkout } from './view'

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
const resultFor = (d: Data, e: Entry, date: string) =>
  e.goal ? resultOf(exerciseOf(e), e, e.goal, date, d.profile!.birthday) : null

/** The heaviest set, or the longest: one lighter or shorter set does not lower the next workout. */
const best = (e: Entry) => {
  const numbers = setsOf(e).map(s => s.weight ?? s.amount)
  return isHelp(byId[e.id]) ? Math.min(...numbers) : Math.max(...numbers)
}

/**
 * Older saves do not say what the workout asked for. If the target surely came from this one, the corrected
 * number takes the place of the wrong one, and a run of good workouts starts again.
 */
function guessTarget(d: Data, session: Session, before: Entry, after: Entry, old: Target | null): Target | null {
  const others = d.sessions.filter(s => s !== session && s.date === session.date && s.entries.some(e => keyOf(e) === keyOf(before)))
  if (old?.last !== session.date || others.length || best(before) === best(after)) return old
  return { ...old, value: best(after), good: 0, hard: 0, ...(old.reps !== undefined && { reps: lowOf(before) }) }
}

/** Replaces the numbers of a saved workout. Later workouts of the same exercise keep deciding its next weight. */
export function correctSession(d: Data, index: number, entries: Entry[], today: string): Data {
  const session = d.sessions[index]
  if (!session || entries.length !== session.entries.length) return d
  const changed = entries.flatMap((after, at) => same(session.entries[at], after) ? [] : [at])
  if (!changed.length) return d
  return { ...correctAll(d, index, entries, changed, today), undo: null }
}

function correctAll(d: Data, index: number, entries: Entry[], changed: number[], today: string): Data {
  const fixed = changed.reduce((all, at) => correctOne(all, index, at, entries[at]), d)
  return keepTicked(d, fixed.plan === d.plan ? fixed : dropUnticked(fixed), changed.map(at => entries[at].id), today)
}

/**
 * Makes a saved workout an easy one, or an ordinary one again: its results stop counting for the next weights, or count
 * after all. Pain counts either way.
 */
export function markLight(d: Data, index: number, on: boolean, today: string): Data {
  const session = d.sessions[index]
  if (!session || !!session.light === on) return d
  const entries = session.entries.map((e): Entry => {
    if (!e.goal || e.feedback === 'pain') return e
    return { ...e, goal: marked(e.goal, on) }
  })
  const after = correctAll(d, index, entries, entries.flatMap((e, at) => (e === session.entries[at] ? [] : [at])), today)
  const sessions = after.sessions.map((s, i) => (i === index ? marked(s, on) : s))
  // Undo takes back the newest workout as a whole, so it still fits when that is the one marked.
  const undo = index === d.sessions.length - 1 ? d.undo : null
  return { ...after, sessions, undo: undo?.draft ? { ...undo, draft: marked(undo.draft, on) } : undo }
}

function marked<T extends { light?: true }>({ light: _, ...rest }: T, on: boolean): T {
  return { ...rest, ...(on && { light: true }) } as T
}

/** Saved before goals were kept, and still behind a next weight: marking it easy cannot give the weight before it back. */
export const keepsTarget = (d: Data, session: Session) =>
  session.entries.some(e => !e.goal && e.feedback !== 'pain' && d.targets[keyOf(e)]?.last === session.date)

type Event = 'easier' | 'offerHarder' | undefined
/** What a result said about the exercise itself, before and after the correction. */
interface Change { at: number; was: Event; now: Event; moved: Moved[]; /** The plan it was about is gone. */ oldPlan?: true; /** Of a later workout that followed. */ goal?: Goal }

function correctOne(d: Data, index: number, at: number, after: Entry): Data {
  const { targets, sessions, changes } = followTarget(d, index, d.sessions[index].entries[at], after)
  const placed = (entry: Entry) => sessions.map((s, i) => i === index ? { ...s, entries: s.entries.map((e, j) => j === at ? entry : e) } : s)
  const { plan, notices, moved } = followPlan({ ...d, targets, sessions: placed(after) }, after, changes)
  if (!after.goal) return { ...d, plan, notices, targets, sessions: placed(after) }
  const { moved: _, ...goal } = after.goal
  return { ...d, plan, notices, targets, sessions: placed({ ...after, goal: { ...goal, ...(moved.length && { moved }) } }) }
}

/** Claude's advice came after the workout that began from `own`, so its number stands. */
const isNewer = (t?: Target | null, own?: Target | null) =>
  !!t?.advised && !(own?.advised === t.advised && own.value === t.value && own.reps === t.reps)

function withTarget(targets: Data['targets'], key: string, target: Target | null): Data['targets'] {
  const { [key]: _, ...others } = targets
  return target ? { ...others, [key]: target } : others
}

/**
 * Whether later Pain lowered this target without an entry of its own: no set was ticked, or it was at another rep count.
 * A target that is newer than every entry of the exercise can only come from such a mark.
 */
function hurtSince(d: Data, index: number, key: string): boolean {
  const { date } = d.sessions[index]
  const [id] = key.split('@')
  const later = d.sessions.slice(index + 1).flatMap(s => s.entries.filter(e => e.id === id && e.goal).map(e => ({ e, date: s.date })))
  return later.some(({ e }) => e.feedback === 'pain' && keyOf(e) !== key)
    || Object.entries(d.targets).some(([k, t]) => k.split('@')[0] === id && t.last > date && !later.some(x => x.date === t.last))
}

/** The target without the wrong result, but never harder than later Pain has made it. Null without such Pain. */
function painSince(d: Data, index: number, key: string, ex: Exercise, target: Target | null): Target | null {
  const current = d.targets[key]
  if (!current || !hurtSince(d, index, key)) return null
  if (!target) return current
  const eased = afterPain(ex, target.value)
  return { ...current, value: isHelp(ex) ? Math.max(current.value, eased) : Math.min(current.value, eased) }
}

interface Followed { index: number; key: string; ex: Exercise; target: Target | null; changes: Change[]; decided: boolean }

/** Once a later workout, advice or Pain has decided, what comes before it no longer changes the plan. */
function settle(d: Data, { index, key, ex, target, changes, decided }: Followed): { targets: Data['targets']; changes: Change[] } {
  const eased = decided ? null : painSince(d, index, key, ex, target)
  return {
    targets: decided ? d.targets : withTarget(d.targets, key, eased ?? target),
    changes: decided || eased ? changes.map(c => ({ ...c, now: c.now === c.was ? c.now : undefined })) : changes,
  }
}

/** The next target, also through later workouts that started from the wrong one. */
function followTarget(d: Data, index: number, before: Entry, after: Entry) {
  const session = d.sessions[index]
  const key = keyOf(before)
  const was = resultFor(d, before, session.date), now = resultFor(d, after, session.date)
  // A later workout may have moved the target on, but it kept the one it started from.
  const next = d.sessions.slice(index + 1).flatMap(s => s.entries).find(e => e.goal && keyOf(e) === key)
  const old = before.goal ? was?.target ?? before.goal.target : next?.goal!.target ?? d.targets[key] ?? null
  let target = before.goal ? now?.target ?? before.goal.target : guessTarget(d, session, before, after, old)
  const changes: Change[] = [{ at: index, was: was?.event, now: now?.event, moved: before.goal?.moved ?? [], oldPlan: before.goal?.oldPlan }]
  if (!before.goal && target === old) return { targets: d.targets, sessions: d.sessions, changes }
  // Up to the first later workout that counted: that one has decided the next weight since.
  let decided = false
  const advisedSince = (t?: Target | null) => isNewer(t, before.goal?.target)
  const follow = (e: Entry, i: number): Entry => {
    if (!e.goal || keyOf(e) !== key) return e
    if (advisedSince(e.goal.target)) { decided = true; return e }
    const { date } = d.sessions[i]
    // One that counts only because of a correction has not decided anything by itself.
    decided ||= !!resultFor(d, { ...e, goal: { ...e.goal, ...e.goal.asked } }, date)
    const goal = rebased(d, i, e, target)
    if (decided) return { ...e, goal: { ...goal, value: e.goal.value, least: e.goal.least } }
    const result = resultFor(d, { ...e, goal }, date)
    changes.push({ at: i, was: resultFor(d, e, date)?.event, now: result?.event, moved: goal.moved ?? [], oldPlan: goal.oldPlan, goal })
    target = result?.target ?? target
    return { ...e, goal }
  }
  const sessions = d.sessions.map((s, i) => i <= index || decided ? s : { ...s, entries: s.entries.map(e => follow(e, i)) })
  return { sessions, ...settle(d, { index, key, ex: exerciseOf(after), target, changes, decided: decided || advisedSince(d.targets[key]) }) }
}

/** What wrong results said about the exercise itself goes, unless another result said it too; what the right ones say comes. */
function followPlan(d: Data, { id, ...entry }: Entry, changes: Change[]) {
  const key = keyOf({ id, ...entry })
  let { notices } = d
  let plan = d.plan!
  const moves = changes.map(c => c.moved)
  changes.forEach(({ at, was, now, oldPlan }, n) => {
    if (!was || was === now) return
    const others = d.sessions.slice(was === 'easier' ? at + 1 : 0)
    if (eventsOf(others, d, key).includes(was)) return
    notices = notices.filter(x => x.from !== id || x.kind !== was)
    if (was !== 'easier') return
    if (!oldPlan && !hurts(d.profile!, byId[id]) && !d.swappedOut.includes(id)) plan = putBack(plan, id, moves[n])
    moves[n] = []
  })
  changes.forEach(({ at, was, now, oldPlan }, n) => {
    if (!now || was === now || oldPlan) return
    const next = react({ ...d, plan }, id, now, d.sessions[at].date)
    plan = next.plan
    moves[n] = next.moved
    if (next.notices.length) notices = [...notices.filter(x => x.from !== id), ...next.notices]
  })
  changes.forEach(({ goal }, n) => { if (goal) goal.moved = moves[n] })
  return { plan, notices, moved: moves[0] }
}

/** What a later workout would have asked for, had the target before it been right. */
function rebased(d: Data, index: number, e: Entry, target: Target | null): Goal {
  const { learning: _, asked, ...goal } = e.goal!
  const ex = exerciseOf(e)
  const { [keyOf(e)]: _old, ...others } = d.targets
  const before = { ...d, targets: target ? { ...others, [keyOf(e)]: target } : others, sessions: d.sessions.slice(0, index) }
  const off = target?.last === goal.target?.last ? goal.off ?? 0 : undefined // counted anew from another workout
  const { planned, reps, restart } = askedFor(before, ex, lowOf(e), goal.high, d.sessions[index].date, off)
  // Older versions let people type the reps or seconds they wanted to reach.
  const typed = !isLoaded(ex) && goal.least !== goal.value
  return {
    ...goal, value: planned, least: typed ? goal.least : reps || (isLoaded(ex) ? CARRY_SECONDS : planned), target,
    asked: asked ?? { value: goal.value, least: goal.least }, ...((restart || (target?.sessions ?? 0) < 3) && { learning: true as const }),
  }
}

/** What the results that counted said about the exercise. */
const eventsOf = (sessions: Session[], d: Data, key: string) => sessions.flatMap(s =>
  s.entries.filter(e => e.goal && keyOf(e) === key).map(e => resultFor(d, e, s.date)?.event))

/** Sets ticked in the workout in progress keep the numbers they were done with; its goal and the other sets follow the correction. */
function keepTicked(before: Data, after: Data, ids: string[], today: string): Data {
  const draft = draftOn(before, today)
  if (!draft || after.draft !== draft) return after
  const now = todaysWorkout(after, today).items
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
  const amount = ({ reps, value }: Item) => Math.max(1, Math.round(reps || (loaded ? CARRY_SECONDS : value)))
  const work = i.work.map(({ weight, ...s }) => s.done ? { ...s, ...(loaded && { weight: weight ?? i.value }) } : {
    ...s, amount: s.amount === amount(i) ? amount(next) : s.amount,
    ...(weight !== undefined && weight !== i.planned && { weight }),
  })
  // Another number of sets asked for shows as rows, unless the exercise is finished or its rows were changed by hand.
  if (!i.done && work.length === i.prescribed) {
    while (work.length < next.prescribed) work.push({ amount: amount(next), done: false })
    while (work.length > next.prescribed && !work.at(-1)!.done) work.pop()
  }
  return { work }
}

/** Warm-up sets already done, then what is left of the ones for the corrected weight. */
function warmUpKept(d: Data, i: Item, today: string): WarmSet[] {
  const { warmPlan: _, ...item } = d.draft!.items[i.index]!
  const plan = todaysWorkout({ ...d, draft: { ...d.draft!, items: { ...d.draft!.items, [i.index]: item } } }, today).items.find(x => x.index === i.index)!.warmUp
  const done = i.warmUp.filter(w => i.warmWeights.includes(w.weight))
  return [...done, ...plan.slice(done.length).filter(w => !i.warmWeights.includes(w.weight))]
}
