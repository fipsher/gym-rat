import { daysBetween, isDate } from './dates'

export const GARMIN_KEY = 'gymrat-garmin'

export interface GarminDay { sleepMin?: number; hrv?: number; hrvLow?: number; hrvHigh?: number; battery?: number; restingHr?: number }
export interface GarminStore { key: string; token?: { value: string; expires: number }; days: Record<string, GarminDay>; answered?: string; fetched?: number }
export type Recording = { id: number; minutes: number; hr?: number; kcal?: number }
export interface GarminActivity { id: number; name: string; start: string /* local 'YYYY-MM-DD HH:mm:ss' */; minutes: number; hr?: number; kcal?: number; /** Garmin's own name for the kind of activity. */ type?: string; /** Training load. */ load?: number; strength: boolean }

const KEYS = ['sleepMin', 'hrv', 'hrvLow', 'hrvHigh', 'battery', 'restingHr'] as const
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined)

export function parseDays(summaries: unknown, sleep: unknown, hrv: unknown): Record<string, GarminDay> {
  const out: Record<string, GarminDay> = {}
  const add = (list: unknown, pick: (e: Record<string, unknown>) => GarminDay) => {
    if (!Array.isArray(list)) return
    for (const item of list) {
      const e = obj(item)
      if (!e || !isDate(e.calendarDate)) continue
      for (const [k, v] of Object.entries(pick(e))) if (v !== undefined) (out[e.calendarDate] ??= {})[k as keyof GarminDay] = v
    }
  }
  add(obj(summaries)?.data, e => ({ restingHr: num(obj(e.heartRate)?.restingValue), battery: num(obj(e.bodyBattery)?.maxValue) }))
  add(sleep, e => {
    const s = num(e.sleepTimeSeconds)
    return { sleepMin: s === undefined ? undefined : Math.round(s / 60) }
  })
  add(obj(hrv)?.hrvSummaries, e => ({
    hrv: num(e.lastNightAvg),
    hrvLow: num(obj(e.baseline)?.balancedLow),
    hrvHigh: num(obj(e.baseline)?.balancedUpper),
  }))
  return out
}

export function mergeDays(old: Record<string, GarminDay>, fresh: Record<string, GarminDay>, today: string) {
  const out: Record<string, GarminDay> = {}
  for (const [d, v] of Object.entries({ ...old, ...fresh })) if (daysBetween(d, today) <= 400) out[d] = v
  return out
}

export function readGarmin(raw: string | null): GarminStore | null {
  let p: Record<string, unknown> | null
  try { p = obj(raw && JSON.parse(raw)) } catch { return null }
  if (!p || typeof p.key !== 'string' || !p.key) return null
  const days: Record<string, GarminDay> = {}
  for (const [d, v] of Object.entries(obj(p.days) ?? {})) {
    const o = obj(v)
    if (!isDate(d) || !o) continue
    const day: GarminDay = {}
    for (const k of KEYS) { const n = num(o[k]); if (n !== undefined) day[k] = n }
    days[d] = day
  }
  const store: GarminStore = { key: p.key, days }
  const t = obj(p.token)
  if (t && typeof t.value === 'string' && t.value && typeof t.expires === 'number' && Number.isFinite(t.expires)) store.token = { value: t.value, expires: t.expires }
  if (isDate(p.answered)) store.answered = p.answered
  if (typeof p.fetched === 'number' && Number.isFinite(p.fetched)) store.fetched = p.fetched
  return store
}

const STRENGTH = ['strength_training', 'indoor_cardio', 'fitness_equipment']
const FITNESS_EQUIPMENT = 29 // Garmin's parentTypeId for fitness_equipment

/** Garmin's activity search answer; malformed activities are skipped. */
export function parseActivities(json: unknown): GarminActivity[] {
  if (!Array.isArray(json)) return []
  return json.flatMap(item => {
    const e = obj(item)
    const id = e?.activityId, start = e?.startTimeLocal, secs = num(e?.duration)
    if (!e || !Number.isSafeInteger(id) || (id as number) <= 0 || secs === undefined) return []
    if (typeof start !== 'string' || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(start)) return []
    const type = obj(e.activityType)
    const a: GarminActivity = {
      id: id as number, name: typeof e.activityName === 'string' ? e.activityName : '', start, minutes: Math.round(secs / 60),
      strength: STRENGTH.includes(type?.typeKey as string) || type?.parentTypeId === FITNESS_EQUIPMENT,
    }
    const hr = num(e.averageHR), kcal = num(e.calories), load = num(e.activityTrainingLoad)
    if (hr !== undefined) a.hr = Math.round(hr)
    if (kcal !== undefined) a.kcal = Math.round(kcal)
    if (typeof type?.typeKey === 'string') a.type = type.typeKey
    if (load !== undefined) a.load = Math.round(load)
    return [a]
  })
}

export function tokenExpiry(jwt: string): number | null {
  try {
    const exp = obj(JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))?.exp
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 : null
  } catch { return null }
}

/** The local date a 'YYYY-MM-DD HH:MM:SS' start plus `minutes` lands on. Date.UTC only does the arithmetic: no time zone is involved. */
const endDate = (start: string, minutes: number) => {
  const [y, m, d, h, mi] = start.split(/[- :]/).map(Number)
  return new Date(Date.UTC(y, m - 1, d, h, mi + minutes)).toISOString().slice(0, 10)
}

/** A workout belongs to the date it ended on. `used`: recording ids on the other sessions. */
export function pickRecording(list: GarminActivity[], date: string, used: number[]): { auto: GarminActivity } | { choose: GarminActivity[] } | { none: true } {
  const mine = list.filter(a => endDate(a.start, a.minutes) === date && !used.includes(a.id)).sort((a, b) => a.start.localeCompare(b.start))
  const strong = mine.filter(a => a.strength)
  return strong.length === 1 ? { auto: strong[0] } : mine.length ? { choose: mine } : { none: true }
}

/** Spec 5.7: under 6 h of sleep, under 40 Body Battery; HRV below the usual range. */
export const POOR = { sleepMin: 360, battery: 40 }
export type Poor = 'sleep' | 'hrv' | 'battery'

/** null unless all four numbers are there; else the poor measures (2 or more mean poor recovery, fewer give []). */
export function poorRecovery(day: GarminDay | undefined): Poor[] | null {
  if (day?.sleepMin === undefined || day.hrv === undefined || day.hrvLow === undefined || day.battery === undefined) return null
  const poor: Poor[] = []
  if (day.sleepMin < POOR.sleepMin) poor.push('sleep')
  if (day.hrv < day.hrvLow) poor.push('hrv')
  if (day.battery < POOR.battery) poor.push('battery')
  return poor.length >= 2 ? poor : []
}
