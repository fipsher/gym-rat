import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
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

// The fetched-months set lives for the whole page load, so the test that counts fetches uses a month no other test opens.
const connected = (days: Record<string, object>, key = 'good', at = Date.now()) => localStorage.setItem(GARMIN_KEY, JSON.stringify({ key, days, fetched: at }))
const DEC = { sleepMin: 432, hrv: 52, hrvLow: 46, hrvHigh: 60, battery: 72, restingHr: 54 }
async function progress(data = climberData()) {
  const { user } = openApp(data)
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  return user
}
const chart = (name: string) => screen.getByRole('img', { name: `${name} in December 2026` })
const lineD = (svg: Element) => svg.querySelector('path.line')!.getAttribute('d')!
const clickAt = (svg: Element, x: number) => {
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 82, right: 300, bottom: 82, x: 0, y: 0, toJSON() {} })
  fireEvent.click(svg, { clientX: x })
}

test('not connected: no month in Progress', async () => {
  garmin()
  await progress()
  expect(screen.queryByRole('button', { name: 'Previous month' })).toBeNull()
  expect(screen.queryByRole('img', { name: /Sleep in/ })).toBeNull()
})

test("the day panel shows today's four values, the average and the usual range", async () => {
  garmin()
  connected({ '2026-12-03': DEC })
  await progress()
  expect(screen.getByText('December 2026')).toBeTruthy()
  for (const v of ['7.2 h', '52 ms', '72', '54 bpm']) expect(screen.getAllByText(v).length).toBeGreaterThan(0)
  expect(screen.getByText('average 7.2 h')).toBeTruthy()
  expect(screen.getByText('Shaded: your usual range')).toBeTruthy()
  for (const n of ['Sleep', 'HRV', 'Body Battery, highest', 'Resting heart rate']) expect(chart(n)).toBeTruthy()
})

test('a day without HRV says so and breaks the line; click and arrows pick a day', async () => {
  garmin()
  connected({ '2026-12-01': { hrv: 50 }, '2026-12-02': { sleepMin: 420 }, '2026-12-03': DEC })
  const user = await progress()
  const hrv = chart('HRV')
  expect(lineD(hrv).match(/M/g)).toHaveLength(2)
  expect(lineD(hrv)).toMatch(/^M[\d. ]+h0M/) // the lone day 1 is a zero-length segment, drawn as a dot by the round cap
  clickAt(hrv, 6 + 1.5 * (288 / 31)) // day 2
  const panel = screen.getByRole('heading', { name: 'Wednesday 2 December' }).parentElement!
  expect(within(panel).getByText('7 h')).toBeTruthy()
  expect(within(panel).getAllByText('No data')).toHaveLength(3)
  hrv.focus()
  await user.keyboard('{ArrowRight}{ArrowRight}')
  expect(screen.getByRole('heading', { name: 'Thursday 3 December' })).toBeTruthy() // stops at today
  await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}')
  expect(screen.getByRole('heading', { name: 'Tuesday 1 December' })).toBeTruthy() // stops at day 1
  clickAt(chart('Sleep'), 299)
  expect(screen.getByRole('heading', { name: 'Thursday 3 December' })).toBeTruthy()
})

test('workouts show their recording or Not recorded', async () => {
  garmin()
  connected({})
  await progress(climberData({ sessions: [
    { date: '2026-12-03', day: 'backArms', entries: [], garmin: { id: 1, minutes: 58, hr: 118, kcal: 320 } },
    { date: '2026-12-03', day: 'chest', entries: [] },
  ] }))
  expect(screen.getByText('58 min, 118 bpm, 320 kcal')).toBeTruthy()
  expect(screen.getByText('Not recorded')).toBeTruthy()
  expect(screen.getByText('Gym: Back & arms')).toBeTruthy()
})

test('‹ fetches the previous month once, however often you come back', async () => {
  const fetch = garmin()
  connected({})
  const user = await progress()
  const nov = () => fetch.mock.calls.filter(([u]) => String(u).includes('/hrv-service/hrv/daily/2026-11-01/2026-11-30')).length
  await user.click(screen.getByRole('button', { name: 'Previous month' }))
  expect(await screen.findByText('November 2026')).toBeTruthy()
  await waitFor(() => expect(nov()).toBe(1))
  await user.click(screen.getByRole('button', { name: 'Next month' }))
  await user.click(screen.getByRole('button', { name: 'Previous month' }))
  expect(nov()).toBe(1)
})

test('a refused key shows the message above the numbers already stored', async () => {
  garmin()
  connected({ '2026-12-03': DEC }, 'bad', 0) // long ago: the app refreshes on opening, and Garmin refuses
  await progress()
  expect((await screen.findByRole('alert')).textContent).toMatch(/no longer accepts this key/)
  expect(screen.getByText('average 7.2 h')).toBeTruthy()
})

test('the month renders in Ukrainian', async () => {
  garmin()
  connected({ '2026-12-03': DEC })
  const { user } = openApp(climberData({ language: 'uk' }))
  await user.click(screen.getByRole('button', { name: 'Прогрес' }))
  expect(screen.getByRole('img', { name: 'Сон: грудень 2026 р.' })).toBeTruthy()
  expect(screen.getAllByText('7,2 год').length).toBeGreaterThan(0)
})
