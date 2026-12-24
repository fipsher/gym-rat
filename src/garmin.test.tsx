import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { GARMIN_KEY, type GarminStore } from './core/garmin'
import { GarminProvider, PROXY, useGarmin, type Garmin } from './garmin'
import { backupFile, DataProvider, useData } from './store'
import { climberData, D, openApp } from './ui/testing'

const NOW = new Date(2026, 11, 3, 12).getTime()
const MIN = 60_000
beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

const b64u = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
const jwt = (name: string, expires = NOW + 24 * 60 * MIN) => `${b64u({ alg: 'x' })}.${b64u({ exp: expires / 1000, name })}.s`
const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token'
const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } })

/** Garmin through the proxy: a working key 'k', today's resting heart rate 50, no HRV (204). */
function garminAnswers(override: (path: string, auth: string) => Response | undefined = () => undefined) {
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    const auth = new Headers(init.headers).get('Authorization') ?? ''
    const answer = override(path, auth)
    if (answer) return answer
    if (path === TOKEN) return auth === 'ApiKey k' ? new Response(jwt('new')) : new Response('', { status: 401 })
    if (path.startsWith('/usersummary-service/')) return json({ data: [{ calendarDate: D, heartRate: { restingValue: 50 } }] })
    if (path.startsWith('/sleep-service/')) return json([{ calendarDate: D, sleepTimeSeconds: 25200 }])
    if (path.startsWith('/hrv-service/')) return new Response(null, { status: 204 })
    if (path.startsWith('/activitylist-service/')) return json([])
    return new Response('not found', { status: 404 })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
const calls = (fetch: ReturnType<typeof garminAnswers>) => fetch.mock.calls.map(([url, init]) => {
  const u = new URL(url)
  const h = new Headers(init.headers)
  return { path: u.pathname + u.search, method: init.method ?? 'GET', auth: h.get('Authorization'), accept: h.get('Accept'), origin: u.origin }
})
const dataCalls = (fetch: ReturnType<typeof garminAnswers>) => calls(fetch).filter(c => c.path !== TOKEN)

const save = (s: GarminStore) => localStorage.setItem(GARMIN_KEY, JSON.stringify(s))
const saved = (): GarminStore | null => JSON.parse(localStorage.getItem(GARMIN_KEY)!)
const OLD_DAYS = { '2026-12-01': { hrv: 40 } }

let g: Garmin
function Probe() {
  g = useGarmin()
  return <p>{g.error ?? 'fine'}</p>
}
const mount = () => render(<DataProvider initial={climberData()}><GarminProvider><Probe /></GarminProvider></DataProvider>)

test('connect saves nothing when the key is refused', async () => {
  garminAnswers()
  mount()
  expect(g.store).toBeNull()
  expect(await act(() => g.connect('bad'))).toBe('keyRefused')
  expect(localStorage.getItem(GARMIN_KEY)).toBeNull()
  expect(g.store).toBeNull()
})

test('a new key that is refused keeps the old connection', async () => {
  garminAnswers()
  save({ key: 'k', days: OLD_DAYS, fetched: NOW })
  mount()
  expect(await act(() => g.connect('bad'))).toBe('keyRefused')
  expect(saved()).toEqual({ key: 'k', days: OLD_DAYS, fetched: NOW })
  expect(g.store?.key).toBe('k')
})

test('connect saves the key and fetches 31 days in three calls with Bearer tokens', async () => {
  const fetch = garminAnswers()
  mount()
  expect(await act(() => g.connect('k'))).toBeNull()
  const range = 'startDate=2026-11-03&endDate=2026-12-03'
  expect(calls(fetch)).toEqual([
    { path: TOKEN, method: 'POST', auth: 'ApiKey k', accept: '*/*', origin: PROXY },
    { path: `/usersummary-service/v2/dailysummaries?${range}`, method: 'GET', auth: `Bearer ${jwt('new')}`, accept: 'application/json', origin: PROXY },
    { path: `/sleep-service/sleep/dailySleepSummariesByDate?${range}`, method: 'GET', auth: `Bearer ${jwt('new')}`, accept: 'application/json', origin: PROXY },
    { path: '/hrv-service/hrv/daily/2026-11-03/2026-12-03', method: 'GET', auth: `Bearer ${jwt('new')}`, accept: 'application/json', origin: PROXY },
  ])
  const days = { [D]: { restingHr: 50, sleepMin: 420 } }
  expect(saved()).toEqual({ key: 'k', token: { value: jwt('new'), expires: NOW + 24 * 60 * MIN }, days, fetched: NOW })
  expect(g.store).toEqual(saved())
})

test('the token is reused, long ranges go in 31-day chunks, and the same range at once is one request', async () => {
  const fetch = garminAnswers()
  save({ key: 'k', token: { value: 'ok', expires: NOW + 61 * MIN }, days: {}, fetched: NOW })
  mount()
  await act(() => Promise.all([g.fetchRange('2026-10-01', D), g.fetchRange('2026-10-01', D)]))
  expect(calls(fetch).filter(c => c.path === TOKEN)).toEqual([])
  expect(dataCalls(fetch).filter(c => c.path.startsWith('/hrv')).map(c => c.path)).toEqual([
    '/hrv-service/hrv/daily/2026-10-01/2026-10-31',
    '/hrv-service/hrv/daily/2026-11-01/2026-12-01',
    '/hrv-service/hrv/daily/2026-12-02/2026-12-03',
  ])
  expect(dataCalls(fetch)).toHaveLength(9)
})

test('a token that ends within the hour is renewed before the calls', async () => {
  const fetch = garminAnswers()
  save({ key: 'k', token: { value: 'old', expires: NOW + 59 * MIN }, days: {}, fetched: NOW })
  mount()
  await act(() => g.fetchRange(D, D))
  expect(calls(fetch).map(c => c.auth)).toEqual(['ApiKey k', ...Array(3).fill(`Bearer ${jwt('new')}`)])
})

test('an expired token is renewed once, then the call is retried', async () => {
  const fetch = garminAnswers((_, auth) => (auth === 'Bearer old' ? new Response('', { status: 401 }) : undefined))
  save({ key: 'k', token: { value: 'old', expires: NOW + 10 * 60 * MIN }, days: OLD_DAYS, fetched: NOW - 10 * MIN })
  mount()
  await act(() => g.fetchRange(D, D))
  expect(calls(fetch).map(c => c.auth)).toEqual(['Bearer old', 'ApiKey k', ...Array(3).fill(`Bearer ${jwt('new')}`)])
  expect(saved()).toMatchObject({ token: { value: jwt('new') }, days: { ...OLD_DAYS, [D]: { restingHr: 50 } }, fetched: NOW })
  expect(g.error).toBeNull()
})

test('a refused key on refresh keeps the stored days and reports keyRefused', async () => {
  garminAnswers(path => (path === TOKEN ? new Response('', { status: 403 }) : undefined))
  const before = { key: 'k', days: OLD_DAYS, fetched: NOW - 10 * MIN }
  save(before)
  mount()
  await act(() => g.fetchRange(D, D))
  expect(saved()).toEqual(before)
  expect(g.error).toBe('keyRefused')
  expect(screen.getByText('keyRefused')).toBeTruthy()
})

test('offline refresh keeps stored days and reports unreachable, until the next fetch works', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
  const before = { key: 'k', token: { value: 'ok', expires: NOW + 2 * 60 * MIN }, days: OLD_DAYS, fetched: NOW - 10 * MIN }
  save(before)
  mount()
  await act(() => g.fetchRange(D, D))
  expect(saved()).toEqual(before)
  expect(g.error).toBe('unreachable')
  garminAnswers(path => (path.startsWith('/sleep') ? new Response('', { status: 502 }) : undefined))
  await act(() => g.fetchRange(D, D))
  expect(g.error).toBe('unreachable')
  garminAnswers()
  await act(() => g.fetchRange(D, D))
  expect(g.error).toBeNull()
})

test('activities asks for the day and the day before, mapped', async () => {
  const fetch = garminAnswers(path => (path.startsWith('/activitylist') ? json([{
    activityId: 9, activityName: 'Gym', startTimeLocal: `${D} 18:00:00`, duration: 1800, activityType: { typeKey: 'strength_training', parentTypeId: 29 },
  }]) : undefined))
  save({ key: 'k', token: { value: 'ok', expires: NOW + 2 * 60 * MIN }, days: {}, fetched: NOW })
  mount()
  expect(await act(() => g.activities(D))).toEqual([{ id: 9, name: 'Gym', type: 'strength_training', start: `${D} 18:00:00`, minutes: 30, strength: true }])
  expect(dataCalls(fetch).map(c => c.path)).toEqual(['/activitylist-service/activities/search/activities?startDate=2026-12-02&endDate=2026-12-03&limit=50'])
  await act(() => g.activities(D, 13))
  expect(dataCalls(fetch).at(-1)!.path).toContain('startDate=2026-11-20&endDate=2026-12-03&')
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
  expect(await act(() => g.activities(D))).toBe('unreachable')
})

test('answer and disconnect', async () => {
  garminAnswers()
  save({ key: 'k', days: OLD_DAYS, fetched: NOW })
  mount()
  act(() => g.answer(D))
  expect(saved()?.answered).toBe(D)
  act(() => g.disconnect())
  expect(localStorage.getItem(GARMIN_KEY)).toBeNull()
  expect(g.store).toBeNull()
})

test('an unreadable entry is removed and means not connected', () => {
  localStorage.setItem(GARMIN_KEY, '{nope')
  mount()
  expect(g.store).toBeNull()
  expect(localStorage.getItem(GARMIN_KEY)).toBeNull()
})

test('a failed write is ignored', async () => {
  garminAnswers()
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  mount()
  expect(await act(() => g.connect('k'))).toBeNull()
  expect(g.store?.key).toBe('k')
})

test('useGarmin throws outside the provider', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  expect(() => render(<Probe />)).toThrow('useGarmin outside GarminProvider')
})

test('opening the app refetches only when the last fetch is over 30 minutes old', async () => {
  const fetch = garminAnswers()
  save({ key: 'k', token: { value: 'ok', expires: NOW + 2 * 60 * MIN }, days: {}, fetched: NOW - 29 * MIN })
  openApp(climberData())
  expect(fetch).not.toHaveBeenCalled()
  vi.setSystemTime(NOW + 2 * MIN)
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  await waitFor(() => expect(saved()?.fetched).toBe(NOW + 2 * MIN))
  expect(dataCalls(fetch)[0].path).toBe('/usersummary-service/v2/dailysummaries?startDate=2026-11-27&endDate=2026-12-03')
  cleanup()
  fetch.mockClear()
  save({ key: 'k', token: { value: 'ok', expires: NOW + 2 * 60 * MIN }, days: {}, fetched: NOW - 31 * MIN })
  openApp(climberData())
  await waitFor(() => expect(saved()?.fetched).toBe(NOW + 2 * MIN))
  expect(dataCalls(fetch)).toHaveLength(3)
})

test('the key and days are not in a backup file', async () => {
  save({ key: 'secret-key', days: { [D]: { hrv: 48 } }, fetched: NOW })
  const text = await backupFile(climberData(), D).text()
  expect(text).not.toContain('secret-key')
  expect(text).not.toContain('hrv')
})

test('Delete all data removes the Garmin entry', async () => {
  const fetch = garminAnswers()
  save({ key: 'k', days: OLD_DAYS, fetched: NOW - 60 * MIN })
  const { user } = openApp(climberData())
  await waitFor(() => expect(saved()?.fetched).toBe(NOW))
  await user.click(screen.getByRole('button', { name: 'Me' }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await user.click(screen.getByRole('button', { name: 'Full reset' }))
  expect(localStorage.getItem(GARMIN_KEY)).toBeNull()
  // The app has forgotten the connection: coming back later fetches nothing and writes nothing.
  fetch.mockClear()
  vi.setSystemTime(NOW + 60 * MIN)
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(fetch).not.toHaveBeenCalled()
  expect(localStorage.getItem(GARMIN_KEY)).toBeNull()
})

test('fetching while not connected does nothing and shows no error', async () => {
  const fetch = garminAnswers()
  mount()
  await act(() => g.fetchRange(D, D))
  expect(fetch).not.toHaveBeenCalled()
  expect(g.error).toBeNull()
})

test('a new working key keeps the answered day', async () => {
  garminAnswers()
  save({ key: 'old', days: OLD_DAYS, answered: '2026-12-02' })
  mount()
  expect(await act(() => g.connect('k'))).toBeNull()
  expect(saved()?.answered).toBe('2026-12-02')
  expect(saved()?.days).toMatchObject(OLD_DAYS)
})

test('a full reset also clears the error', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
  save({ key: 'k', token: { value: 'ok', expires: NOW + 2 * 60 * MIN }, days: OLD_DAYS, fetched: NOW })
  let reset!: () => void
  function Reset() { reset = useData().reset; return null }
  render(<DataProvider initial={climberData()}><GarminProvider><Probe /><Reset /></GarminProvider></DataProvider>)
  await act(() => g.fetchRange(D, D))
  expect(g.error).toBe('unreachable')
  act(() => reset())
  expect(g.error).toBeNull()
})
