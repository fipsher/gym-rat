import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { GARMIN_KEY } from '../core/garmin'
import { climberData, openApp, useCleanApp } from './testing'

useCleanApp()
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token'
function garmin() {
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    const auth = new Headers(init.headers).get('Authorization')
    if (path === TOKEN) return auth === 'ApiKey good' ? new Response('a.b.c') : new Response('', { status: 401 })
    if (path.startsWith('/hrv-service/')) return new Response(null, { status: 204 })
    return new Response('[]', { headers: { 'Content-Type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
async function setup(language: 'en' | 'uk' = 'en') {
  const app = openApp(climberData({ language }))
  await app.user.click(screen.getByRole('button', { name: language === 'en' ? 'Me' : 'Профіль' }))
  await app.user.click(screen.getByRole('button', { name: /Garmin/ }))
  return app.user
}

test('nothing about Garmin outside its row in Me while not connected', async () => {
  garmin()
  const { user } = openApp(climberData())
  for (const tab of ['Today', 'Calendar', 'Progress']) {
    await user.click(screen.getByRole('button', { name: tab }))
    expect(document.body.textContent).not.toMatch(/Garmin/)
  }
  await user.click(screen.getByRole('button', { name: 'Me' }))
  expect(screen.getByRole('button', { name: /Garmin/ })).toBeTruthy()
})

test('a refused key shows the error and stays disconnected; a good one connects; disconnect asks first', async () => {
  const fetch = garmin()
  const user = await setup()
  expect(screen.getByText(/Gym Rat only reads from Garmin/)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Create a key in Garmin Connect' }).getAttribute('target')).toBe('_blank')
  await user.click(screen.getByRole('button', { name: 'Connect' }))
  expect(fetch).not.toHaveBeenCalled()
  const field = screen.getByLabelText('Garmin key')
  await user.type(field, '  bad  ')
  await user.click(screen.getByRole('button', { name: 'Connect' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/no longer accepts this key/)
  expect(localStorage.getItem(GARMIN_KEY)).toBeNull()
  await user.clear(field); await user.type(field, ' good ')
  await user.click(screen.getByRole('button', { name: 'Connect' }))
  expect(await screen.findByText('Connected. Last data: Thursday 3 December')).toBeTruthy()
  expect(JSON.parse(localStorage.getItem(GARMIN_KEY)!).key).toBe('good')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await user.click(screen.getByRole('button', { name: 'Disconnect' }))
  expect(localStorage.getItem(GARMIN_KEY)).not.toBeNull()
  confirm.mockReturnValue(true)
  await user.click(screen.getByRole('button', { name: 'Disconnect' }))
  await waitFor(() => expect(localStorage.getItem(GARMIN_KEY)).toBeNull())
  expect(screen.getByRole('button', { name: 'Connect' })).toBeTruthy()
})

test('a refused new key keeps the old connection', async () => {
  garmin()
  localStorage.setItem(GARMIN_KEY, JSON.stringify({ key: 'good', days: {}, fetched: Date.now() }))
  const user = await setup()
  await user.click(screen.getByRole('button', { name: 'Paste a new key' }))
  await user.type(screen.getByLabelText('Garmin key'), 'bad')
  await user.click(screen.getByRole('button', { name: 'Connect' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/no longer accepts/)
  expect(screen.getByText(/^Connected/)).toBeTruthy()
  expect(JSON.parse(localStorage.getItem(GARMIN_KEY)!).key).toBe('good')
})

test('renders in Ukrainian', async () => {
  garmin()
  await setup('uk')
  expect(screen.getByRole('button', { name: 'Підключити' })).toBeTruthy()
  expect(screen.getByLabelText('Ключ Garmin')).toBeTruthy()
})
