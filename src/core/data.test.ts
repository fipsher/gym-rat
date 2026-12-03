import { describe, expect, test } from 'vitest'
import { emptyData, parseData } from './data'
import { fullData } from './fixtures'

const parse = (change: object) => parseData(JSON.stringify({ ...fullData, ...change }))
const invalid = { ok: false, reason: 'invalid' }

test('full and empty data are accepted unchanged', () => {
  expect(parseData(JSON.stringify(fullData))).toEqual({ ok: true, data: fullData })
  expect(parseData(JSON.stringify(emptyData('uk')))).toEqual({ ok: true, data: emptyData('uk') })
})

test('not JSON and newer versions are told apart', () => {
  expect(parseData('{oops')).toEqual({ ok: false, reason: 'notJson' })
  expect(parseData('{"version":2}')).toEqual({ ok: false, reason: 'newerVersion' })
  for (const text of ['null', '[]', '5', '{}', '{"version":0}']) expect(parseData(text)).toEqual(invalid)
})

describe('unknown exercise id refused', () => {
  test.each([
    ['plan', { plan: { ...fullData.plan, A: { ...fullData.plan!.A, legs: 'made-up' } } }],
    ['sessions', { sessions: [{ date: '2026-12-01', letter: 'A', entries: [{ id: 'made-up', sets: 1, reps: 1, value: 1 }] }] }],
    ['targets', { targets: { 'made-up@6': fullData.targets['plank'] } }],
    ['inherited object name', { swappedOut: ['constructor'] }],
    ['notices', { notices: [{ kind: 'easier', from: 'made-up', to: 'plank' }] }],
  ])('%s', (_, change) => expect(parse(change)).toEqual(invalid))
})

describe('broken fields refused', () => {
  test.each([
    ['missing list', { sessions: undefined }],
    ['language', { language: 'de' }],
    ['impossible date', { lastBackup: '2026-02-31' }],
    ['profile text for number', { profile: { ...fullData.profile, weightKg: '80' } }],
    ['negative weight', { targets: { plank: { ...fullData.targets['plank'], value: -1 } } }],
    ['plan without a slot', { plan: { A: { legs: 'squat' }, B: {}, extrasSince: '2026-11-01' } }],
    ['weekday 7', { weeks: [{ from: '2026-11-02', days: { gym: [7], climbing: [], dance: [], sport: [] } }] }],
    ['activity', { days: { '2026-12-04': ['chess'] } }],
    ['profile without plan', { plan: null }],
  ])('%s', (_, change) => expect(parse(change)).toEqual(invalid))
})

test('a damaged undo copy is dropped, the rest is kept', () => {
  expect(parse({ undo: { version: 1 } })).toEqual({ ok: true, data: fullData })
})
