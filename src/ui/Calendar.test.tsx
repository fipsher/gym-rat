import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { activitiesOn } from '../core/schedule'
import type { Data } from '../core/types'
import { climberData, D, openApp, stored, useCleanApp } from './testing'

useCleanApp()

const press = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }))
async function calendar(more: Partial<Data> = {}) {
  const app = openApp(climberData(more))
  await press(app.user, 'Calendar')
  return app.user
}
const doneOnDec1 = { sessions: [{ date: '2026-12-01', letter: 'A' as const, entries: [{ id: 'squat', sets: 2, reps: 6, value: 42.5 }] }] }

test('months move with the arrows, Today returns, weeks start on Monday', async () => {
  const user = await calendar()
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy()
  expect(document.querySelector('.weekdays')!.textContent).toMatch(/^Mon/)
  expect(document.querySelectorAll('.month .blank')).toHaveLength(1) // 1 December 2026 is a Tuesday
  await press(user, 'Next month')
  expect(screen.getByRole('heading', { name: 'January 2027' })).toBeTruthy()
  await press(user, 'Previous month'); await press(user, 'Previous month')
  expect(screen.getByRole('heading', { name: 'November 2026' })).toBeTruthy()
  await user.click(screen.getAllByRole('button', { name: 'Today' })[0])
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy()
})

test('day names say what is planned; a gym day shows the letter, the lighter note and the exercises', async () => {
  const user = await calendar()
  await press(user, 'Friday 4 December: Gym')
  expect(screen.getByText(/Workout A/)).toBeTruthy()
  expect(screen.getByText(/Fewer pulling and grip sets/)).toBeTruthy()
  await press(user, 'Show exercises')
  expect(screen.getByText('Seated row')).toBeTruthy()
  expect(screen.getAllByText(/^2 × 6 reps, 37.5 kg$/)).toHaveLength(1)
})

test('move: past and gym days are refused and keep move mode, a free day works', async () => {
  const user = await calendar()
  await press(user, /^Friday 4 December/); await press(user, 'Move')
  await press(user, /^Tuesday 1 December/)
  expect(screen.getByText('Pick today or a later day.')).toBeTruthy()
  await press(user, /^Tuesday 8 December/)
  expect(screen.getByText(/already a gym day/)).toBeTruthy()
  expect(screen.getByText(/Moving workout A/)).toBeTruthy()
  await press(user, /^Monday 7 December/)
  expect(screen.getByText(/Moved to Monday 7 December/)).toBeTruthy()
  expect([activitiesOn(stored(), '2026-12-04'), activitiesOn(stored(), '2026-12-07')]).toEqual([[], ['gym']])
})

test('skip names the day the workout moves to; gym can be added', async () => {
  const user = await calendar()
  await press(user, /^Friday 4 December/); await press(user, 'Skip')
  expect(screen.getByText(/Workout A moves to Tuesday 8 December/)).toBeTruthy()
  await press(user, '+ Add gym')
  expect(screen.getByText(/Gym added. Workout A/)).toBeTruthy()
})

test('climbing toggles on any day, also in the past', async () => {
  const user = await calendar()
  await press(user, /^Wednesday 2 December/); await press(user, 'Climbing')
  expect(stored().days['2026-12-02']).toEqual(['climbing'])
  await press(user, 'Climbing')
  expect(stored().days['2026-12-02']).toEqual([])
})

test('a past planned day is missed, without Move or Add gym', async () => {
  const user = await calendar()
  await press(user, 'Tuesday 1 December: Gym, missed')
  for (const name of ['Move', 'Skip', '+ Add gym']) expect(screen.queryByRole('button', { name })).toBeNull()
})

test('a completed day lists what was done', async () => {
  const user = await calendar(doneOnDec1)
  await press(user, 'Tuesday 1 December: Gym, done')
  expect(screen.getByText('2 × 6 reps, 42.5 kg')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Move' })).toBeNull()
})

test('the usual week changes from next Monday, with a warning before saving', async () => {
  const user = await calendar(doneOnDec1)
  await press(user, 'Change my usual week')
  expect(screen.getByText(/This replaces planned days/)).toBeTruthy()
  await press(user, 'Gym Tue'); await press(user, 'Gym Wed'); await press(user, 'Next Monday'); await press(user, 'Save new week')
  expect(screen.getByText(/Your new week starts on Monday 7 December/)).toBeTruthy()
  expect(activitiesOn(stored(), '2026-12-04')).toEqual(['gym'])
  expect(activitiesOn(stored(), '2026-12-09')).toEqual(['gym'])
  expect(activitiesOn(stored(), '2026-12-08')).toEqual([])
  expect(stored().sessions).toHaveLength(1)
})

test('the gym line comes last, right above its exercises', async () => {
  const { user } = openApp(climberData({
    weeks: [{ from: '2026-11-02', days: { gym: [], climbing: [], dance: [3], sport: [] } }],
    sessions: [{ date: D, letter: 'A', entries: [{ id: 'squat', sets: 3, reps: 6, value: 40 }] }],
  }))
  await user.click(screen.getByRole('button', { name: 'Calendar' }))
  const text = document.querySelector('main')!.textContent!
  const at = text.indexOf('Gym: Workout A')
  expect(text.slice(0, at)).toMatch(/Dance$/)
  expect(text.slice(at)).toMatch(/^Gym: Workout A✓ doneSquat/)
})
