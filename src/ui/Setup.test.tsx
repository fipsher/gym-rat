import { screen } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { strongClimber } from '../core/fixtures'
import { D, openApp, stored, useCleanApp } from './testing'

useCleanApp()

const press = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }))

async function aboutYou(user: UserEvent, o: { sex?: string; birthday?: string; height?: string; weight?: string } = {}) {
  await press(user, 'Start')
  if (o.sex !== '') await press(user, o.sex ?? 'Male')
  await user.type(screen.getByLabelText('Birthday'), o.birthday ?? '1996-01-01')
  await user.type(screen.getByLabelText(/Height/), o.height ?? '180')
  await user.type(screen.getByLabelText(/^Weight/), o.weight ?? '80')
  await press(user, 'Next')
}

test('the seven steps store profile, plan and week, and land on Calendar', async () => {
  const { user } = openApp()
  await aboutYou(user)
  await press(user, 'Upper body'); await press(user, 'Climbing'); await press(user, /Get stronger/); await press(user, 'Next')
  await press(user, 'A few months'); await press(user, 'Next')
  expect(screen.getByLabelText(/^Squat/)).toBeTruthy()
  expect(screen.getByLabelText(/^Bench press/)).toBeTruthy()
  await press(user, 'I don’t know, skip')
  for (const day of ['Gym Tue', 'Gym Fri', 'Climbing Sat']) await press(user, day)
  expect(screen.getByText(/Gym the day before climbing/)).toBeTruthy()
  await press(user, 'Gym Sat'); await press(user, 'Gym Sat')
  await press(user, 'Next')
  expect(screen.getByText(/Stop if it hurts/)).toBeTruthy()
  expect(screen.getByText('Chest, shoulders & arms · Back, legs & grip')).toBeTruthy()
  await press(user, 'See my calendar')
  expect(stored().profile).toEqual(strongClimber)
  expect(stored().plan!.days.map(x => x.theme)).toEqual(['chestShouldersArms', 'backLegs'])
  expect(stored().weeks).toEqual([{ from: D, days: { gym: [1, 4], climbing: [5], dance: [], sport: [] } }])
  expect(screen.getByRole('button', { name: 'Calendar' }).getAttribute('aria-current')).toBe('page')
})

test('known weights are stored, with a decimal comma', async () => {
  const { user } = openApp()
  await aboutYou(user)
  await press(user, 'Arms'); await press(user, /Get stronger/); await press(user, 'Next'); await press(user, 'Next')
  await user.type(screen.getByLabelText(/^Squat/), '62,5')
  await press(user, 'Next')
  await press(user, 'Gym Mon'); await press(user, 'Gym Wed'); await press(user, 'Gym Fri'); await press(user, 'Next')
  expect(screen.getByText('Chest & shoulders · Legs & core · Back')).toBeTruthy()
  await press(user, '‹ Back')
  await press(user, /No fixed gym days/)
  await press(user, 'See my calendar')
  expect(stored().profile!.known).toEqual({ squat: 62.5 })
  expect([stored().weeks[0].days.gym, stored().plan!.days.length]).toEqual([[], 2])
})

test.each([
  ['no sex', { sex: '' }, /Choose female or male/],
  ['age 13', { birthday: '2013-11-30' }, /ages 14 to 90/],
  ['age 91', { birthday: '1935-11-30' }, /ages 14 to 90/],
  ['height 119', { height: '119' }, /120 to 230/],
  ['weight 34', { weight: '34' }, /35 to 250/],
])('body details refused: %s', async (_, change, message) => {
  const { user } = openApp()
  await aboutYou(user, change)
  expect(screen.getByText(message)).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'About you' })).toBeTruthy()
})

test('goals need a focus and a style; a fourth focus is ignored; All-round stands alone', async () => {
  const { user } = openApp()
  await aboutYou(user)
  await press(user, 'Next')
  expect(screen.getByText('Choose at least one focus.')).toBeTruthy()
  expect(screen.getByText('Choose a style.')).toBeTruthy()
  const picked = () => screen.getAllByRole('button', { pressed: true }).map(b => b.textContent)
  for (const f of ['Upper body', 'Glutes', 'Arms', 'Legs']) await press(user, f)
  expect(picked()).toEqual(['Upper body', 'Glutes', 'Arms'])
  await press(user, 'All-round')
  expect(picked()).toEqual(['All-round'])
  await press(user, 'Legs')
  expect(picked()).toEqual(['Legs'])
})

test('unreadable storage: three actions, and nothing changes until one is confirmed', async () => {
  localStorage.setItem('gymrat', '{oops')
  const { user } = openApp()
  expect(screen.getByRole('button', { name: 'Save the raw file' })).toBeTruthy()
  expect(screen.getByLabelText('Restore a backup')).toBeTruthy()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await press(user, 'Start again')
  expect(localStorage.getItem('gymrat')).toBe('{oops')
  confirm.mockReturnValue(true)
  await press(user, 'Start again')
  expect(localStorage.getItem('gymrat')).toBeNull()
  expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy()
})

test('Safari on iPhone is told to install first, and can go on anyway', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1')
  const { user } = openApp()
  expect(screen.getByText(/Add to Home Screen/)).toBeTruthy()
  await press(user, 'Continue in the browser anyway')
  expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy()
})
