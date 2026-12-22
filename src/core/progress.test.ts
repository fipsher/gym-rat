import { expect, test } from 'vitest'
import { byId } from './catalogue'
import { afterBreak, applyResult } from './progress'
import type { Feedback, Target } from './types'

const D = '2026-12-03'
const start = (value: number, more: Partial<Target> = {}): Target => ({ value, good: 0, hard: 0, sessions: 3, last: D, ...more })

function run(id: string, value: number, feedbacks: (Feedback | undefined)[], opts: { sessions?: number; goodsNeeded?: 2 | 3 } = {}) {
  let target = start(value, { sessions: opts.sessions ?? 3 })
  let event: string | undefined
  for (const feedback of feedbacks)
    ({ target, event } = { event: undefined, ...applyResult(byId[id], target, { value: target.value, changed: false, feedback }, { date: D, goodsNeeded: opts.goodsNeeded ?? 2 }) })
  return { value: target.value, event }
}
const value = (...a: Parameters<typeof run>) => run(...a).value

test('good twice raises once', () => {
  expect(value('bench-press', 50, ['good'])).toBe(50)
  expect(value('bench-press', 50, ['good', 'good'])).toBe(52.5)
  expect(value('bench-press', 50, ['good', 'good', 'good'])).toBe(52.5)
})
test('no feedback counts as good', () => expect(value('bench-press', 50, [undefined, undefined])).toBe(52.5))
test('three goods from 50 years', () => {
  expect(value('bench-press', 50, ['good', 'good'], { goodsNeeded: 3 })).toBe(50)
  expect(value('bench-press', 50, ['good', 'good', 'good'], { goodsNeeded: 3 })).toBe(52.5)
})
test('easy: one step even in the first three sessions', () => {
  expect(value('bench-press', 50, ['easy'])).toBe(52.5)
  expect(value('bench-press', 50, ['easy'], { sessions: 0 })).toBe(52.5)
  expect(value('bench-press', 50, ['easy'], { sessions: 2 })).toBe(52.5)
})
test('hard keeps, two in a row lower', () => {
  expect(value('bench-press', 50, ['hard'])).toBe(50)
  expect(value('bench-press', 50, ['hard', 'hard'])).toBe(47.5)
  expect(value('leg-press', 100, ['hard', 'hard'])).toBe(95)
  expect(value('bench-press', 50, ['hard', 'good', 'hard'])).toBe(50)
  expect(value('bench-press', 50, ['good', 'hard', 'good'])).toBe(50)
})
test('barbell never under 20', () => expect(value('bench-press', 20, ['hard', 'hard'])).toBe(20))

test('changed weight is the new base and restarts the counts', () => {
  const r = (feedback: Feedback, counts: Partial<Target>) =>
    applyResult(byId['bench-press'], start(50, counts), { value: 45, changed: true, feedback }, { date: D, goodsNeeded: 2 }).target
  expect(r('good', { good: 1 })).toMatchObject({ value: 45, good: 1 })
  expect(r('hard', { hard: 1 })).toMatchObject({ value: 45, hard: 1 })
  expect(r('easy', {})).toMatchObject({ value: 47.5, good: 0 })
})
test('each result counts a session and its date', () =>
  expect(applyResult(byId['plank'], start(30, { last: '2026-01-01' }), { value: 30, changed: false }, { date: D, goodsNeeded: 2 }).target).toEqual(start(30, { good: 1, sessions: 4 })))

test('help goes down as you improve, and 0 offers pull-ups', () => {
  expect(run('assisted-pull-up', 30, ['good', 'good'])).toEqual({ value: 27.5, event: undefined })
  expect(run('assisted-pull-up', 2.5, ['good', 'good'])).toEqual({ value: 0, event: 'offerHarder' })
  expect(value('assisted-pull-up', 30, ['hard', 'hard'])).toBe(32.5)
})
test('bodyweight limits', () => {
  expect(run('push-up', 5, ['hard', 'hard'])).toEqual({ value: 5, event: 'easier' })
  expect(run('incline-push-up', 15, ['good', 'good'])).toEqual({ value: 15, event: 'offerHarder' })
  expect(run('plank', 60, ['easy'])).toEqual({ value: 60, event: undefined })
  expect(run('dead-hang', 10, ['hard', 'hard'])).toEqual({ value: 10, event: undefined })
  expect(run('pull-up', 4, ['hard', 'hard'])).toEqual({ value: 3, event: undefined })
  expect(value('plank', 30, ['good', 'good'])).toBe(35)
})
test('a typed value above the top is kept, not cut', () => expect(value('push-up', 20, ['good', 'good'])).toBe(20))

test('breaks', () => {
  const b = (n: number) => afterBreak(byId['bench-press'], 50, n)
  expect(b(13)).toEqual({ value: 50, restart: false })
  expect([b(14).value, b(27).value, b(28).value, b(55)]).toEqual([45, 45, 40, { value: 40, restart: false }])
  expect(b(56)).toEqual({ value: 35, restart: true })
  expect(b(-3)).toEqual({ value: 50, restart: false })
  expect(afterBreak(byId['assisted-pull-up'], 30, 14).value).toBe(32.5)
  expect(afterBreak(byId['push-up'], 12, 14).value).toBe(10)
  expect(afterBreak(byId['plank'], 45, 28).value).toBe(35)
  expect(afterBreak(byId['pull-up'], 3, 56).value).toBe(3)
  expect(afterBreak(byId['bench-press'], 15, 14).value).toBe(15)
})

const step = (reps: number, feedback: Feedback, o: { sessions?: number; goodsNeeded?: 2 | 3; good?: number; hard?: number; changed?: boolean; value?: number } = {}) =>
  applyResult(byId['bench-press'], start(50, { sessions: o.sessions ?? 3, good: o.good ?? 0, hard: o.hard ?? 0, reps }),
    { value: o.value ?? 50, reps, changed: o.changed ?? false, feedback }, { date: D, goodsNeeded: o.goodsNeeded ?? 2, range: { low: 6, high: 8 } }).target

test('good adds a rep', () => expect(step(6, 'good')).toMatchObject({ value: 50, reps: 7 }))
test('good at the top steps the weight and resets reps', () => expect(step(8, 'good')).toMatchObject({ value: 52.5, reps: 6 }))
test('from 50 years the weight step needs two goods at the top', () => {
  expect(step(8, 'good', { goodsNeeded: 3 })).toMatchObject({ value: 50, reps: 8, good: 1 })
  expect(step(8, 'good', { goodsNeeded: 3, good: 1 })).toMatchObject({ value: 52.5, reps: 6 })
})
test('easy steps the weight and keeps reps', () => {
  expect(step(7, 'easy', { sessions: 5 })).toMatchObject({ value: 52.5, reps: 7 })
  expect(step(7, 'easy', { sessions: 1 })).toMatchObject({ value: 52.5, reps: 7 })
})
test('hard keeps, two hard lower the weight and keep reps', () => {
  expect(step(7, 'hard')).toMatchObject({ value: 50, reps: 7, hard: 1 })
  expect(step(7, 'hard', { hard: 1 })).toMatchObject({ value: 47.5, reps: 7 })
})
test('typed weight keeps reps', () => expect(step(7, 'good', { changed: true, value: 45 })).toMatchObject({ value: 45, reps: 8 }))
