import { expect, test } from 'vitest'
import { addDays, ageOn, daysBetween, today, weekday } from './dates'

test('dates ignore daylight saving and cross years', () => {
  expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
  expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2)
  expect(daysBetween('2026-10-26', '2026-10-24')).toBe(-2)
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(weekday('2026-12-03')).toBe(3)
  expect(weekday('2026-12-06')).toBe(6)
})

test('today is local', () => {
  expect(today(new Date(2026, 11, 3, 23, 59))).toBe('2026-12-03')
  expect(today(new Date(2026, 11, 3, 0, 1))).toBe('2026-12-03')
})

test('age counts the birthday itself', () => {
  expect(ageOn('1996-12-03', '2026-12-03')).toBe(30)
  expect(ageOn('1996-12-04', '2026-12-03')).toBe(29)
})
