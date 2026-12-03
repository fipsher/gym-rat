import { expect, test } from 'vitest'
import { exercises, type ExerciseId } from '../core/catalogue'
import { PLACES, THEMES } from '../core/days'
import { content, formatDate, formatNumber, plural, strings } from '.'

test('Ukrainian plurals', () => {
  expect([1, 2, 5, 21].map(n => plural('uk', 'sets', n))).toEqual(['підхід', 'підходи', 'підходів', 'підхід'])
  expect([1, 3, 11].map(n => plural('uk', 'workouts', n))).toEqual(['тренування', 'тренування', 'тренувань'])
  expect([1, 2].map(n => plural('en', 'sets', n))).toEqual(['set', 'sets'])
})

test('decimal comma', () => {
  expect(formatNumber('uk', 42.5)).toBe('42,5')
  expect(formatNumber('en', 42.5)).toBe('42.5')
})

test('dates keep their local day', () => {
  expect(formatDate('en', '2026-12-04', 'day')).toBe('Friday 4 December')
  expect(formatDate('uk', '2026-12-04', 'day')).toMatch(/пʼятниця,? 4 грудня/)
  expect(formatDate('en', '2026-12-04', 'month')).toBe('December 2026')
})

test('3–5 tips each, same count in both languages', () => {
  for (const e of exercises) {
    const id = e.id as ExerciseId
    expect(content.en[id].tips.length, id).toBeGreaterThanOrEqual(3)
    expect(content.en[id].tips.length, id).toBeLessThanOrEqual(5)
    expect(content.uk[id].tips.length, id).toBe(content.en[id].tips.length)
  }
})

test('no jargon', () => {
  const all = JSON.stringify([strings, content], (_, v) => (typeof v === 'function' ? String(v) : v))
  expect(all).not.toMatch(/\bRPE\b|1RM|hypertroph|гіпертроф/i)
})

test('every theme and place has its own words, and training days are counted', () => {
  for (const t of [strings.en, strings.uk]) for (const name of [...THEMES.map(x => t.theme[x]), ...PLACES.map(x => t.place[x])]) expect(name).toBeTruthy()
  expect([1, 3, 4].map(n => plural('uk', 'trainingDays', n))).toEqual(['тренувальний день', 'тренувальні дні', 'тренувальні дні'])
  expect([1, 3].map(n => plural('en', 'trainingDays', n))).toEqual(['training day', 'training days'])
})
