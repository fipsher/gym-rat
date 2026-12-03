import { byId } from './catalogue'
import { isDate } from './dates'
import { PLACES, THEMES } from './days'
import type { Activity, Data, Focus, Pain } from './types'

export const ACTIVITIES: readonly Activity[] = ['gym', 'climbing', 'dance', 'sport']
export const PAINS: readonly Pain[] = ['knee', 'lowerBack', 'shoulder', 'elbow', 'wrist', 'fingers']
export const FOCUSES: readonly Focus[] = ['upper', 'climbing', 'glutes', 'back', 'arms', 'legs', 'core', 'allRound']

export const emptyData = (language: 'en' | 'uk'): Data => ({
  version: 2, language, profile: null, plan: null, targets: {}, swappedOut: [], weeks: [], days: {},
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
const some = (c: Check): Check => v => list(c)(v) && (v as unknown[]).length > 0
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const shape = (fields: Record<string, Check>): Check => v =>
  isObject(v) && Object.entries(fields).every(([k, c]) => c(v[k]))
const record = (key: Check, value: Check): Check => v =>
  isObject(v) && Object.entries(v).every(([k, x]) => key(k) && value(x))

const feedback = maybe(oneOf('easy', 'good', 'hard'))
const dayName = oneOf(...THEMES, 'A', 'B')
const workout = some(shape({ place: oneOf(...PLACES), main: bool, id: orNull(exercise), filled: maybe(oneOf(true)), sets: maybe(num) }))
const weekdays = list(v => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6)

const profile = shape({
  sex: oneOf('f', 'm'), birthday: isDate, heightCm: num, weightKg: num, focus: some(oneOf(...FOCUSES)),
  style: oneOf('stronger', 'shape'), experience: oneOf(0, 1, 2, 3), pain: list(oneOf(...PAINS)), known: record(exercise, num),
})

const dataShape = shape({
  version: oneOf(2),
  language: oneOf('en', 'uk'),
  profile: orNull(profile),
  plan: orNull(shape({ days: some(shape({ theme: oneOf(...THEMES), items: workout })), extrasSince: isDate })),
  targets: record(targetKey, shape({ value: num, good: num, hard: num, sessions: num, last: isDate })),
  swappedOut: list(exercise),
  weeks: list(shape({ from: isDate, days: shape(Object.fromEntries(ACTIVITIES.map(a => [a, weekdays]))) })),
  days: record(isDate, list(oneOf(...ACTIVITIES))),
  sessions: list(shape({ date: isDate, day: dayName, entries: list(shape({ id: exercise, sets: num, reps: num, value: num, feedback })) })),
  draft: orNull(shape({
    date: isDate, day: dayName, short: bool, profile, workout,
    items: record(v => /^\d+$/.test(v as string), shape({ done: bool, value: maybe(num), feedback, swap: maybe(exercise) })),
  })),
  measurements: list(shape({ date: isDate, weightKg: maybe(num), waist: maybe(num), hips: maybe(num), arm: maybe(num) })),
  lastBackup: orNull(isDate),
  reminded: orNull(isDate),
  notices: list(shape({ kind: oneOf('easier', 'offerHarder'), from: exercise, to: exercise })),
})
const valid = (v: unknown) => {
  if (!dataShape(v)) return false
  const { profile, plan, draft } = v as Data
  return (profile === null) === (plan === null) && (!draft || Object.keys(draft.items).every(i => +i < draft.workout.length))
}

export type Parsed = { ok: true; data: Data } | { ok: false; reason: 'notJson' | 'newerVersion' | 'invalid' }

export function parseData(json: string): Parsed {
  let v: unknown
  try { v = JSON.parse(json) } catch { return { ok: false, reason: 'notJson' } }
  if (isObject(v) && typeof v.version === 'number' && v.version > 2) return { ok: false, reason: 'newerVersion' }
  if (!valid(v)) return { ok: false, reason: 'invalid' }
  const data = v as Data
  return { ok: true, data: { ...data, undo: valid(data.undo) ? data.undo : null } }
}
