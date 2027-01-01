import { objectAt } from './advice'
import { byId } from './catalogue'
import { exercise, feedback, isObject, list, maybe, oneOf, shape } from './checks'
import { addDays, isDate } from './dates'
import { THEMES } from './days'
import { isHelp, isLoaded, leastWeight } from './dose'
import { anyDone, draftOn, dropUnticked, newDraft, shownItems } from './draft'
import { extraPlace } from './extra'
import { easePain } from './pain'
import { historyOnly, pastWorkout, savePastWorkout } from './past'
import { activitiesOn, doneOn, nextDay } from './schedule'
import type { Data, Draft, DraftItem, Exercise, Feedback, Theme } from './types'
import { previewWorkout, todaysWorkout, type Item, type View } from './view'
import { finish } from './workout'

/** localStorage: the widget is in use, so Today shows its buttons. */
export const WIDGET_KEY = 'gymrat-widget'
/** Name of the script in Scriptable; the link that runs it needs it. */
export const WIDGET_SCRIPT = 'Gym Rat'
/** Days of the calendar the widget gets. After them it asks for a new plan. */
export const WIDGET_DAYS = 14

interface Last { date: string; sets: number; amount: number; weight?: number; feedback?: Feedback }
interface WidgetItem {
  id: string; /** Amount, and weight where there is one. */ sets: [number, number?][]
  low: number; high: number; /** Has a set less already, and a second one would be too many. */ cut?: true; last?: Last
}
export interface WidgetWorkout { day: string; title: string; easier?: true; items: WidgetItem[] }
export interface WidgetExercise {
  name: string; muscles: string; tips: readonly string[]; unit: 'reps' | 'seconds'
  /** step 0: 1 kg up to 10 kg, then 2 kg. hold: what the number means. */ weight?: { step: number; least: number; hold: 'bar' | 'each' | 'help' }
}
/** What the script in widget/ reads. Change them together. */
export interface WidgetPlan {
  gymRatPlan: 1; made: string; language: 'en' | 'uk'
  /** Date and day of the newest saved workouts, so the widget knows what it may forget. */ saved: [string, string][]
  /** Upcoming gym days; empty when none are fixed. */ gymDays: string[]; workouts: WidgetWorkout[]; exercises: Record<string, WidgetExercise>
}
interface Words { title(v: View): string; exercise(ex: Exercise): { name: string; muscles: string; tips: readonly string[] } }

function lastTime(d: Data, id: string): Last | undefined {
  const session = d.sessions.findLast(s => s.entries.some(e => e.id === id))
  if (!session) return undefined
  const e = session.entries.find(x => x.id === id)!
  const ex = byId[id]
  return {
    date: session.date, sets: e.sets, amount: e.amounts ? Math.min(...e.amounts) : e.reps || e.value,
    ...(isLoaded(ex) && { weight: e.value }), ...(e.feedback && { feedback: e.feedback }),
  }
}

function itemFor(d: Data, v: View, i: Item): WidgetItem {
  const last = lastTime(d, i.ex.id)
  const loaded = isLoaded(i.ex)
  return {
    id: i.ex.id, low: i.low, high: i.high, ...(last && { last }),
    sets: i.work.map(s => (loaded ? [s.amount, s.weight ?? i.value] : [s.amount])),
    ...((v.easier || i.ex.tags.some(t => v.lighter.includes(t))) && { cut: true as const }),
  }
}

const exerciseFor = (ex: Exercise, words: Words): WidgetExercise => ({
  ...words.exercise(ex), unit: ex.kind === 'H' || ex.id === 'farmer-carry' ? 'seconds' : 'reps',
  ...(isLoaded(ex) && { weight: {
    step: ex.step ?? (ex.kind === 'D' ? 0 : 2.5), least: leastWeight(ex),
    hold: isHelp(ex) ? 'help' as const : ex.kind === 'D' && !ex.oneDumbbell ? 'each' as const : 'bar' as const,
  } }),
})

/** Every workout of the plan once, the next one first, each with the numbers for the gym day it will probably fall on. */
export function widgetPlan(d: Data, today: string, words: Words): WidgetPlan {
  const done = doneOn(d, today)
  const gymDays = Array.from({ length: WIDGET_DAYS }, (_, i) => addDays(today, i))
    .filter(x => activitiesOn(d, x).includes('gym') && !(x === today && done))
  const { days } = d.plan!
  // The workout in progress comes first, with today's swaps and added exercises. Its day may have left the plan since.
  const draft = draftOn(d, today)
  const at = draft ? days.findIndex(x => x.theme === draft.day) : nextDay(d)
  const gone = at < 0
  const first = gone ? nextDay(d) + days.length - 1 : at
  const views = Array.from({ length: days.length + (gone ? 1 : 0) }, (_, i) => {
    const on = gymDays[i] ?? gymDays.at(-1) ?? today
    return !i && draft ? todaysWorkout(d, today) : previewWorkout(d, (first + i) % days.length, on, today)
  })
  const used = new Map(views.flatMap(v => v.items).map(i => [i.ex.id, i.ex]))
  return {
    gymRatPlan: 1, made: today, language: d.language, gymDays, saved: d.sessions.slice(-30).map(s => [s.date, s.day]),
    workouts: views.map(v => ({ day: v.day, title: words.title(v), ...(v.easier && { easier: true as const }), items: v.items.map(i => itemFor(d, v, i)) })),
    exercises: Object.fromEntries([...used].map(([id, ex]) => [id, exerciseFor(ex, words)])),
  }
}

export interface ResultItem { id: string; sets: { amount: number; weight?: number; done: boolean }[]; feedback?: Feedback }
/** What the widget copies after a workout. */
export interface WidgetResult { gymRatResult: 1; date: string; day: Theme; easier?: true; items: ResultItem[] }
export type ParsedResult = { ok: true; result: WidgetResult } | { ok: false; reason: 'none' | 'invalid' | 'newerVersion' }

const amount = (v: unknown) => Number.isInteger(v) && Number(v) > 0 && Number(v) <= 999
const weight = (v: unknown) => typeof v === 'number' && v >= 0 && v <= 500
const upTo = (most: number, check: (v: unknown) => boolean) => (v: unknown) => list(check)(v) && (v as unknown[]).length > 0 && (v as unknown[]).length <= most
const resultShape = shape({
  gymRatResult: oneOf(1), date: isDate, day: oneOf(...THEMES), easier: maybe(oneOf(true)),
  items: upTo(40, shape({ id: exercise, feedback, sets: upTo(20, shape({ amount, weight: maybe(weight), done: v => typeof v === 'boolean' })) })),
})
const fits = ({ items }: WidgetResult) => new Set(items.map(i => i.id)).size === items.length
  && items.every(i => i.sets.every(s => (s.weight !== undefined) === isLoaded(byId[i.id])))

/** Finds the result in whatever was copied. */
export function parseResult(pasted: string): ParsedResult {
  for (const { index } of pasted.matchAll(/\{/g)) {
    const v = objectAt(pasted, index)
    if (!isObject(v) || typeof v.gymRatResult !== 'number') continue
    if (v.gymRatResult > 1) return { ok: false, reason: 'newerVersion' }
    const result = v as unknown as WidgetResult
    return resultShape(v) && fits(result) ? { ok: true, result } : { ok: false, reason: 'invalid' }
  }
  return { ok: false, reason: pasted.includes('gymRatResult') ? 'invalid' : 'none' }
}

/** What was ticked or marked; the rest was left out. */
export const reported = ({ items }: WidgetResult) => items.filter(i => i.feedback === 'pain' || i.sets.some(s => s.done))

/** The workout the result belongs to, with nothing in it but today's swaps and added exercises. */
function baseFor(d: Data, { date, day }: WidgetResult): Draft {
  const old = d.draft
  if (old?.date === date && old.day === day) {
    const items = Object.entries(old.items).flatMap(([i, x]) => (x?.swap ? [[i, { done: false, swap: x.swap, ...(x.hurt && { hurt: x.hurt }) }]] : []))
    return { ...old, items: Object.fromEntries(items) }
  }
  const turn = d.plan!.days.findIndex(x => x.theme === day)
  if (turn < 0) return { date, day, short: false, profile: d.profile!, workout: [], items: {} }
  return newDraft(d, turn, date, turn === nextDay(d))
}

function fill(d: Data, draft: Draft, result: WidgetResult): Draft {
  const workout = [...draft.workout]
  const items: Draft['items'] = { ...draft.items }
  for (const { id, sets, feedback: said } of reported(result)) {
    let index = shownItems({ ...draft, workout }).findIndex(x => x.id === id)
    // The plan changed since, or it was added to that workout by hand.
    if (index < 0) index = workout.push(extraPlace(d, id)) - 1
    const item: DraftItem = { ...items[index], work: sets, asked: sets.length, done: sets.every(s => s.done), ...(said && { feedback: said }) }
    items[index] = item
  }
  return { ...draft, workout, items, ...(result.easier && { easier: true as const }) }
}

export type Import = { problem: 'future' | 'saved' | 'nothing' } | {
  data: Data; /** Ticks made in the app that saving replaces. */ replaces: boolean
  /** A later workout is there, so the next weights stay as they are. */ historyOnly: boolean
}

/** Pain changes the plan from now on, also where the workout itself is only history. */
function easeNow(d: Data, draft: Draft, today: string): Data {
  return dropUnticked({ ...d, ...easePain({ ...d, draft }, today), undo: null })
}

/** Pain before the first set is saved nowhere but in the targets, which then carry the day it was saved. */
const painSaved = (d: Data, { date, items }: WidgetResult) => items.filter(i => i.feedback === 'pain')
  .every(i => Object.entries(d.targets).some(([k, x]) => k.startsWith(`${i.id}@`) && x.last >= date))

/** Saves the widget's workout as if it had been ticked in the app on that day. */
export function importResult(d: Data, result: WidgetResult, today: string): Import {
  const { date } = result
  if (date > today) return { problem: 'future' }
  if (d.sessions.some(s => s.date === date && s.day === result.day)) return { problem: 'saved' }
  if (!reported(result).length) return { problem: 'nothing' }
  const unticked = !result.items.some(i => i.sets.some(s => s.done))
  if (unticked && painSaved(d, result)) return { problem: 'saved' }
  const draft = fill(d, baseFor(d, result), result)
  if (date === today) {
    const done = finish({ ...d, draft }, today)
    return 'error' in done ? { problem: 'nothing' } : { data: undoable(d, done.data), replaces: anyDone(draftOn(d, today)), historyOnly: false }
  }
  const mine = d.draft?.date === date, replaces = mine && anyDone(d.draft)
  // Stopped before the first set: there is nothing to log for that day.
  if (unticked) return { data: easeNow({ ...d, draft: mine ? null : d.draft }, draft, today), replaces, historyOnly: false }
  const second = doneOn(d, date), later = historyOnly(d, date, second)
  const prior = second ? { ...d, undo: null } : pastWorkout(d, date, today)!
  const data = savePastWorkout(d, { ...prior, draft: fill(d, baseFor({ ...d, sessions: prior.sessions }, result), result) }, today, second)
  return { data: later && result.items.some(i => i.feedback === 'pain') ? easeNow(data, draft, today) : data, replaces, historyOnly: later }
}

/** Undo brings back what the app had, not the widget's ticks. */
const undoable = (before: Data, after: Data): Data => (after.undo ? { ...after, undo: { ...after.undo, draft: before.draft } } : after)
