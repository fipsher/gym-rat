import { expect, test } from 'vitest'
import { emptyData } from './data'
import { activitiesOn, changeWeek, dayStatus, letterOn, lighterTags, moveGym, nextLetter, nextMonday, skipGym, toggleActivity, weekHints } from './schedule'
import type { Data, Session, WeekDays } from './types'

const T = '2026-12-03' // Thursday
const week = (w: Partial<WeekDays>): WeekDays => ({ gym: [], climbing: [], dance: [], sport: [], ...w })
const d: Data = { ...emptyData('en'), weeks: [{ from: '2026-11-02', days: week({ gym: [1, 4], climbing: [5], sport: [6] }) }] }
const session = (date: string, letter: 'A' | 'B'): Session => ({ date, letter, entries: [] })
const letters = (data: Data, dates: string[], today = T) => dates.map(x => letterOn(data, x, today))
const moved = (r: ReturnType<typeof moveGym>) => { if ('error' in r) throw new Error(r.error); return r.data }

test('letters alternate from A, or from the last completed workout', () => {
  expect(letters(d, ['2026-12-04', '2026-12-08', '2026-12-11'])).toEqual(['A', 'B', 'A'])
  expect(letters({ ...d, sessions: [session('2026-12-01', 'A')] }, ['2026-12-04', '2026-12-08'])).toEqual(['B', 'A'])
  expect(letters(d, ['2026-12-05', '2026-12-01'])).toEqual([null, null])
})

test('a workout already done today does not use up a letter', () =>
  expect(letters({ ...d, sessions: [session('2026-12-04', 'A')] }, ['2026-12-04', '2026-12-08'], '2026-12-04')).toEqual([null, 'B']))

test('move', () => {
  const m = moved(moveGym(d, '2026-12-04', '2026-12-07', T))
  expect(letters(m, ['2026-12-04', '2026-12-07', '2026-12-08'])).toEqual([null, 'A', 'B'])
  expect(m.weeks).toEqual(d.weeks)
  expect(moveGym(d, '2026-12-04', '2026-12-01', T)).toEqual({ error: 'past' })
  expect(moveGym(d, '2026-12-04', '2026-12-08', T)).toEqual({ error: 'hasGym' })
})

test('moving keeps other activities on both days', () => {
  const start = toggleActivity(d, '2026-12-04', 'dance')
  const m = moved(moveGym(start, '2026-12-04', '2026-12-06', T))
  expect(activitiesOn(m, '2026-12-04')).toEqual(['dance'])
  expect([...activitiesOn(m, '2026-12-06')].sort()).toEqual(['gym', 'sport'])
  expect(activitiesOn(m, '2026-12-05')).toEqual(['climbing'])
})

test('skip passes the letter on', () =>
  expect(letters(skipGym(d, '2026-12-04'), ['2026-12-04', '2026-12-08', '2026-12-11'])).toEqual([null, 'A', 'B']))

test('missed does not double up', () => {
  const today = '2026-12-05'
  expect(dayStatus(d, '2026-12-04', today)).toBe('missed')
  expect(letterOn(d, '2026-12-08', today)).toBe('A')
  for (const x of ['2026-12-05', '2026-12-06', '2026-12-07']) expect(activitiesOn(d, x)).not.toContain('gym')
})

test('day status', () => {
  const s = { ...d, sessions: [session('2026-12-02', 'A')] }
  expect(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-10-06'].map(x => dayStatus(s, x, T))).toEqual(['missed', 'done', 'none', 'planned', 'none'])
})

test('week change', () => {
  const before: Data = { ...toggleActivity(d, '2026-12-09', 'dance'), sessions: [session('2026-12-01', 'A')], targets: { plank: { value: 30, good: 1, hard: 0, sessions: 1, last: '2026-12-01' } } }
  const after = changeWeek(changeWeek(before, week({ gym: [5] }), '2026-12-14'), week({ gym: [2] }), '2026-12-07')
  expect(activitiesOn(after, '2026-12-08')).toEqual([])
  expect(activitiesOn(after, '2026-12-09')).toEqual(['gym'])
  expect(activitiesOn(after, '2026-12-16')).toEqual(['gym'])
  expect(activitiesOn(after, '2026-12-04')).toEqual(['gym'])
  expect(after.sessions).toEqual(before.sessions)
  expect(after.targets).toEqual(before.targets)
})

test('lighter', () => {
  expect(lighterTags(d, '2026-12-04')).toEqual(['pull', 'grip'])
  expect(lighterTags(d, '2026-12-05')).toEqual([])
  expect(lighterTags(toggleActivity(d, '2026-12-05', 'dance'), '2026-12-04')).toEqual(['pull', 'grip', 'legs'])
})

test('hints', () => {
  expect(weekHints(week({ gym: [6], climbing: [0] }))).toEqual(['gymBeforeClimbing'])
  expect(weekHints(week({ gym: [0, 1] }))).toEqual(['consecutiveGym'])
  expect(weekHints(week({ gym: [0, 6] }))).toEqual(['consecutiveGym'])
  expect(weekHints(week({ gym: [1, 4], climbing: [6] }))).toEqual([])
})

test('no usual gym days', () => {
  const none = { ...d, weeks: [{ from: '2026-11-02', days: week({}) }] }
  expect(nextLetter(none)).toBe('A')
  expect(letters(none, ['2026-12-04', '2026-12-08'])).toEqual([null, null])
})

test('next Monday is never today', () =>
  expect([nextMonday(T), nextMonday('2026-12-07'), nextMonday('2026-12-06')]).toEqual(['2026-12-07', '2026-12-14', '2026-12-07']))
