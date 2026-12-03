import { expect, test } from 'vitest'
import { strongClimber } from './fixtures'
import { foodNumbers } from './food'

const D = '2026-12-03'

test('food', () => {
  expect(foodNumbers(strongClimber, D)).toEqual({ proteinLow: 128, proteinHigh: 160, calories: 2650 })
  expect(foodNumbers({ ...strongClimber, sex: 'f' }, D)!.calories).toBe(2400) // 1614 × 1.5 = 2421
  expect(foodNumbers({ ...strongClimber, birthday: '2010-01-01' }, D)).toBeNull()
})

test('protein uses the BMI 25 weight from BMI 30', () => {
  expect(foodNumbers({ ...strongClimber, heightCm: 170, weightKg: 100 }, D)).toMatchObject({ proteinLow: 116, proteinHigh: 145 })
  expect(foodNumbers({ ...strongClimber, heightCm: 170, weightKg: 86 }, D)).toMatchObject({ proteinLow: 138, proteinHigh: 172 })
})
