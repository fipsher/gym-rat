import { expect, test } from 'vitest'
import { buildPlan } from './days'
import { strongClimber } from './fixtures'
import { extrasDue } from './select'

test('extras are due after six weeks', () => {
  const plan = buildPlan(strongClimber, 2, [], '2026-10-01')
  expect(extrasDue(plan, '2026-11-11')).toBe(false)
  expect(extrasDue(plan, '2026-11-12')).toBe(true)
})
