import { CARRY_SECONDS, isLoaded, logged, targetKey } from './dose'
import { draftOn } from './draft'
import type { Recording } from './garmin'
import { easePain, painful } from './pain'
import { react } from './plan'
import { resultOf } from './progress'
import type { Data, Entry, Goal, Notice } from './types'
import { todaysWorkout } from './view'

/** Not through edit(): a recording is not a workout change, so Undo stays. */
export function attachRecording(d: Data, session: number, rec: Recording | null): Data {
  if (!d.sessions[session]) return d
  const { garmin: _, ...s } = d.sessions[session]
  return { ...d, sessions: d.sessions.map((x, i) => (i === session ? (rec ? { ...s, garmin: rec } : s) : x)) }
}

export function finish(d: Data, date: string): { data: Data } | { error: 'nothingTicked' } {
  const { day, items } = todaysWorkout(d, date)
  const light = draftOn(d, date)?.light
  const ticked = items.flatMap(i => {
    const completed = i.work.filter(s => s.done)
    if (!completed.length) return []
    const { weights, ...log } = logged(i.ex, completed, i)
    const goal: Goal = {
      value: i.planned, least: i.reps || (isLoaded(i.ex) ? CARRY_SECONDS : i.value), high: i.high, ...(i.off >= 14 && { off: i.off }), ...(i.ex.step && { step: i.ex.step }),
      ...((log.sets < i.prescribed || !i.done) && { missed: true }), ...(i.learning && { learning: true }),
      ...(light && i.feedback !== 'pain' && { light }),
      target: d.targets[targetKey(i.ex, i.low)] ?? null,
    }
    const entry: Entry = {
      id: i.ex.id, ...log, ...(weights && { weights }), ...(i.warmWeights.length && { warmWeights: i.warmWeights }),
      ...((i.high > i.low || log.reps !== i.low) && { low: i.low }), ...(i.feedback && { feedback: i.feedback }), goal,
    }
    return [{ ex: i.ex, low: i.low, entry, goal }]
  })
  const eased = easePain(d, date)
  if (!ticked.length) {
    // Stopped before the first set: nothing to log, but the pain still counts. Undo would drop an older session.
    return painful(d, date).length ? { data: { ...d, ...eased, draft: null, undo: null } } : { error: 'nothingTicked' }
  }

  const p = d.profile!
  const { targets, swappedOut } = eased
  const notices: Notice[] = []
  let plan = eased.plan!
  for (const i of ticked) {
    const result = resultOf(i.ex, i.entry, i.goal, date, p.birthday)
    if (!result) continue
    const { target, event } = result
    targets[targetKey(i.ex, i.low)] = target

    const after = react({ ...d, plan, swappedOut }, i.ex.id, event, date)
    plan = after.plan
    notices.push(...after.notices)
    if (after.moved.length) i.goal.moved = after.moved
  }

  const { undo: _, ...before } = d
  return {
    data: {
      ...d, plan, targets, swappedOut, draft: null, undo: before, ...(d.draft?.easier && { easierNext: undefined }),
      notices: [...eased.notices.filter(n => !notices.some(x => x.from === n.from)), ...notices],
      sessions: [...d.sessions, {
        date, day, ...(light && { light }),
        entries: ticked.map(i => i.entry),
      }],
    },
  }
}

/** Takes back only what finishing changed, so calendar or measurement edits made since then stay. */
export function undoFinish(d: Data): Data {
  if (!d.undo) return d
  const { plan, targets, draft, notices, swappedOut, easierNext } = d.undo
  // Only finish adds sessions; dropping the newest keeps recordings attached to older ones since.
  return { ...d, plan: plan && { ...plan, extrasSince: d.plan!.extrasSince, mainSince: d.plan!.mainSince }, targets, sessions: d.sessions.slice(0, -1), draft, notices, swappedOut: d.swappedOut.filter(id => swappedOut.includes(id)), easierNext, undo: null }
}
