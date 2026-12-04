import { expect, test } from 'vitest'
import { emptyData } from './data'
import { buildPlan } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import { activitiesOn, changeWeek, dayOn, dayStatus, gymToday,lighterTags, moveGym, nextDay, nextMonday, skipGym, toggleActivity, weekHints } from './schedule'
import type { Data, DayName, Session, WeekDays } from './types'

const T = '2026-12-03' // Thursday
const week = (w: Partial<WeekDays>): WeekDays => ({ gym: [], climbing: [], dance: [], sport: [], ...w })
const d: Data = { ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, 2, [], T), weeks: [{ from: '2026-11-02', days: week({ gym: [1, 4], climbing: [5], sport: [6] }) }] }
const FIRST = 'chestShouldersArms'
const session = (date: string, day: DayName, ...ids: string[]): Session => ({ date, day, entries: ids.map(id => ({ id, sets: 3, reps: 6, value: 40 })) })
const order = (data: Data, dates: string[], today = T) => dates.map(x => dayOn(data, x, today))
const moved = (r: ReturnType<typeof moveGym>) => { if ('error' in r) throw new Error(r.error); return r.data }

test('gym today: planned days only; with no fixed gym days any day, unless changed by hand', () => {
  expect([gymToday(d, '2026-12-01'), gymToday(d, T), gymToday(d, '2026-12-05')]).toEqual([true, false, false])
  const free = { ...d, weeks: [{ from: '2026-11-02', days: week({ climbing: [5] }) }] }
  expect(gymToday(free, T)).toBe(true)
  expect(gymToday({ ...free, days: { [T]: [] } }, T)).toBe(false)
  expect(gymToday({ ...d, days: { [T]: ['gym'] } }, T)).toBe(true)
})

test('days alternate from the first, or from the last completed workout', () => {
  expect(order(d, ['2026-12-04', '2026-12-08', '2026-12-11'])).toEqual([0, 1, 0])
  expect(order({ ...d, sessions: [session('2026-12-01', FIRST)] }, ['2026-12-04', '2026-12-08'])).toEqual([1, 0])
  expect(order(d, ['2026-12-05', '2026-12-01'])).toEqual([null, null])
})

test('a workout already done today does not use up a day', () =>
  expect(order({ ...d, sessions: [session('2026-12-04', FIRST)] }, ['2026-12-04', '2026-12-08'], '2026-12-04')).toEqual([null, 1]))

test('move', () => {
  const m = moved(moveGym(d, '2026-12-04', '2026-12-07', T))
  expect(order(m, ['2026-12-04', '2026-12-07', '2026-12-08'])).toEqual([null, 0, 1])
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

test('skip passes the day on', () =>
  expect(order(skipGym(d, '2026-12-04'), ['2026-12-04', '2026-12-08', '2026-12-11'])).toEqual([null, 0, 1]))

test('missed does not double up', () => {
  const today = '2026-12-05'
  expect(dayStatus(d, '2026-12-04', today)).toBe('missed')
  expect(dayOn(d, '2026-12-08', today)).toBe(0)
  for (const x of ['2026-12-05', '2026-12-06', '2026-12-07']) expect(activitiesOn(d, x)).not.toContain('gym')
})

test('day status', () => {
  const s = { ...d, sessions: [session('2026-12-02', FIRST)] }
  expect(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-10-06'].map(x => dayStatus(s, x, T))).toEqual(['missed', 'done', 'none', 'planned', 'none'])
})

test('week change', () => {
  const before: Data = { ...toggleActivity(d, '2026-12-09', 'dance'), sessions: [session('2026-12-01', FIRST)], targets: { plank: { value: 30, good: 1, hard: 0, sessions: 1, last: '2026-12-01' } } }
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
  expect(nextDay(none)).toBe(0)
  expect(order(none, ['2026-12-04', '2026-12-08'])).toEqual([null, null])
})

test('next Monday is never today', () =>
  expect([nextMonday(T), nextMonday('2026-12-07'), nextMonday('2026-12-06')]).toEqual(['2026-12-07', '2026-12-14', '2026-12-07']))

test('three days take turns by completed workouts', () => {
  const plan = buildPlan(shapeGlutes, 3, [], T)
  const three: Data = { ...d, profile: shapeGlutes, plan }
  expect(nextDay(three)).toBe(0)
  expect([0, 1, 2].map(n => nextDay({ ...three, sessions: [session('2026-12-01', plan.days[n].theme)] }))).toEqual([1, 2, 0])
  expect(order(three, ['2026-12-04', '2026-12-08', '2026-12-11', '2026-12-15'])).toEqual([0, 1, 2, 0])
})

test('after a rebuild the next day shares no main lift with the last workout', () => {
  const two: Data = { ...d, profile: shapeGlutes, plan: buildPlan(shapeGlutes, 2, [], T) } // legs & glutes, back & arms
  const after = (day: DayName, ...ids: string[]) => nextDay({ ...two, sessions: [session('2026-12-01', day, ...ids)] })
  expect(after('A', 'squat', 'hip-thrust')).toBe(1)
  expect(after('B', 'lat-pulldown')).toBe(0)
  expect(after('A', 'squat', 'seated-row')).toBe(0)
  expect(after('legsGlutes', 'seated-row')).toBe(1)
})
