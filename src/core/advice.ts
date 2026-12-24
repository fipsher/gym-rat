import { byId } from './catalogue'
import { bool, exercise, isObject, list, maybe, num, oneOf, shape } from './checks'
import { fillPlace } from './days'
import { isHelp, isLoaded, roundNearest, stepDown, stepUp, targetKey } from './dose'
import { anyDone, draftOn } from './draft'
import { canPutBack } from './pain'
import { has } from './plan'
import { hurts } from './select'
import type { Data, Draft, Exercise, PlanItem, Target, TrainingDay } from './types'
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

/** Claude writes null for a field it leaves out now and then. */
const parseJson = (json: string): unknown => {
  try { return JSON.parse(json, (_, v: unknown) => v ?? undefined) } catch { return undefined }
}

/** Finds the answer in whatever was copied: the code block alone or the whole reply. The last one counts. */
export function parseAdvice(pasted: string): ParsedAdvice {
  const starts = [...pasted.matchAll(/\{\s*["“”]gymRat/g)].map(m => m.index).reverse()
  let empty = true
  for (const start of starts.length ? starts : [pasted.indexOf('{')]) {
    if (start < 0) continue
    const block = pasted.slice(start).split('```')[0]
    const json = block.slice(0, block.lastIndexOf('}') + 1)
    // Some apps turn quotes and spaces into typographic ones when copying.
    const v = parseJson(json) ?? parseJson(json.replace(/[“”„]/g, '"').replace(/\u00a0/g, ' '))
    // The form in the summary itself, which may still be on the clipboard, has <placeholders>.
    if (v !== undefined || !/:\s*"?</.test(block)) empty = false
    if (!isObject(v) || typeof v.gymRat !== 'number') continue
    if (v.gymRat > 1) return { ok: false, reason: 'newerVersion' }
    return adviceShape(v) ? { ok: true, advice: v as unknown as Advice } : { ok: false, reason: 'invalid' }
  }
  return { ok: false, reason: starts.length && !empty ? 'invalid' : 'none' }
}

/** Why a change cannot be made. */
export type Problem = 'notInPlan' | 'unknown' | 'already' | 'hurts' | 'swappedOut' | 'sets' | 'unit' | 'tooMuch' | 'same'
export interface Numbers { id: string; sets: number; reps: number; value: number }
export type Row = { change: Change } & ({ problem: Problem } | { before: Numbers; after: Numbers })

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
    const load = c.weight === undefined ? value : roundNearest(ex, c.weight)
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

function newTarget({ low, high, off }: Planned, next: { value: number; reps: number }, old: Target | undefined, date: string): Target {
  return {
    value: next.value, good: 0, hard: 0, sessions: old?.sessions ?? 0,
    // Claude saw the weight already eased after a break, so it must not be eased again.
    last: old && off < 14 ? old.last : date, ...(high > low && { reps: next.reps }),
  }
}

/** `start` is the data before any of the changes, so that two changes cannot add up to a leap. */
function applyChange(d: Data, start: Data, c: Change, date: string): { problem: Problem } | { data: Data; before: Numbers; after: Numbers } {
  const day = d.plan!.days.find(x => x.theme === c.day)
  const index = day?.items.findIndex(i => i.id === c.exercise) ?? -1
  if (!day || index < 0) return { problem: 'notInPlan' }
  const placed = placeFor(d, day, index, c)
  if ('problem' in placed) return placed
  const { place } = placed
  const now = plannedAt(d, day.theme, place, date)
  const next = numbersFor(now, c)
  if (!next) return { problem: 'unit' }
  if (next.value !== now.value && tooMuch(now.ex, plannedAt(start, day.theme, place, date).value, next.value)) return { problem: 'tooMuch' }

  const was = plannedAt(d, day.theme, { ...day.items[index], id: c.exercise }, date)
  const moved = next.value !== now.value || next.reps !== now.reps
  if (place.id === c.exercise && now.sets === was.sets && !moved) return { problem: 'same' }
  const key = targetKey(now.ex, now.low)
  return {
    before: { id: c.exercise, sets: was.sets, reps: was.reps, value: was.value },
    after: { id: place.id, sets: now.sets, ...next },
    data: {
      ...d, targets: moved ? { ...d.targets, [key]: newTarget(now, next, d.targets[key], date) } : d.targets,
      plan: { ...d.plan!, days: d.plan!.days.map(x => (x === day ? { ...x, items: x.items.map((i, n) => (n === index ? place : i)) } : x)) },
    },
  }
}

/** Today's workout with nothing ticked follows the new plan, but keeps its own choices: short, easier and swaps for today. */
function follow(d: Data, draft: Draft | null): Draft | null {
  const day = d.plan!.days.find(x => x.theme === draft?.day)
  if (!draft || !day) return null
  const items = Object.entries(draft.items).flatMap(([i, x]) =>
    x?.swap && day.items[+i]?.id === draft.workout[+i].id && !has(day, x.swap) ? [[i, { done: false, swap: x.swap }]] : [])
  return { ...draft, workout: day.items, items: Object.fromEntries(items) }
}

/** A workout in progress keeps its exercises and numbers, so advice has to wait until it is finished. */
export const inProgress = (d: Data, date: string) => anyDone(draftOn(d, date))

/** Workouts were saved or taken back since the summary Claude read. */
export const outdated = (d: Data, a: Advice) => a.after !== undefined && a.after !== d.sessions.length

/** What each change does, and the data with all of them made except those in `skip`. */
export function review(d: Data, advice: Advice, date: string, skip: ReadonlySet<number | 'easier'> = new Set()): { rows: Row[]; easier: boolean; data: Data } {
  let next = d
  const rows = advice.changes.map((change, i): Row => {
    const result = applyChange(next, d, change, date)
    if ('problem' in result) return { change, problem: result.problem }
    if (!skip.has(i)) next = result.data
    return { change, before: result.before, after: result.after }
  })
  const draft = draftOn(d, date)
  const easier = !!advice.easier && !d.easierNext && !draft?.easier
  if (easier && !skip.has('easier')) next = { ...next, easierNext: true }
  if (next === d) return { rows, easier, data: d }

  const planned = (id: string) => next.plan!.days.some(x => has(x, id))
  const notices = next.notices.filter(n => (n.kind === 'pain' && n.from !== n.to ? canPutBack(next, n) : n.kind === 'rotated' || planned(n.from) || planned(n.to)))
  const followed = follow(next, draft)
  return { rows, easier, data: { ...next, notices, undo: null, draft: followed && next.easierNext ? { ...followed, easier: true } : followed } }
}
