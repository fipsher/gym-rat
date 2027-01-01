import { byId } from './catalogue'
import { isDate } from './dates'
import { targetKey } from './dose'
import { newDraft } from './draft'
import { painful } from './pain'
import { nextDay } from './schedule'
import type { Data } from './types'
import { finish } from './workout'

/** Isolated editor. Only a draft from this exact date belongs to the past workout. Today counts once its workout is saved. */
export function pastWorkout(d: Data, date: string, today: string): Data | null {
  const saved = d.sessions.findLast(s => s.date === date)
  if (!isDate(date) || (saved ? date > today : date >= today)) return null
  const prior = {
    ...d, undo: null, sessions: d.sessions.filter(s => s.date < date),
    targets: Object.fromEntries(Object.entries(d.targets).filter(([, target]) => target.last < date)),
  }
  // The editor has no short switch, so a short workout shows every place: a swap could hide one for good.
  if (!saved && d.draft?.date === date) return { ...prior, draft: { ...d.draft, short: false } }
  const turn = saved ? d.plan!.days.findIndex(day => day.theme === saved.day) : nextDay(prior)
  // Its day may have left the plan since. Then nothing was missed, but exercises can still be added.
  const draft = turn < 0 ? { date, day: saved!.day, short: false, profile: d.profile!, workout: [], items: {} } : newDraft(prior, turn, date)
  if (saved) draft.workout = draft.workout.filter(i => !saved.entries.some(e => e.id === i.id))
  return { ...prior, draft }
}

// Replaying older results against newer training targets would change today's prescription.
export const historyOnly = (d: Data, date: string, second = false) =>
  d.sessions.some(s => (second ? s.date > date : s.date >= date)) || (!!d.draft && d.draft.date !== date)

/** What the saved workout of that day already has. */
export const loggedOn = (d: Data, date: string): string[] =>
  d.sessions.findLast(s => s.date === date)?.entries.map(e => e.id) ?? []

/** second: a further workout of that day, not more exercises for the saved one. */
export function savePastWorkout(d: Data, edited: Data, today: string, second = false): Data {
  const date = edited.draft?.date
  if (!date || !isDate(date)) return d
  const saved = second ? undefined : d.sessions.findLast(s => s.date === date)
  if (saved ? date > today : date >= today) return d
  const result = finish(edited, date)
  if ('error' in result || result.data.sessions.length === edited.sessions.length) return d
  const session = result.data.sessions.at(-1)!
  // These results leave the targets alone, and so must a later correction of them.
  const entries = session.entries.map(({ goal: _, ...e }) => e)
  if (saved) {
    if (saved.day !== session.day || session.entries.some(e => saved.entries.some(x => x.id === e.id))) return d
    const sessions = d.sessions.map(s => s === saved ? { ...s, entries: [...s.entries, ...entries] } : s)
    return { ...d, sessions, undo: null }
  }
  const draft = d.draft?.date === date ? null : d.draft
  if (historyOnly(d, date, second)) {
    const sessions = [...d.sessions, { ...session, entries }].sort((a, b) => a.date.localeCompare(b.date))
    return { ...d, sessions, draft, undo: null }
  }
  const { undo: _, ...before } = d
  // Advice given after that day stands, unless the exercise hurt. A later correction must not touch it either.
  const hurt = painful(edited, date).map(m => m.item.ex.id)
  const advised = Object.entries(d.targets).filter(([k, t]) => t.advised && t.advised > date && !hurt.includes(k.split('@')[0]))
  const kept = Object.fromEntries(advised)
  const sessions = result.data.sessions.with(-1, {
    ...session, entries: session.entries.map((e, i) => (targetKey(byId[e.id], e.low ?? e.reps) in kept ? entries[i] : e)),
  })
  return { ...result.data, sessions, targets: { ...d.targets, ...result.data.targets, ...kept }, undo: before }
}
