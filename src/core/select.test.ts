import { expect, test } from 'vitest'
import { PAINS } from './data'
import { shapeGlutes, strongClimber } from './fixtures'
import { buildPlan, extrasDue, isEligible, mainLiftsToAsk, refreshExtras, slotCandidates, swapOptions } from './select'
import type { Experience, Focus, Pain, Profile, Workout } from './types'

const D = '2026-12-03'
const ids = (w: Workout) => [w.legs, w.push, w.pull, w.focus1, w.focus2, w.core]

test('strongClimber', () => {
  const p = buildPlan(strongClimber, [], D)
  expect(ids(p.A)).toEqual(['squat', 'bench-press', 'seated-row', 'assisted-pull-up', 'dead-hang', 'hanging-knee-raise'])
  expect(ids(p.B)).toEqual(['romanian-deadlift', 'seated-dumbbell-press', 'lat-pulldown', 'incline-dumbbell-press', 'farmer-carry', 'pallof-press'])
  expect(p.extrasSince).toBe(D)
})

test('shapeGlutes', () => {
  const p = buildPlan(shapeGlutes, [], D)
  expect(ids(p.A)).toEqual(['hip-thrust', 'seated-dumbbell-press', 'lat-pulldown', 'split-squat', 'seated-row', 'plank'])
  expect(ids(p.B)).toEqual(['romanian-deadlift', 'dumbbell-bench-press', 'one-arm-dumbbell-row', 'hammer-curl', 'step-up', 'pallof-press'])
})

const areas: Focus[] = ['upper', 'climbing', 'glutes', 'back', 'arms', 'legs', 'core']
const picks: Focus[][] = [['allRound']]
for (const a of areas) {
  picks.push([a])
  for (const b of areas) if (b !== a) {
    picks.push([a, b])
    for (const c of areas) if (c !== a && c !== b) picks.push([a, b, c])
  }
}

test('no combination with at most one painful area leaves a slot empty or repeats inside a workout', () => {
  const problems: string[] = []
  const pains: Pain[][] = [[], ...PAINS.map(p => [p])]
  for (const focus of picks) for (const style of ['stronger', 'shape'] as const) for (const experience of [0, 1, 2] as Experience[])
    for (const body of [{ sex: 'f', weightKg: 55 }, { sex: 'm', weightKg: 80 }] as const) for (const pain of pains) {
      const p: Profile = { ...strongClimber, ...body, focus, style, experience, pain }
      const plan = buildPlan(p, [], D)
      for (const plan2 of [plan, refreshExtras(p, plan, [], D)]) for (const w of [plan2.A, plan2.B]) {
        const x = ids(w)
        if (new Set(x).size !== 6 || x.some(id => !id || !isEligible(p, id, D))) problems.push(JSON.stringify({ focus, style, experience, body, pain, x }))
      }
    }
  expect(problems.slice(0, 8)).toEqual([])
})

test('all six painful areas never throws and never picks a painful exercise', () => {
  const p = { ...strongClimber, pain: [...PAINS] }
  const plan = buildPlan(p, [], D)
  for (const id of [...ids(plan.A), ...ids(plan.B)]) if (id) expect(isEligible(p, id, D)).toBe(true)
})

test('known bench allows a beginner the barbell, but not through pain', () => {
  const beginner = { ...strongClimber, experience: 0 as const, known: { 'bench-press': 40 } }
  expect(buildPlan({ ...beginner, known: {} }, [], D).A.push).toBe('dumbbell-bench-press')
  expect(buildPlan(beginner, [], D).A.push).toBe('bench-press')
  expect(buildPlan({ ...beginner, pain: ['wrist'] }, [], D).A.push).toBe('dumbbell-bench-press')
})

test('swapped out stays out, unless nothing else is left', () => {
  expect(buildPlan(strongClimber, ['squat'], D).A.legs).toBe('goblet-squat')
  expect(buildPlan(strongClimber, slotCandidates(strongClimber, 'A', 'legs'), D).A.legs).toBe('squat')
})

test('swap options are suitable, not already in the workout, and not swapped out', () => {
  const { A } = buildPlan(strongClimber, [], D)
  expect(swapOptions(strongClimber, A, 'A', 'legs', ['leg-press'], D)).toEqual(['goblet-squat', 'hip-thrust', 'glute-bridge'])
  expect(swapOptions({ ...strongClimber, pain: ['knee'] }, A, 'A', 'legs', [], D)).toEqual(['hip-thrust', 'glute-bridge'])
})

test('extras refresh keeps main lifts', () => {
  const plan = buildPlan(strongClimber, [], '2026-10-01')
  const next = refreshExtras(strongClimber, plan, [], D)
  for (const l of ['A', 'B'] as const) for (const s of ['legs', 'push', 'pull'] as const) expect(next[l][s]).toBe(plan[l][s])
  expect(next.A.focus1).toBe('lateral-raise')
  expect(next.A.focus2).toBe('scapular-pull-up')
  expect(next.A.core).toBe('plank')
  expect(next.extrasSince).toBe(D)
})

test('extras are due after six weeks', () => {
  const plan = buildPlan(strongClimber, [], '2026-10-01')
  expect(extrasDue(plan, '2026-11-11')).toBe(false)
  expect(extrasDue(plan, '2026-11-12')).toBe(true)
})

test('main lifts to ask', () => {
  expect(mainLiftsToAsk(strongClimber)).toEqual(['squat', 'bench-press', 'seated-row'])
  expect(mainLiftsToAsk(shapeGlutes)).toEqual(['hip-thrust', 'seated-dumbbell-press', 'lat-pulldown'])
  expect(mainLiftsToAsk({ ...strongClimber, experience: 0, pain: ['knee'] })).toEqual(['hip-thrust', 'bench-press', 'seated-row'])
})
