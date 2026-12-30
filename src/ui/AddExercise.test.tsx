import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { Data } from '../core/types'
import { gymDayData, openApp, stored, useCleanApp } from './testing'

useCleanApp()

const press = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }))
const ids = (d: Data) => d.sessions.at(-1)!.entries.map(e => e.id)

test('an exercise is added during a workout, filled in and saved with it', async () => {
  const { user } = openApp(gymDayData())
  await press(user, 'Mark Bench press as done')
  await press(user, '+ Add an exercise')
  expect(screen.queryByRole('button', { name: /^Bench press/ })).toBeNull()
  await user.type(screen.getByRole('searchbox', { name: 'Search by name' }), 'LEG pr')
  expect(screen.queryByRole('button', { name: /^Lateral raise/ })).toBeNull()
  await press(user, /^Leg press/)
  expect(screen.getByRole('heading', { name: 'Leg press' })).toBeTruthy()
  await press(user, 'Done, back to list')
  expect(screen.getByText(/2 of 8 done/)).toBeTruthy()
  const { plan } = stored()
  await press(user, 'Finish workout')
  expect(ids(stored())).toEqual(['bench-press', 'leg-press'])
  expect(stored().plan).toEqual(plan)
})

test('an added exercise can be swapped or removed; one with ticks asks first', async () => {
  const { user } = openApp(gymDayData())
  await press(user, /^Bench press/)
  expect(screen.queryByRole('button', { name: 'Remove from this workout' })).toBeNull()
  await press(user, /Back to list/)
  await press(user, '+ Add an exercise'); await press(user, /^Leg press/)
  await press(user, /Swap exercise/)
  expect(screen.queryByRole('button', { name: 'From now on' })).toBeNull()
  await press(user, /Back$/)
  await press(user, 'Done, back to list')
  await press(user, /^Leg press/)
  const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  await press(user, 'Remove from this workout')
  expect(screen.getByRole('heading', { name: 'Leg press' })).toBeTruthy()
  await press(user, 'Remove from this workout')
  expect(ask).toHaveBeenCalledTimes(2)
  ask.mockRestore()
  expect(screen.getByText(/0 of 7 done/)).toBeTruthy()
})

test('a finished workout takes more exercises, which can be undone', async () => {
  const { user } = openApp(gymDayData())
  await press(user, 'Mark Bench press as done'); await press(user, 'Finish workout')
  const before = stored()
  await press(user, 'Add exercises')
  await press(user, '+ Add an exercise'); await press(user, /^Leg press/)
  expect(screen.getByRole('button', { name: 'Mark Leg press as done' }).getAttribute('aria-pressed')).toBe('true')
  await press(user, 'Remove from this workout')
  expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
  await press(user, '+ Add an exercise'); await press(user, /^Leg press/); await press(user, 'Save')
  expect(ids(stored())).toEqual(['bench-press', 'leg-press'])
  expect(stored().targets).toEqual(before.targets)
  await press(user, 'Undo the last change')
  expect(stored()).toEqual(before)
})

test('a search without a match says so, in Ukrainian', async () => {
  const { user } = openApp(gymDayData({ language: 'uk' }))
  await press(user, '+ Додати вправу')
  await user.type(screen.getByRole('searchbox'), 'щщщ')
  expect(screen.getByRole('status').textContent).toMatch(/^Нічого не знайдено/)
})
