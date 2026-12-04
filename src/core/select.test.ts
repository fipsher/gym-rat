import { expect, test } from 'vitest'
import { buildPlan } from './days'
import { strongClimber } from './fixtures'
import { extrasDue } from './select'

test('extras are due after four weeks', () => {
  const plan = buildPlan(strongClimber, 2, [], '2026-10-01')
  expect(extrasDue(plan, '2026-10-28')).toBe(false)
  expect(extrasDue(plan, '2026-10-29')).toBe(true)
})
