import { expect, test } from 'vitest'
import { byId } from './catalogue'
import { buildPlan } from './days'
import { firstValue, parseWeight, repsFor, roundDown, setsFor, stepDown, stepUp, targetKey, warmUp } from './dose'
import { shapeGlutes, strongClimber } from './fixtures'
import type { Profile, Tag, Target } from './types'

const D = '2026-12-03'
const at = (value: number, last = D): Target => ({ value, good: 0, hard: 0, sessions: 5, last })

const sets = (p: Profile, id: string, main: boolean, fixed?: number) => setsFor(p, { place: 'core', main, id, ...(fixed && { sets: fixed }) }, byId[id])

test('sets', () => {
  expect([sets(strongClimber, 'bench-press', true), sets(strongClimber, 'squat', true)]).toEqual([3, 3])
  expect([sets(strongClimber, 'dead-hang', false), sets(strongClimber, 'pallof-press', false)]).toEqual([3, 2])
  const all: Profile = { ...strongClimber, focus: ['allRound'] }
  expect([sets(all, 'squat', true), sets(all, 'lateral-raise', false)]).toEqual([3, 2])
  expect(sets(strongClimber, 'squat', true, 2)).toBe(2)
})

test.each([['strongClimber', strongClimber], ['shapeGlutes', shapeGlutes]])('at least 60%% of sets serve the goals: %s', (_, p) => {
  let serving = 0, total = 0
  for (const i of buildPlan(p, 2, [], D).days.flatMap(d => d.items)) {
    const ex = byId[i.id!]
    const n = setsFor(p, i, ex)
    total += n
    if (ex.tags.some(t => (p.focus as Tag[]).includes(t))) serving += n
  }
  expect(serving / total).toBeGreaterThanOrEqual(0.6)
})

test('reps', () => {
  const reps = (p: Profile) => [repsFor(p, true, byId['bench-press']), repsFor(p, false, byId['lateral-raise']), repsFor(p, false, byId['pallof-press'])]
  expect(reps(strongClimber)).toEqual([6, 10, 10])
  expect(reps(shapeGlutes)).toEqual([10, 12, 12])
  for (const id of ['push-up', 'plank', 'farmer-carry']) expect(repsFor(strongClimber, false, byId[id])).toBe(0)
})

test('target keys', () => {
  expect([targetKey(byId['seated-row'], 6), targetKey(byId['plank'], 0), targetKey(byId['farmer-carry'], 0)]).toEqual(['seated-row@6', 'plank', 'farmer-carry@0'])
})

test.each([['squat', 42.5], ['bench-press', 37.5], ['seated-row', 37.5]])('strongClimber first %s', (id, kg) =>
  expect(firstValue(strongClimber, byId[id], 6, {}, D)).toBe(kg))
test.each([['hip-thrust', 27.5], ['lat-pulldown', 20], ['split-squat', 3], ['romanian-deadlift', 25]])('shapeGlutes first %s', (id, kg) =>
  expect(firstValue(shapeGlutes, byId[id], 10, {}, D)).toBe(kg))

test('50 and older starts lighter', () =>
  expect(firstValue({ ...strongClimber, birthday: '1970-01-01' }, byId['squat'], 6, {}, D)).toBe(35))

test('body weight above 100 kg does not raise the first weight', () =>
  expect(firstValue({ ...strongClimber, weightKg: 150 }, byId['seated-row'], 6, {}, D)).toBe(47.5))

test('an estimate that rounds to 0 becomes one step', () =>
  expect(firstValue({ ...shapeGlutes, weightKg: 40, experience: 0 }, byId['wrist-extension'], 12, {}, D)).toBe(1))

test('known weight at 90%, bar minimum', () => {
  const k = (n: number) => firstValue({ ...strongClimber, known: { squat: n } }, byId['squat'], 6, {}, D)
  expect([k(80), k(20)]).toEqual([70, 20])
})

test('new rep count converts, never upward', () => {
  expect(firstValue(strongClimber, byId['seated-row'], 10, { 'seated-row@6': at(60) }, D)).toBe(52.5)
  expect(firstValue(strongClimber, byId['seated-row'], 6, { 'seated-row@10': at(50) }, D)).toBe(50)
  expect(firstValue(strongClimber, byId['seated-row'], 10, { 'seated-row@12': at(40, '2026-01-01'), 'seated-row@6': at(60) }, D)).toBe(52.5)
})

test('more reps with help means more help, not less', () =>
  expect(firstValue(strongClimber, byId['assisted-pull-up'], 10, { 'assisted-pull-up@6': at(30) }, D)).toBe(35))

test('bodyweight, holds, help', () => {
  const f = (p: Profile, id: string) => firstValue(p, byId[id], 0, {}, D)
  expect(['pull-up', 'push-up', 'dead-bug', 'dead-hang', 'plank'].map(id => f(strongClimber, id))).toEqual([3, 5, 10, 20, 30])
  expect(firstValue(shapeGlutes, byId['assisted-pull-up'], 12, {}, D)).toBe(30)
})

test('dumbbell steps', () => {
  const d = byId['hammer-curl']
  expect([stepUp(d, 9), stepUp(d, 10), stepDown(d, 12), stepDown(d, 10), roundDown(d, 13.9)]).toEqual([10, 12, 10, 9, 12])
})

test('steps from a typed in-between weight land on the next real one, and stop at the bottom', () => {
  expect([stepUp(byId['bench-press'], 41), stepDown(byId['bench-press'], 41)]).toEqual([42.5, 40])
  expect([stepDown(byId['bench-press'], 20), stepDown(byId['bench-press'], 15), stepDown(byId['assisted-pull-up'], 2.5), stepDown(byId['push-up'], 1)]).toEqual([20, 15, 0, 1])
})

test('warm-up', () => {
  const w = (kg: number) => warmUp(byId['bench-press'], true, kg).map(s => [s.reps, s.weight])
  expect(w(42.5)).toEqual([[8, 22.5], [5, 32.5]])
  expect(w(60)).toEqual([[8, 25], [5, 35], [3, 47.5]])
  expect(w(25)).toEqual([[8, 20]])
  expect(w(20)).toEqual([])
  expect(warmUp(byId['seated-row'], false, 40)).toEqual([])
  expect(warmUp(byId['assisted-pull-up'], true, 40)).toEqual([])
  expect(warmUp(byId['push-up'], true, 15)).toEqual([])
})

test('typed weight', () => {
  expect([parseWeight('42,5', 40), parseWeight(' 42.555 ', 40)]).toEqual([42.5, 42.56])
  for (const junk of ['abc', '', '-5', '9000', '1e2', '4 2']) expect(parseWeight(junk, 40), junk).toBe(40)
})
