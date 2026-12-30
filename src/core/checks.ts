import { byId } from './catalogue'
import { isDate } from './dates'
import type { Activity, Focus, Pain } from './types'

export const ACTIVITIES: readonly Activity[] = ['gym', 'climbing', 'dance', 'sport']
export const PAINS: readonly Pain[] = ['knee', 'lowerBack', 'shoulder', 'elbow', 'wrist', 'fingers']
export const FOCUSES: readonly Focus[] = ['upper', 'climbing', 'glutes', 'back', 'arms', 'legs', 'core', 'allRound']

export type Check = (v: unknown) => boolean
export const num: Check = v => typeof v === 'number' && Number.isFinite(v) && v >= 0
export const bool: Check = v => typeof v === 'boolean'
export const exercise: Check = v => typeof v === 'string' && Object.hasOwn(byId, v)
const targetKey: Check = v => typeof v === 'string' && /^[a-z-]+(@\d+)?$/.test(v) && exercise(v.split('@')[0])
export const oneOf = (...options: readonly unknown[]): Check => v => options.includes(v)
export const orNull = (c: Check): Check => v => v === null || c(v)
export const maybe = (c: Check): Check => v => v === undefined || c(v)
export const list = (c: Check): Check => v => Array.isArray(v) && v.every(c)
export const some = (c: Check): Check => v => list(c)(v) && (v as unknown[]).length > 0
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const shape = (fields: Record<string, Check>): Check => v =>
  isObject(v) && Object.entries(fields).every(([k, c]) => c(v[k]))
export const record = (key: Check, value: Check): Check => v =>
  isObject(v) && Object.entries(v).every(([k, x]) => key(k) && value(x))

export const feedback = maybe(oneOf('easy', 'good', 'hard', 'failed', 'pain'))
const weekdays = list(v => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6)

export const profile = shape({
  sex: oneOf('f', 'm'), birthday: isDate, heightCm: num, weightKg: num, focus: some(oneOf(...FOCUSES)),
  style: oneOf('stronger', 'shape'), experience: oneOf(0, 1, 2, 3), pain: list(oneOf(...PAINS)), known: record(exercise, num),
})

const target = shape({ value: num, good: num, hard: num, sessions: num, last: isDate, reps: maybe(num), advised: maybe(isDate) })

/** What versions 1 and 2 store in the same way. */
export const common = {
  language: oneOf('en', 'uk'),
  profile: orNull(profile),
  targets: record(targetKey, target),
  swappedOut: list(exercise),
  weeks: list(shape({ from: isDate, days: shape(Object.fromEntries(ACTIVITIES.map(a => [a, weekdays]))) })),
  days: record(isDate, list(oneOf(...ACTIVITIES))),
  measurements: list(shape({ date: isDate, weightKg: maybe(num), waist: maybe(num), hips: maybe(num), arm: maybe(num) })),
  lastBackup: orNull(isDate),
  reminded: orNull(isDate),
  notices: list(shape({ kind: oneOf('easier', 'offerHarder', 'rotated', 'variant', 'pain'), from: exercise, to: exercise })),
}
const amount: Check = v => Number.isSafeInteger(v) && Number(v) > 0
const warmWeights = maybe(list(num))
const goal = maybe(shape({ value: num, least: num, high: num, off: maybe(num), oldPlan: maybe(oneOf(true)), asked: maybe(shape({ value: num, least: num })), step: maybe(v => num(v) && Number(v) > 0), missed: maybe(oneOf(true)), light: maybe(oneOf(true)), learning: maybe(oneOf(true)), target: orNull(target), moved: maybe(list(shape({ day: v => typeof v === 'string', to: exercise }))) }))
export const entries = list(shape({ goal, amounts: maybe(some(amount)), weights: maybe(some(num)), warmWeights, id: exercise, sets: num, reps: num, value: num, feedback, low: maybe(num) }))
export const draftItem = shape({ warmPlan: maybe(list(shape({ weight: num, reps: amount }))), warmWeights, work: maybe(some(shape({ amount, weight: maybe(num), done: bool }))), done: bool, value: maybe(num), feedback, swap: maybe(exercise), hurt: maybe(list(exercise)) })
