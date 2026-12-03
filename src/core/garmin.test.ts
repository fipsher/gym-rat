import { expect, test } from 'vitest'
import { mergeDays, parseDays, readGarmin, tokenExpiry } from './garmin'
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
