import { byId } from './catalogue'
import { isDate } from './dates'
import type { Activity, Data, Focus, Letter, Pain, Slot } from './types'

export const SLOTS: readonly Slot[] = ['legs', 'push', 'pull', 'focus1', 'focus2', 'core']
export const LETTERS: readonly Letter[] = ['A', 'B']
export const ACTIVITIES: readonly Activity[] = ['gym', 'climbing', 'dance', 'sport']
export const PAINS: readonly Pain[] = ['knee', 'lowerBack', 'shoulder', 'elbow', 'wrist', 'fingers']
export const FOCUSES: readonly Focus[] = ['upper', 'climbing', 'glutes', 'back', 'arms', 'legs', 'core', 'allRound']

export const emptyData = (language: 'en' | 'uk'): Data => ({
  version: 1, language, profile: null, plan: null, targets: {}, swappedOut: [], weeks: [], days: {},
  sessions: [], draft: null, measurements: [], lastBackup: null, reminded: null, undo: null, notices: [],
})

type Check = (v: unknown) => boolean
const num: Check = v => typeof v === 'number' && Number.isFinite(v) && v >= 0
const bool: Check = v => typeof v === 'boolean'
const exercise: Check = v => typeof v === 'string' && Object.hasOwn(byId, v)
const targetKey: Check = v => typeof v === 'string' && /^[a-z-]+(@\d+)?$/.test(v) && exercise(v.split('@')[0])
const oneOf = (...options: readonly unknown[]): Check => v => options.includes(v)
const orNull = (c: Check): Check => v => v === null || c(v)
const maybe = (c: Check): Check => v => v === undefined || c(v)
const list = (c: Check): Check => v => Array.isArray(v) && v.every(c)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const shape = (fields: Record<string, Check>): Check => v =>
  isObject(v) && Object.entries(fields).every(([k, c]) => c(v[k]))
const record = (key: Check, value: Check): Check => v =>
  isObject(v) && Object.entries(v).every(([k, x]) => key(k) && value(x))

const feedback = maybe(oneOf('easy', 'good', 'hard'))
const letter = oneOf(...LETTERS)
const workout = shape(Object.fromEntries(SLOTS.map(s => [s, orNull(exercise)])))
const weekdays = list(v => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6)

const profile = shape({
  sex: oneOf('f', 'm'), birthday: isDate, heightCm: num, weightKg: num, focus: list(oneOf(...FOCUSES)),
  style: oneOf('stronger', 'shape'), experience: oneOf(0, 1, 2, 3), pain: list(oneOf(...PAINS)), known: record(exercise, num),
})

const dataShape = shape({
  version: oneOf(1),
  language: oneOf('en', 'uk'),
  profile: orNull(profile),
  plan: orNull(shape({ A: workout, B: workout, extrasSince: isDate })),
  targets: record(targetKey, shape({ value: num, good: num, hard: num, sessions: num, last: isDate })),
  swappedOut: list(exercise),
  weeks: list(shape({ from: isDate, days: shape(Object.fromEntries(ACTIVITIES.map(a => [a, weekdays]))) })),
  days: record(isDate, list(oneOf(...ACTIVITIES))),
  sessions: list(shape({ date: isDate, letter, entries: list(shape({ id: exercise, sets: num, reps: num, value: num, feedback })) })),
  draft: orNull(shape({
    date: isDate, letter, short: bool, profile, workout,
    items: record(oneOf(...SLOTS), shape({ done: bool, value: maybe(num), feedback, swap: maybe(exercise) })),
  })),
  measurements: list(shape({ date: isDate, weightKg: maybe(num), waist: maybe(num), hips: maybe(num), arm: maybe(num) })),
  lastBackup: orNull(isDate),
  reminded: orNull(isDate),
  notices: list(shape({ kind: oneOf('easier', 'offerHarder'), from: exercise, to: exercise })),
})
const valid = (v: unknown) => dataShape(v) && ((v as Data).profile === null) === ((v as Data).plan === null)

export type Parsed = { ok: true; data: Data } | { ok: false; reason: 'notJson' | 'newerVersion' | 'invalid' }

export function parseData(json: string): Parsed {
  let v: unknown
  try { v = JSON.parse(json) } catch { return { ok: false, reason: 'notJson' } }
  if (isObject(v) && typeof v.version === 'number' && v.version > 1) return { ok: false, reason: 'newerVersion' }
  if (!valid(v)) return { ok: false, reason: 'invalid' }
  const data = v as Data
  return { ok: true, data: { ...data, undo: valid(data.undo) ? data.undo : null } }
}
