import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { strongClimber } from '../core/fixtures'
import { seriesFor } from '../core/progress'
import type { Entry, Session } from '../core/types'
import { climberData, D, openApp, stored, useCleanApp } from './testing'

useCleanApp()

const press = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }))
const session = (date: string, ...entries: Entry[]): Session => ({ date, day: 'A', entries })
const bench = (reps: number, value: number): Entry => ({ id: 'bench-press', sets: 3, reps, value })
const sessions = [
  session('2026-09-01', { id: 'plank', sets: 2, reps: 0, value: 30 }), session('2026-11-20', bench(6, 40)),
  session('2026-11-27', bench(6, 42.5)), session('2026-12-01', bench(10, 35), { id: 'assisted-pull-up', sets: 3, reps: 10, value: 30 }),
]
async function progress(data = climberData({ sessions })) {
  const app = openApp(data)
  await press(app.user, 'Progress')
  return app.user
}

test('each rep count is its own line, newest first', () => {
  const s = seriesFor(climberData({ sessions }))
  expect(s.map(x => [x.id, x.reps, x.unit, x.points.length])).toEqual([
    ['bench-press', 10, 'kg', 1], ['assisted-pull-up', 10, 'kg', 1], ['bench-press', 6, 'kg', 2], ['plank', 0, 'seconds', 1],
  ])
  expect(s[2].points).toEqual([{ date: '2026-11-20', value: 40 }, { date: '2026-11-27', value: 42.5 }])
})

const grown = [6, 7, 8].map((r, i) => session(`2026-12-0${i + 1}`, { ...bench(r, 40 + i), low: 6 }))

test('entries 6, 7, 8 reps with low 6 make one line', () => {
  const s = seriesFor(climberData({ sessions: grown }))
  expect(s.map(x => [x.id, x.reps, x.points.length, x.last])).toEqual([['bench-press', 6, 3, { sets: 3, reps: 8 }]])
})

test('the card shows the latest sets and reps', async () => {
  await progress(climberData({ sessions: grown }))
  expect(screen.getByText('3 × 8 reps')).toBeTruthy()
  expect(screen.getByText('40 kg → 42 kg')).toBeTruthy()
  expect(screen.getByText('Bench press, 6 reps')).toBeTruthy()
})

test('shows first and latest value, the six-week count, and what help means', async () => {
  await progress()
  expect(screen.getByText('40 kg → 42.5 kg')).toBeTruthy()
  expect(screen.getByText('3 workouts')).toBeTruthy()
  expect(screen.getByText(/lower is better/)).toBeTruthy()
})

test('empty history is friendly', async () => {
  await progress(climberData())
  expect(screen.getByText(/Finish your first workout/)).toBeTruthy()
})

test('a body weight measurement also updates the profile, and can be deleted', async () => {
  const user = await progress()
  await user.type(screen.getByLabelText(/Body weight/), '78,5')
  await user.type(screen.getByLabelText(/Waist/), '82')
  await press(user, 'Add for today')
  expect(stored().measurements).toEqual([{ date: D, weightKg: 78.5, waist: 82 }])
  expect(stored().profile!.weightKg).toBe(78.5)
  await press(user, /Delete measurement/)
  expect(stored().measurements).toEqual([])
})

test.each(['', 'abc', '20', '300'])('measurement %j is refused', async typed => {
  const user = await progress()
  if (typed) await user.type(screen.getByLabelText(/Body weight/), typed)
  await press(user, 'Add for today')
  expect(screen.getByText(/Check the numbers/)).toBeTruthy()
  expect(stored().measurements).toEqual([])
})

test('deleting a mistyped body weight goes back to the one before', async () => {
  const { user } = openApp(climberData({ profile: { ...strongClimber, weightKg: 178 }, measurements: [{ date: '2026-11-20', weightKg: 78 }, { date: D, weightKg: 178 }] }))
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await user.click(screen.getByRole('button', { name: /3 December/ }))
  expect(stored().profile!.weightKg).toBe(78)
})

test('the weigh-in reminder interval is saved when it is a whole number of days', async () => {
  const user = await progress()
  const field = screen.getByLabelText(/Remind me every/)
  expect((field as HTMLInputElement).value).toBe('14')
  await user.clear(field); await user.type(field, '7')
  expect(stored().weighEvery).toBe(7)
  await user.clear(field); await user.type(field, '0')
  expect(stored().weighEvery).toBe(7)
})

test('personal records expose the best set at each load without changing history', async () => {
  const user = await progress()
  await user.click(screen.getByText('Personal records'))
  await user.click(screen.getByText('42.5 kg × 6 reps'))
  expect(screen.getByText('35 kg × 10 reps')).toBeTruthy()
  expect(screen.getByText('30 kg assistance × 10 reps')).toBeTruthy()
  expect(stored().sessions).toEqual(sessions)
})
