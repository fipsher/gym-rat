import { bool, common, draftItem, entries, exercise, isObject, list, maybe, num, oneOf, orNull, profile, record, shape, some } from './checks'
import { byId } from './catalogue'
import { isLoaded } from './dose'
import { isDate } from './dates'
import { PLACES, THEMES } from './days'
import { migrateV1 } from './migrate'
import type { Data } from './types'

export { ACTIVITIES, FOCUSES, PAINS } from './checks'

export const emptyData = (language: 'en' | 'uk'): Data => ({
  version: 2, language, profile: null, plan: null, targets: {}, swappedOut: [], weeks: [], days: {},
  sessions: [], draft: null, measurements: [], lastBackup: null, reminded: null, undo: null, notices: [],
})

const dayName = oneOf(...THEMES, 'A', 'B')
const workout = some(shape({ place: oneOf(...PLACES), main: bool, id: orNull(exercise), filled: maybe(oneOf(true)), sets: maybe(num), was: maybe(exercise), extra: maybe(oneOf(true)) }))

const dataShape = shape({
  ...common,
  version: oneOf(2),
  plan: orNull(shape({ days: some(shape({ theme: oneOf(...THEMES), items: workout })), extrasSince: isDate, mainSince: maybe(isDate) })),
  sessions: list(shape({
    date: isDate, day: dayName, entries, light: maybe(oneOf(true)),
    garmin: maybe(shape({ id: v => Number.isInteger(v) && (v as number) > 0, minutes: num, hr: maybe(num), kcal: maybe(num) })),
  })),
  weighEvery: maybe(v => Number.isInteger(v) && (v as number) >= 1),
  weighReminded: maybe(isDate),
  steps: maybe(record(k => exercise(k) && isLoaded(byId[String(k)]),
    v => num(v) && Number(v) >= 0.01 && Number(v) <= 100 && +Number(v).toFixed(2) === v)),
  timerMuted: maybe(bool),
  easierNext: maybe(oneOf(true)),
  draft: orNull(shape({
    date: isDate, day: dayName, short: bool, profile, workout, items: record(v => /^\d+$/.test(v as string), draftItem), easier: maybe(oneOf(true)), light: maybe(oneOf(true)),
  })),
})
const valid = (v: unknown) => {
  if (!dataShape(v)) return false
  const { profile, plan, draft, sessions } = v as Data
  if (draft && Object.values(draft.items).some(i => i?.work && (i.work.length > 20 || i.work.every(s => s.done) !== i.done))) return false
  if (sessions.some(s => s.entries.some(e => (e.amounts && e.amounts.length !== e.sets)
    || (e.weights && (!e.amounts || e.weights.length !== e.sets))))) return false
  return (profile === null) === (plan === null) && (!draft || Object.keys(draft.items).every(i => +i < draft.workout.length))
}

export type Parsed = { ok: true; data: Data; /** From version 1. */ migrated?: true } | { ok: false; reason: 'notJson' | 'newerVersion' | 'invalid' }

export function parseData(json: string): Parsed {
  let v: unknown
  try { v = JSON.parse(json) } catch { return { ok: false, reason: 'notJson' } }
  if (isObject(v) && typeof v.version === 'number' && v.version > 2) return { ok: false, reason: 'newerVersion' }
  if (isObject(v) && v.version === 1) {
    const data = migrateV1(v)
    return data ? { ok: true, data, migrated: true } : { ok: false, reason: 'invalid' }
  }
  if (!valid(v)) return { ok: false, reason: 'invalid' }
  const data = v as Data
  return { ok: true, data: { ...data, undo: valid(data.undo) ? data.undo : null } }
}
