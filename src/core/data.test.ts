import { describe, expect, test } from 'vitest'
import { emptyData, parseData } from './data'
import { fullData } from './fixtures'

const parse = (change: object) => parseData(JSON.stringify({ ...fullData, ...change }))
const withItem = (change: object) => ({ days: [{ theme: 'glutes', items: [{ place: 'hip', main: true, id: 'hip-thrust', ...change }] }], extrasSince: '2026-11-01' })
const invalid = { ok: false, reason: 'invalid' }

test('full and empty data are accepted unchanged', () => {
  expect(parseData(JSON.stringify(fullData))).toEqual({ ok: true, data: fullData })
  expect(parseData(JSON.stringify(emptyData('uk')))).toEqual({ ok: true, data: emptyData('uk') })
})

test('reps on a target and low on an entry are valid, and optional', () => {
  const ok = { targets: { 'squat@6': { value: 60, good: 0, hard: 0, sessions: 1, last: '2026-11-01', reps: 7 } }, sessions: [{ ...fullData.sessions[0], entries: [{ id: 'squat', sets: 3, reps: 7, low: 6, value: 60 }] }] }
  expect(parse(ok)).toEqual({ ok: true, data: { ...fullData, ...ok } })
  expect(parse({ targets: { 'squat@6': { value: 60, good: 0, hard: 0, sessions: 1, last: '2026-11-01', reps: 'x' } } })).toEqual(invalid)
})

test('not JSON and newer versions are told apart', () => {
  expect(parseData('{oops')).toEqual({ ok: false, reason: 'notJson' })
  expect(parseData('{"version":3}')).toEqual({ ok: false, reason: 'newerVersion' })
  for (const text of ['null', '[]', '5', '{}', '{"version":0}']) expect(parseData(text)).toEqual(invalid)
})

describe('unknown exercise id refused', () => {
  test.each([
    ['plan', { plan: withItem({ id: 'made-up' }) }],
    ['sessions', { sessions: [{ date: '2026-12-01', day: 'A', entries: [{ id: 'made-up', sets: 1, reps: 1, value: 1 }] }] }],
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
    ['plan without days', { plan: { days: [], extrasSince: '2026-11-01' } }],
    ['day without exercises', { plan: { days: [{ theme: 'glutes', items: [] }], extrasSince: '2026-11-01' } }],
    ['theme', { plan: { days: [{ ...fullData.plan!.days[0], theme: 'A' }], extrasSince: '2026-11-01' } }],
    ['place', { plan: withItem({ place: 'legs' }) }],
    ['filled', { plan: withItem({ filled: 'yes' }) }],
    ['day of a session', { sessions: [{ date: '2026-12-01', day: 'C', entries: [] }] }],
    ['tick beyond the workout', { draft: { ...fullData.draft, items: { 3: { done: true } } } }],
    ['tick on a name', { draft: { ...fullData.draft, items: { legs: { done: true } } } }],
    ['no goals', { profile: { ...fullData.profile, focus: [] } }],
    ['weekday 7', { weeks: [{ from: '2026-11-02', days: { gym: [7], climbing: [], dance: [], sport: [] } }] }],
    ['activity', { days: { '2026-12-04': ['chess'] } }],
    ['profile without plan', { plan: null }],
  ])('%s', (_, change) => expect(parse(change)).toEqual(invalid))
})

test('a damaged undo copy is dropped, the rest is kept', () => {
  expect(parse({ undo: { version: 2 } })).toEqual({ ok: true, data: fullData })
})

test('a backup with a recording and an easier draft is valid; a bad recording is refused', () => {
  const rec = { id: 7, minutes: 52, hr: 118, kcal: 310 }
  const ok = { sessions: [{ ...fullData.sessions[0], garmin: rec }], draft: { ...fullData.draft, easier: true } }
  expect(parse(ok)).toEqual({ ok: true, data: { ...fullData, ...ok } })
  for (const garmin of [{ ...rec, id: 0 }, { ...rec, minutes: -1 }]) expect(parse({ sessions: [{ ...fullData.sessions[0], garmin }] })).toEqual(invalid)
  expect(parse({ draft: { ...fullData.draft, easier: false } })).toEqual(invalid)
})

test('equipment and checked work round-trip, malformed increments and sets are rejected', () => {
  const steps = { 'machine-row': 4.5 }
  const draft = { ...fullData.draft!, items: { 0: { done: false, warmWeights: [20], work: [{ amount: 8, done: true }, { amount: 6, done: false }] } } }
  expect(parse({ steps, draft })).toEqual({ ok: true, data: { ...fullData, steps, draft } })
  expect(parse({ steps: { 'machine-row': 0 } })).toEqual(invalid)
  expect(parse({ draft: { ...draft, items: { 0: { done: true, work: [{ amount: -2, done: true }] } } } })).toEqual(invalid)
})

test('mixed working weights must match the logged amounts', () => {
  const entry = { id: 'bench-press', sets: 2, reps: 6, value: 35, amounts: [8, 6], warmWeights: [20] }
  const log = (weights: number[]) => parse({ sessions: [{ date: '2026-12-01', day: 'fullA', entries: [{ ...entry, weights }] }] })
  expect(log([40, 35]).ok).toBe(true)
  expect(log([40])).toEqual(invalid)
  expect(parse({ steps: { plank: 5 } })).toEqual(invalid)
})

test('pain fields round-trip and are checked; saves without them stay valid (fullData)', () => {
  const ok = {
    plan: withItem({ was: 'squat' }), notices: [{ kind: 'pain', from: 'squat', to: 'glute-bridge' }],
    draft: { ...fullData.draft, items: { 0: { done: false, swap: 'dead-bug', hurt: ['romanian-deadlift'] } } },
  }
  expect(parse(ok)).toEqual({ ok: true, data: { ...fullData, ...ok } })
  expect(parse({ plan: withItem({ was: 'made-up' }) })).toEqual(invalid)
  expect(parse({ draft: { ...fullData.draft, items: { 0: { done: false, hurt: ['made-up'] } } } })).toEqual(invalid)
})
