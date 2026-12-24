import { expect, test } from 'vitest'
import { emptyData, parseData } from './data'
import { buildPlan } from './days'
import { fullDataV1, strongClimber } from './fixtures'
import { migrateV1 } from './migrate'
import { nextDay } from './schedule'
import { optionsFor, swapToday } from './swap'
import type { Data } from './types'
import { todaysWorkout } from './view'
import { finish } from './workout'

const D = '2026-12-03'
const migrate = (change: object = {}) => migrateV1({ ...fullDataV1, ...change }, D)!
const draft = (change: object = {}) => ({
  draft: {
    date: D, letter: 'A', short: false, profile: strongClimber,
    workout: { legs: 'squat', push: 'bench-press', pull: 'seated-row', focus1: 'assisted-pull-up', focus2: 'dead-hang', core: null },
    items: { legs: { done: true, value: 50 } }, ...change,
  },
})

test('keeps everything that is history or a choice', () => {
  const { plan: _, draft: __, sessions, notices, version, undo, ...same } = migrate()
  for (const [k, v] of Object.entries(same)) expect(v, k).toEqual(fullDataV1[k as keyof typeof fullDataV1])
  expect(Object.keys(same).sort()).toEqual(['days', 'language', 'lastBackup', 'measurements', 'profile', 'reminded', 'swappedOut', 'targets', 'weeks'])
  expect(sessions).toEqual(fullDataV1.sessions.map(({ date, letter, entries }) => ({ date, day: letter, entries })))
  expect([version, undo, notices]).toEqual([2, null, []])
})

test('rebuilds the plan for the gym days of the usual week', () => {
  expect(migrate().plan).toEqual(buildPlan(migrate().profile!, 2, ['leg-press'], D))
  expect(migrate({ weeks: [{ from: D, days: { gym: [0, 2, 4], climbing: [], dance: [], sport: [] } }] }).plan!.days).toHaveLength(3)
})

test('the next day follows the last old workout', () =>
  expect(nextDay(migrate())).toBe(1)) // last was a bench day, so back & legs

test('a workout in progress keeps exercises, ticks, weights, sets and reps', () => {
  const d = migrate(draft())
  expect(todaysWorkout(d, D).items.map(i => [i.ex.id, i.sets, i.reps, i.done])).toEqual([
    ['squat', 2, 6, true], ['bench-press', 3, 6, false], ['seated-row', 3, 6, false], ['assisted-pull-up', 3, 10, false], ['dead-hang', 3, 0, false],
  ])
  const end = finish(d, D) as { data: Data }
  expect(end.data.sessions.at(-1)).toMatchObject({ date: D, day: 'A', entries: [{ id: 'squat', sets: 2, reps: 6, low: 6, value: 50, amounts: [6, 6] }] })
  expect(todaysWorkout(end.data, D).day).toBe('fullA')
})

test('its sets follow the old rule for goals, swaps and all-round', () => {
  const sets = (x: object) => todaysWorkout(migrate(draft(x)), D).items.map(i => i.sets)
  const workout = { legs: 'squat', push: 'bench-press', pull: 'seated-row', focus1: 'lateral-raise', focus2: null, core: 'plank' }
  expect(sets({ workout })).toEqual([2, 3, 3, 3, 2])
  expect(sets({ workout, profile: { ...strongClimber, focus: ['allRound'] } })).toEqual([3, 3, 3, 2, 2])
  expect(sets({ workout, profile: { ...strongClimber, focus: ['core'] }, items: { push: { done: true, swap: 'push-up' } } })).toEqual([2, 3, 2, 3, 2])
})

test('its places come from its exercises, so Swap works', () => {
  const d = migrate({ ...draft(), profile: strongClimber })
  expect(optionsFor(d, 0, D)).toContain('goblet-squat')
  expect(todaysWorkout(swapToday(d, 0, 'goblet-squat', D), D).items[0].ex.id).toBe('goblet-squat')
  expect(migrate().draft!.workout.map(i => [i.place, i.main])).toEqual([['hinge', true], ['shoulders', true], ['pulldown', true], ['core', false], ['core', false], ['core', false]])
})

test('a workout begun with nothing ticked gives way to the new days', () =>
  expect(migrate(draft({ items: { legs: { done: false, value: 50 } } })).draft).toBeNull())

test('version 1 data without setup migrates to empty version 2 data', () =>
  expect(parseData(JSON.stringify({ ...emptyData('uk'), version: 1 }))).toEqual({ ok: true, data: emptyData('uk'), migrated: true }))

test('what comes out is valid version 2 data', () => {
  const d = migrate()
  expect(parseData(JSON.stringify(d))).toEqual({ ok: true, data: d })
})

test('a damaged undo copy does not matter, it is dropped anyway', () =>
  expect(parseData(JSON.stringify({ ...fullDataV1, undo: { version: 1 } }))).toMatchObject({ ok: true, data: { undo: null } }))

test('damaged version 1 is refused', () => {
  for (const change of [
    { plan: { ...fullDataV1.plan, A: { ...fullDataV1.plan.A, legs: 'made-up' } } }, { plan: null }, { sessions: [{ date: D, letter: 'C', entries: [] }] },
    draft({ items: { legs: { done: 'yes' } } }), draft({ workout: {} }), { weeks: undefined },
  ]) expect(parseData(JSON.stringify({ ...fullDataV1, ...change }))).toEqual({ ok: false, reason: 'invalid' })
})
