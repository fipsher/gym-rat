import { expect, test } from 'vitest'
import { byId, exercises } from './catalogue'

test('49 unique exercises', () => {
  expect(exercises).toHaveLength(49)
  expect(new Set(exercises.map(e => e.id)).size).toBe(49)
})

test('loaded exercises have a start fraction, except assisted-pull-up', () => {
  for (const e of exercises) expect(!!e.start, e.id).toBe('BDM'.includes(e.kind) && e.id !== 'assisted-pull-up')
})

test('every exercise has a primary muscle', () => {
  for (const e of exercises) expect(e.primary.length, e.id).toBeGreaterThan(0)
})

test('spot checks', () => {
  expect(byId['squat']).toMatchObject({ kind: 'B', level: 2, start: [0.35, 0.45], avoid: ['knee', 'lowerBack'], tags: ['legs', 'glutes'] })
  expect(byId['farmer-carry']).toMatchObject({ kind: 'D', start: [0.15, 0.2], tags: ['grip', 'climbing'] })
})
