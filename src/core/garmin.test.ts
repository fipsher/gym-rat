import { expect, test } from 'vitest'
import { mergeDays, poorRecovery, parseActivities, parseDays, pickRecording, readGarmin, tokenExpiry } from './garmin'
import summaries from './garmin-fixtures/summaries.json'
import sleep from './garmin-fixtures/sleep.json'

const day = '2026-03-02'
const sum = (hr: unknown, bb?: unknown) => ({
  data: [{ ...summaries.data[0], calendarDate: day, heartRate: { restingValue: hr }, bodyBattery: bb === undefined ? undefined : { maxValue: bb } }],
})
const slp = (s: unknown) => [{ ...sleep[0], calendarDate: day, sleepTimeSeconds: s }]
const hrvIn = (avg: unknown) => ({
  hrvSummaries: [{ calendarDate: day, lastNightAvg: avg, baseline: { balancedLow: 45, balancedUpper: 60 } }],
})

test('parses each measure from its own answer', () => {
  expect(parseDays(sum(52, 81), slp(25200), hrvIn(48))).toEqual({
    [day]: { restingHr: 52, battery: 81, sleepMin: 420, hrv: 48, hrvLow: 45, hrvHigh: 60 },
  })
})

test('missing or odd values are no data, never 0', () => {
  const r = parseDays(sum(52), slp(null), hrvIn('x'))
  expect(r[day]).toEqual({ restingHr: 52, hrvLow: 45, hrvHigh: 60 })
  expect(parseDays(sum(null), slp(-5), { hrvSummaries: [{ calendarDate: 'bad', lastNightAvg: 40 }] })).toEqual({})
})

test('HRV answer 204 (empty body, passed as null) gives no HRV', () => {
  const r = parseDays(sum(52, 81), slp(25200), null)
  expect(r[day]).toEqual({ restingHr: 52, battery: 81, sleepMin: 420 })
  expect(parseDays(null, 'x', undefined)).toEqual({})
})

test('newest answer replaces a day; days over 400 days old are dropped', () => {
  const old = { '2026-03-01': { hrv: 40, sleepMin: 400 }, '2025-01-01': { hrv: 1 }, '2025-02-01': { hrv: 2 } }
  const r = mergeDays(old, { '2026-03-01': { restingHr: 50 } }, '2026-03-02')
  expect(r).toEqual({ '2026-03-01': { restingHr: 50 }, '2025-02-01': { hrv: 2 } })
})

test('readGarmin refuses broken text and a missing key, and keeps good days when one is malformed', () => {
  expect(readGarmin(null)).toBeNull()
  expect(readGarmin('{nope')).toBeNull()
  expect(readGarmin('{"key":"","days":{}}')).toBeNull()
  const raw = JSON.stringify({
    key: 'k',
    token: { value: 't', expires: 5 },
    answered: 'bad',
    fetched: 9,
    days: { [day]: { hrv: 48, sleepMin: -1, extra: 3, battery: 'x' }, '2026-13-99': { hrv: 1 }, '2026-03-03': 7 },
  })
  expect(readGarmin(raw)).toEqual({ key: 'k', token: { value: 't', expires: 5 }, fetched: 9, days: { [day]: { hrv: 48 } } })
  expect(readGarmin('{"key":"k","days":5}')).toEqual({ key: 'k', days: {} })
})

test('tokenExpiry reads exp from a JWT and returns null for anything else', () => {
  const b64u = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  expect(tokenExpiry(`h.${b64u({ exp: 1800000000 })}.s`)).toBe(1800000000000)
  expect(tokenExpiry('')).toBeNull()
  expect(tokenExpiry('a.b.c')).toBeNull()
  expect(tokenExpiry(`h.${b64u({ exp: 'x' })}.s`)).toBeNull()
  expect(tokenExpiry(`h.${b64u({})}.s`)).toBeNull()
})

test('parseActivities maps activities, tells strength and cardio apart, and skips malformed ones', () => {
  const act = (typeKey: string, parentTypeId: number, more = {}) => ({
    activityId: 7, activityName: 'Gym', startTimeLocal: '2026-03-02 18:00:00', duration: 3570, averageHR: 112.4, calories: 300,
    activityType: { typeKey, parentTypeId }, ...more,
  })
  expect(parseActivities([act('strength_training', 29)])).toEqual([
    { id: 7, name: 'Gym', type: 'strength_training', start: '2026-03-02 18:00:00', minutes: 60, hr: 112, kcal: 300, strength: true },
  ])
  expect(parseActivities([act('bouldering', 0, { activityTrainingLoad: 84.6 })])[0]).toMatchObject({ type: 'bouldering', load: 85 })
  expect(parseActivities([act('bouldering', 0, { activityTrainingLoad: null, activityType: null })])[0]).toEqual({
    id: 7, name: 'Gym', start: '2026-03-02 18:00:00', minutes: 60, hr: 112, kcal: 300, strength: false,
  })
  const strength = (a: unknown) => parseActivities([a]).map(x => x.strength)
  expect(strength(act('indoor_cardio', 0))).toEqual([true])
  expect(strength(act('elliptical', 29))).toEqual([true])
  expect(strength(act('fitness_equipment', 0))).toEqual([true])
  expect(strength(act('running', 17))).toEqual([false])
  expect(parseActivities([act('running', 17, { averageHR: null, calories: 'x', activityName: null })])).toEqual([
    { id: 7, name: '', type: 'running', start: '2026-03-02 18:00:00', minutes: 60, strength: false },
  ])
  for (const bad of [null, 5, act('x', 1, { activityId: 'a' }), act('x', 1, { startTimeLocal: '2026-03-02' }), act('x', 1, { duration: -1 })]) {
    expect(parseActivities([bad])).toEqual([])
  }
  expect(parseActivities({ data: [] })).toEqual([])
})

const act = (id: number, start: string, minutes: number, strength: boolean) => ({ id, name: `a${id}`, start, minutes, strength })
test('pickRecording: one strength activity is attached, even beside a walk', () => {
  const walk = act(2, '2026-12-03 07:00:00', 30, false), lift = act(1, '2026-12-03 18:00:00', 60, true)
  expect(pickRecording([lift], '2026-12-03', [])).toEqual({ auto: lift })
  expect(pickRecording([walk, lift], '2026-12-03', [])).toEqual({ auto: lift })
})
test('pickRecording: two strength, or only a walk, are offered sorted by start; nothing is none', () => {
  const a = act(1, '2026-12-03 18:00:00', 60, true), b = act(2, '2026-12-03 09:00:00', 60, true), w = act(3, '2026-12-03 07:00:00', 30, false)
  expect(pickRecording([a, b], '2026-12-03', [])).toEqual({ choose: [b, a] })
  expect(pickRecording([w], '2026-12-03', [])).toEqual({ choose: [w] })
  expect(pickRecording([w], '2026-12-04', [])).toEqual({ none: true })
})
test('pickRecording: a workout 23:30 to 00:20 belongs to the 4th, not the 3rd', () => {
  const late = act(1, '2026-12-03 23:30:00', 50, true)
  expect(pickRecording([late], '2026-12-04', [])).toEqual({ auto: late })
  expect(pickRecording([late], '2026-12-03', [])).toEqual({ none: true })
})
test('pickRecording: a used id is skipped', () => {
  expect(pickRecording([act(1, '2026-12-03 18:00:00', 60, true)], '2026-12-03', [1])).toEqual({ none: true })
})

const ok = { sleepMin: 420, hrv: 50, hrvLow: 46, battery: 70 }
test('poorRecovery names the poor measures, in order', () => {
  expect(poorRecovery({ ...ok, sleepMin: 300, battery: 30 })).toEqual(['sleep', 'battery'])
  expect(poorRecovery({ sleepMin: 300, hrv: 40, hrvLow: 46, battery: 30 })).toEqual(['sleep', 'hrv', 'battery'])
})
test('poorRecovery: one poor measure is not enough; the limits themselves are fine', () => {
  expect(poorRecovery({ ...ok, sleepMin: 300 })).toEqual([])
  expect(poorRecovery({ ...ok, sleepMin: 360, battery: 40, hrv: 46 })).toEqual([])
})
test('poorRecovery: each limit exactly met is fine, even beside a clearly poor measure', () => {
  expect(poorRecovery({ sleepMin: 360, battery: 30, hrv: 50, hrvLow: 46 })).toEqual([])
  expect(poorRecovery({ sleepMin: 300, battery: 40, hrv: 50, hrvLow: 46 })).toEqual([])
  expect(poorRecovery({ sleepMin: 300, battery: 60, hrv: 46, hrvLow: 46 })).toEqual([])
})
test('poorRecovery is null when any of the four is missing', () => {
  expect(poorRecovery({ sleepMin: 300, battery: 30, hrv: undefined, hrvLow: undefined })).toBeNull()
  expect(poorRecovery({ sleepMin: 300, battery: 30, hrv: 40 })).toBeNull()
  expect(poorRecovery(undefined)).toBeNull()
})
