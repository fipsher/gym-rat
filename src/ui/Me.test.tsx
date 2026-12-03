import { cleanup, screen, waitFor } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { emptyData } from '../core/data'
import { fullData, fullDataV1, strongClimber } from '../core/fixtures'
import { climberData, D, openApp, stored, useCleanApp } from './testing'

useCleanApp()
afterEach(() => { for (const k of ['share', 'canShare']) delete (navigator as unknown as Record<string, unknown>)[k] })

const press = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }))
async function me(data = climberData({ lastBackup: null })) {
  const app = openApp(data)
  await press(app.user, 'Me')
  return app.user
}
const file = (text: string) => new File([text], 'backup.json', { type: 'application/json' })

test('language changes everywhere at once', async () => {
  const user = await me()
  await press(user, 'Українська')
  expect(screen.getByRole('button', { name: 'Календар' })).toBeTruthy()
  expect(document.documentElement.lang).toBe('uk')
})

test('changing goals rebuilds the plan and keeps history', async () => {
  const sessions = [{ date: '2026-12-01', day: 'A' as const, entries: [{ id: 'squat', sets: 2, reps: 6, value: 40 }] }]
  const user = await me(climberData({ sessions }))
  await press(user, /Goals and style/)
  await press(user, 'Upper body'); await press(user, 'Climbing'); await press(user, 'Save')
  expect(screen.getByText('Choose at least one focus.')).toBeTruthy()
  await press(user, 'Glutes'); await press(user, 'Save')
  expect([stored().profile!.focus, stored().plan!.days[0].theme, stored().sessions]).toEqual([['glutes'], 'legsGlutes', sessions])
})

test('body details keep known weights and are validated', async () => {
  const user = await me(climberData({ profile: { ...strongClimber, known: { squat: 60 } } }))
  await press(user, /Body details/)
  const field = screen.getByLabelText(/^Weight/)
  await user.clear(field); await user.type(field, '20'); await press(user, 'Save')
  expect(screen.getByText(/35 to 250/)).toBeTruthy()
  await user.clear(field); await user.type(field, '77,5'); await press(user, 'Save')
  expect(stored().profile).toEqual({ ...strongClimber, weightKg: 77.5, known: { squat: 60 } })
})

test('a swapped-out exercise can be allowed again', async () => {
  const user = await me(climberData({ swappedOut: ['squat', 'plank'] }))
  await press(user, /Swapped-out/)
  await press(user, 'Allow again: Squat')
  expect(stored().swappedOut).toEqual(['plank'])
})

test('restore: bad and newer files say why and keep data; a good one asks first', async () => {
  const data = climberData()
  const user = await me(data)
  const input = screen.getByLabelText('Restore a backup')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await user.upload(input, file('{oops'))
  expect(await screen.findByText(/not a Gym Rat backup/)).toBeTruthy()
  await user.upload(input, file('{"version":3}'))
  expect(await screen.findByText(/newer version/)).toBeTruthy()
  expect(confirm).not.toHaveBeenCalled()
  await user.upload(input, file(JSON.stringify(fullData)))
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
  expect(stored()).toEqual(data)
  confirm.mockReturnValue(true)
  await user.upload(input, file(JSON.stringify(fullData)))
  await waitFor(() => expect(stored()).toEqual(fullData))
})

test('a backup file from the old version can be restored', async () => {
  const user = await me()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await user.upload(screen.getByLabelText('Restore a backup'), file(JSON.stringify(fullDataV1)))
  await waitFor(() => expect(stored()).toMatchObject({ version: 2, targets: fullDataV1.targets, sessions: [{ day: 'A' }], plan: { days: [{}, {}] } }))
})

test('backup goes to the share sheet and is remembered only when not cancelled', async () => {
  const share = vi.fn().mockRejectedValueOnce(new DOMException('', 'AbortError')).mockResolvedValue(undefined)
  Object.assign(navigator, { share, canShare: () => true })
  const user = await me()
  await press(user, 'Save backup')
  expect(share.mock.calls[0][0].files[0].name).toBe('gym-rat-2026-12-03.json')
  expect(stored().lastBackup).toBeNull()
  await press(user, 'Save backup')
  await waitFor(() => expect(stored().lastBackup).toBe(D))
})

test('without a share sheet the backup downloads', async () => {
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const user = await me()
  await press(user, 'Save backup')
  expect(click).toHaveBeenCalledTimes(1)
  expect(stored().lastBackup).toBe(D)
})

test('full reset asks, then removes everything but the language', async () => {
  localStorage.setItem('gymrat-v1', '{}')
  const data = climberData({ language: 'uk' })
  const { user } = openApp(data)
  await press(user, 'Профіль')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await press(user, 'Повне скидання')
  expect([stored(), localStorage.getItem('gymrat-v1')]).toEqual([data, '{}'])
  confirm.mockReturnValue(true)
  await press(user, 'Повне скидання')
  expect(confirm).toHaveBeenLastCalledWith('Скинути все на цьому телефоні? Це не можна скасувати.')
  expect([stored(), localStorage.getItem('gymrat-v1')]).toEqual([emptyData('uk'), null])
  expect(screen.getByRole('button', { name: 'Почати' })).toBeTruthy()
  cleanup()
  openApp()
  expect(screen.getByRole('button', { name: 'Почати' })).toBeTruthy()
})

test('the reset box says what goes and offers a backup first', async () => {
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const user = await me()
  expect(screen.getByText(/plan, goals, weights, history, measurements and calendar/)).toBeTruthy()
  await press(user, 'Save a backup first')
  expect(click).toHaveBeenCalledTimes(1)
  expect(stored().lastBackup).toBe(D)
})

test('food page shows numbers for adults and none under 18', async () => {
  const user = await me()
  await press(user, /Food and supplements/)
  expect(screen.getByText('128–160 g')).toBeTruthy()
  expect(screen.getByText('about 2,650 kcal')).toBeTruthy()
  expect(screen.getByText(/Ask a doctor first/)).toBeTruthy()
})
test('food page under 18', async () => {
  const user = await me(climberData({ profile: { ...strongClimber, birthday: '2010-01-01' } }))
  await press(user, /Food and supplements/)
  expect(screen.queryByText(/kcal|\d g$/)).toBeNull()
  expect(screen.getByText(/not shown under 18/)).toBeTruthy()
})

test('tapping the current tab goes back to its first screen', async () => {
  const { user } = openApp(climberData())
  await user.click(screen.getByRole('button', { name: 'Me' }))
  await user.click(screen.getByRole('button', { name: /^Credits/ }))
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Credits')
  await user.click(screen.getByRole('button', { name: 'Me' }))
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Me')
})

test('a refused share sheet falls back to a download', async () => {
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
  Object.assign(navigator, { share: vi.fn().mockRejectedValue(new DOMException('', 'NotAllowedError')), canShare: () => true })
  vi.spyOn(window, 'alert').mockImplementation(() => {})
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const user = await me()
  await press(user, 'Save backup')
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
})
