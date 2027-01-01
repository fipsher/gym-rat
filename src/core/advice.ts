import { byId } from './catalogue'
import { bool, exercise, isObject, list, maybe, num, oneOf, shape } from './checks'
import { fillPlace } from './days'
import { isHelp, isLoaded, roundNearest, stepDown, stepUp, targetKey } from './dose'
import { anyDone, draftOn, keepExtras } from './draft'
import { canPutBack } from './pain'
import { has } from './plan'
import { hurts } from './select'
import type { Data, Draft, Exercise, PlanItem, Target, Theme, TrainingDay } from './types'
import { plannedAt } from './view'

/** One exercise of one training day. A field left out stays as it is. */
export interface Change {
  day: string; exercise: string
  /** Exercise that takes its place; the numbers are then for that one. */ swapFor?: string
  sets?: number; weight?: number; reps?: number; seconds?: number; why?: string
}
/** What Claude answers. after: number of workouts it knew of. easier: one set fewer in the next workout only. */
export interface Advice { gymRat: 1; after?: number; note?: string; easier?: boolean; changes: Change[] }
export type ParsedAdvice = { ok: true; advice: Advice } | { ok: false; reason: 'none' | 'invalid' | 'newerVersion' }

const text = (v: unknown) => typeof v === 'string' && v.length <= 2000
const count = (v: unknown) => num(v) && Number.isInteger(v) && Number(v) > 0
const adviceShape = shape({
  gymRat: oneOf(1), after: maybe(num), note: maybe(text), easier: maybe(bool),
  changes: v => list(shape({
    day: text, exercise: text, swapFor: maybe(text), sets: maybe(count), weight: maybe(num), reps: maybe(count), seconds: maybe(count), why: maybe(text),
  }))(v) && (v as unknown[]).length <= 60,
})

/** The JSON object that begins at this brace, if it is a whole one. Claude writes null for a field it leaves out now and then. */
export function objectAt(text: string, start: number): unknown {
  let depth = 0, quoted = false
  for (let i = start; i < text.length; i++) {
    const x = text[i]
    if (quoted) {
      if (x === '\\') i++
      else if (x === '"') quoted = false
    } else if (x === '"') quoted = true
    else if (x === '{') depth++
    else if (x === '}' && --depth === 0) {
      try { return JSON.parse(text.slice(start, i + 1), (_, v: unknown) => v ?? undefined) } catch { return undefined }
    }
  }
  return undefined
}

/** The form in the summary, which may still be on the clipboard, has <placeholders>. */
const isForm = (text: string) => /:\s*"?</.test(text)

/** Finds the answer in whatever was copied: the code block alone or the whole reply. The last one counts. */
export function parseAdvice(pasted: string): ParsedAdvice {
  // Some apps turn quotes and spaces into typographic ones when copying.
  for (const text of [pasted, pasted.replace(/[“”„]/g, '"').replace(/\u00a0/g, ' ')]) {
    for (const { index } of [...text.matchAll(/\{/g)].reverse()) {
      const v = objectAt(text, index)
      if (!isObject(v) || typeof v.gymRat !== 'number') continue
      if (v.gymRat > 1) return { ok: false, reason: 'newerVersion' }
      return adviceShape(v) ? { ok: true, advice: v as unknown as Advice } : { ok: false, reason: 'invalid' }
    }
  }
  return { ok: false, reason: pasted.split(/["“”„]gymRat/).slice(1).some(x => !isForm(x)) ? 'invalid' : 'none' }
}

/** Why a change cannot be made. */
export type Problem = 'notInPlan' | 'unknown' | 'already' | 'hurts' | 'swappedOut' | 'sets' | 'unit' | 'tooMuch' | 'twice' | 'same'
export interface Numbers { id: string; sets: number; reps: number; value: number }
export type Row = { change: Change } & ({ problem: Problem } | { before: Numbers; after: Numbers; /** Other days that share the weight. */ also: Theme[] })

export const MOST_SETS = 5

/** More than a quarter harder at once, and more than two steps, is a mistake rather than advice. */
const tooMuch = (ex: Exercise, from: number, to: number) => isHelp(ex)
  ? to < Math.min(from * 0.75, stepDown(ex, stepDown(ex, from)))
  : to > Math.max(from * 1.25, stepUp(ex, stepUp(ex, from)))

function swapProblem(d: Data, day: TrainingDay, to: string): Problem | null {
  if (!exercise(to)) return 'unknown'
  if (has(day, to)) return 'already'
  if (hurts(d.profile!, byId[to])) return 'hurts'
  return d.swappedOut.includes(to) ? 'swappedOut' : null
}

type Planned = ReturnType<typeof plannedAt>
type Filled = PlanItem & { id: string }
/** The value and reps asked for, on the exercise's own grid and inside its rep range. */
function numbersFor({ ex, low, high, value, reps }: Planned, c: Change): { value: number; reps: number } | null {
  const ranged = high > low
  if (isLoaded(ex)) {
    if (c.seconds !== undefined || (c.reps !== undefined && !ranged && c.reps !== low)) return null
    const load = c.weight === undefined || c.weight === value ? value : roundNearest(ex, c.weight)
    // A new weight starts at the bottom of the range, as it does when the app itself raises one.
    const wanted = c.reps ?? (load === value ? reps : low)
    return { value: load, reps: ranged ? Math.min(high, Math.max(low, wanted)) : reps }
  }
  const [own, other] = ex.kind === 'W' ? [c.reps, c.seconds] : [c.seconds, c.reps]
  return c.weight !== undefined || other !== undefined ? null : { value: own ?? value, reps }
}

/** The place with the change made to it, before any numbers. */
function placeFor(d: Data, day: TrainingDay, index: number, c: Change): { problem: Problem } | { place: Filled } {
  const old = day.items[index], to = c.swapFor ?? c.exercise
  const swapped = to !== c.exercise
  const problem = swapped ? swapProblem(d, day, to) : null
  if (problem) return { problem }
  if (c.sets !== undefined && c.sets > MOST_SETS) return { problem: 'sets' }
  return { place: { ...(swapped ? fillPlace(old, to) : old), id: to, ...(c.sets !== undefined && { sets: c.sets }) } }
}

function newTarget(d: Data, key: string, { ex, low, high }: Planned, next: { value: number; reps: number }, date: string): Target {
  const old = d.targets[key]
  // Done before only at other rep counts: a break since then still asks for a careful start.
  const last = old?.last ?? Object.entries(d.targets).filter(([k]) => k.startsWith(`${ex.id}@`)).map(([, t]) => t.last).sort().at(-1) ?? date
  return {
    value: next.value, good: 0, hard: 0, sessions: old?.sessions ?? 0, last, advised: date, ...(high > low && { reps: next.reps }),
  }
}

/** Days with the same exercise and rep range have one target. */
const daysWith = (d: Data, key: string, date: string) => d.plan!.days.filter(x => x.items.some(i => {
  if (!i.id) return false
  const { ex, low } = plannedAt(d, x.theme, { ...i, id: i.id }, date)
  return targetKey(ex, low) === key
})).map(x => x.theme)

/** `set` holds the targets that earlier changes set: a second change would silently replace the first. */
function applyChange(d: Data, set: ReadonlySet<string>, c: Change, date: string): { problem: Problem } | { data: Data; before: Numbers; after: Numbers; also: Theme[]; key?: string } {
  const day = d.plan!.days.find(x => x.theme === c.day)
  const index = day?.items.findIndex(i => i.id === c.exercise) ?? -1
  if (!day || index < 0) return { problem: 'notInPlan' }
  const placed = placeFor(d, day, index, c)
  if ('problem' in placed) return placed
  const { place } = placed
  const now = plannedAt(d, day.theme, place, date)
  const next = numbersFor(now, c)
  if (!next) return { problem: 'unit' }
  if (next.value !== now.value && tooMuch(now.ex, now.value, next.value)) return { problem: 'tooMuch' }

  const was = plannedAt(d, day.theme, { ...day.items[index], id: c.exercise }, date)
  const moved = next.value !== now.value || next.reps !== now.reps
  if (place.id === c.exercise && now.sets === was.sets && !moved) return { problem: 'same' }
  const key = targetKey(now.ex, now.low)
  if (moved && set.has(key)) return { problem: 'twice' }
  return {
    ...(moved && { key }), also: moved ? daysWith(d, key, date).filter(x => x !== day.theme) : [],
    before: { id: c.exercise, sets: was.sets, reps: was.reps, value: was.value },
    after: { id: place.id, sets: now.sets, ...next },
    data: {
      ...d, targets: moved ? { ...d.targets, [key]: newTarget(d, key, now, next, date) } : d.targets,
      plan: { ...d.plan!, days: d.plan!.days.map(x => (x === day ? { ...x, items: x.items.map((i, n) => (n === index ? place : i)) } : x)) },
    },
  }
}

/** Nothing about this exercise differs between the two. */
const untouched = (before: Data, after: Data, id: string) => Object.keys(after.targets).every(k => k.split('@')[0] !== id || after.targets[k] === before.targets[k])

/** Today's workout with nothing ticked follows the new plan, but keeps what was chosen or typed for today where that still fits. */
function follow(before: Data, d: Data, draft: Draft | null): Draft | null {
  const day = d.plan!.days.find(x => x.theme === draft?.day)
  if (!draft || !day) return null
  const items = Object.entries(draft.items).flatMap(([i, x]) => {
    const old = draft.workout[+i], now = day.items[+i]
    if (!x || now?.id !== old.id || (x.swap && has(day, x.swap))) return []
    if (now.sets === old.sets && untouched(before, d, x.swap ?? old.id ?? '')) return [[i, x]]
    return x.swap ? [[i, { done: false, swap: x.swap }]] : []
  })
  return keepExtras(draft, { ...draft, workout: day.items, items: Object.fromEntries(items) })
}

/** A workout in progress keeps its exercises and numbers, so advice has to wait until it is finished. */
export const inProgress = (d: Data, date: string) => anyDone(draftOn(d, date))

/** Workouts were saved or taken back since the summary Claude read. */
export const outdated = (d: Data, a: Advice) => a.after !== undefined && a.after !== d.sessions.length

/** What each change does, and the data with all of them made except those in `skip`. */
export function review(d: Data, advice: Advice, date: string, skip: ReadonlySet<number | 'easier'> = new Set()): { rows: Row[]; easier: boolean; data: Data } {
  let next = d
  const set = new Set<string>()
  const rows = advice.changes.map((change, i): Row => {
    const result = applyChange(next, set, change, date)
    if ('problem' in result) return { change, problem: result.problem }
    if (!skip.has(i)) {
      next = result.data
      if (result.key) set.add(result.key)
    }
    return { change, before: result.before, after: result.after, also: result.also }
  })
  const draft = draftOn(d, date)
  const easier = !!advice.easier && !d.easierNext && !draft?.easier
  if (easier && !skip.has('easier')) next = { ...next, easierNext: true }
  if (next === d) return { rows, easier, data: d }

  const { days } = next.plan!
  const notices = next.notices.filter(({ kind, from, to }) =>
    kind === 'variant' || kind === 'offerHarder' ? days.some(x => has(x, from) && !has(x, to))
      : kind === 'pain' && from !== to ? canPutBack(next, { kind, from, to }) : days.some(x => has(x, to)))
  const followed = follow(d, next, draft)
  return { rows, easier, data: { ...next, notices, undo: null, draft: followed && next.easierNext ? { ...followed, easier: true } : followed } }
}
