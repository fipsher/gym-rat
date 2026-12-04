import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { GARMIN_KEY } from '../core/garmin'
import { gymDayData as climberData, openApp, useCleanApp } from './testing'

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
  expect(hrv.querySelector('path.line')).toBeNull() // days 1 and 3 are alone: no line, a dot each
  expect(hrv.querySelectorAll('circle[r="3"]')).toHaveLength(2)
  clickAt(hrv, 6 + 1.5 * (288 / 31)) // day 2
  const panel = screen.getByRole('heading', { name: 'Wednesday 2 December' }).closest('.box') as HTMLElement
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

// Task 8: Get Garmin training
const lift = { activityId: 11, activityName: 'Strength', startTimeLocal: '2026-12-03 18:00:00', duration: 3480, averageHR: 118.4, calories: 320, activityType: { typeKey: 'strength_training' } }
const walkA = { activityId: 12, activityName: 'Walk', startTimeLocal: '2026-12-03 07:10:00', duration: 1800, activityType: { typeKey: 'walking' } }
function withActivities(list: object[], fail = false) {
  const fetch = garmin().getMockImplementation()!
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (new URL(url).pathname.startsWith('/activitylist-service/')) return fail ? new Response('', { status: 503 }) : new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } })
    return fetch(url, init)
  }))
}
const done = { date: '2026-12-03', day: 'backArms' as const, entries: [] }
const stored = () => JSON.parse(localStorage.getItem('gymrat')!)

test('Get Garmin training: hidden when not connected', async () => {
  garmin()
  await progress(climberData({ sessions: [done] }))
  expect(screen.queryByRole('button', { name: 'Get Garmin training' })).toBeNull()
})

test('Get Garmin training attaches the one strength activity, and Remove clears it', async () => {
  withActivities([walkA, lift])
  connected({})
  const user = await progress(climberData({ sessions: [done] }))
  await user.click(screen.getByRole('button', { name: 'Get Garmin training' }))
  expect(await screen.findByText('Garmin training added: 58 min, 118 bpm, 320 kcal')).toBeTruthy()
  expect(stored().sessions[0].garmin).toEqual({ id: 11, minutes: 58, hr: 118, kcal: 320 })
  expect(screen.queryByRole('button', { name: 'Get Garmin training' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Remove' }))
  expect(stored().sessions[0].garmin).toBeUndefined()
  expect(screen.getByRole('button', { name: 'Get Garmin training' })).toBeTruthy()
})

test('Get Garmin training lists several, and None of these changes nothing', async () => {
  withActivities([walkA])
  connected({})
  const user = await progress(climberData({ sessions: [done] }))
  await user.click(screen.getByRole('button', { name: 'Get Garmin training' }))
  expect(await screen.findByText('Which of these was your workout?')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'None of these' }))
  expect(screen.queryByText('Which of these was your workout?')).toBeNull()
  expect(stored().sessions[0].garmin).toBeUndefined()
  await user.click(screen.getByRole('button', { name: 'Get Garmin training' }))
  await user.click(await screen.findByRole('button', { name: 'Walk, 07:10, 30 min' }))
  expect(stored().sessions[0].garmin).toEqual({ id: 12, minutes: 30 })
})

test('Get Garmin training: no activity says so; a failed call shows the error and changes nothing', async () => {
  withActivities([])
  connected({})
  const user = await progress(climberData({ sessions: [done] }))
  await user.click(screen.getByRole('button', { name: 'Get Garmin training' }))
  expect(await screen.findByText("No Garmin training that day. If the watch hasn't synced yet, try again later.")).toBeTruthy()
  cleanup()
  withActivities([], true)
  const again = await progress(climberData({ sessions: [done] }))
  await again.click(screen.getByRole('button', { name: 'Get Garmin training' }))
  expect((await screen.findAllByRole('alert')).some(a => /Could not reach Garmin/.test(a.textContent!))).toBe(true)
  expect(stored().sessions[0].garmin).toBeUndefined()
})

test('Get Garmin training is on the done screen of Today', async () => {
  withActivities([lift])
  connected({})
  const { user } = openApp(climberData({ sessions: [done] }))
  await user.click(screen.getByRole('button', { name: 'Get Garmin training' }))
  expect(await screen.findByText('Garmin training added: 58 min, 118 bpm, 320 kcal')).toBeTruthy()
  expect(stored().sessions[0].garmin.id).toBe(11)
})

test('Get Garmin training in Ukrainian', async () => {
  withActivities([lift])
  connected({})
  const { user } = openApp(climberData({ language: 'uk', sessions: [done] }))
  await user.click(screen.getByRole('button', { name: 'Взяти тренування з Garmin' }))
  expect(await screen.findByText('Тренування з Garmin додано: 58 хв, 118 уд/хв, 320 ккал')).toBeTruthy()
})

// Task 9: the easier-workout offer
const POOR_DAY = { sleepMin: 300, hrv: 40, hrvLow: 46, hrvHigh: 60, battery: 30 }
const offer = () => screen.queryByRole('button', { name: 'Make it easier' })
const sets = (n: number) => screen.queryAllByText(new RegExp(`^${n} ×`)).length
async function today(data = climberData()) {
  const { user } = openApp(data)
  return user
}

test('offer: shown on a poor day with the reasons in order, and only then', async () => {
  garmin(); connected({ '2026-12-03': POOR_DAY })
  await today()
  expect(screen.getByText('Short sleep, low HRV and low Body Battery. Take it easier today: one set fewer, same weights.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Keep as planned' })).toBeTruthy()
  cleanup(); connected({ '2026-12-03': { ...POOR_DAY, hrv: 50 } })
  await today()
  expect(screen.getByText(/^Short sleep and low Body Battery\. /)).toBeTruthy()
  cleanup(); connected({ '2026-12-03': { ...POOR_DAY, hrv: 50, battery: 60 } })
  await today()
  expect(offer()).toBeNull()
})

test('offer: not connected, or Garmin unreachable with no stored day, shows nothing', async () => {
  garmin()
  await today()
  expect(offer()).toBeNull()
  cleanup()
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
  connected({}, 'good', 0)
  await today()
  await new Promise(r => setTimeout(r, 0))
  expect(offer()).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(document.body.textContent).not.toMatch(/Could not reach Garmin/)
})

test('offer: gone after a tick, or after the workout is finished', async () => {
  garmin(); connected({ '2026-12-03': POOR_DAY })
  const user = await today()
  expect(offer()).toBeTruthy()
  await user.click(screen.getAllByRole('button', { name: /^Mark .* as done$/ })[0])
  expect(offer()).toBeNull()
  cleanup()
  await today(climberData({ sessions: [done] }))
  expect(offer()).toBeNull()
})

test('offer: either answer hides it, also after reopening the app', async () => {
  for (const name of ['Make it easier', 'Keep as planned']) {
    garmin(); localStorage.clear(); connected({ '2026-12-03': POOR_DAY })
    localStorage.setItem('gymrat', JSON.stringify(climberData()))
    const first = openApp()
    await first.user.click(screen.getByRole('button', { name }))
    expect(offer()).toBeNull()
    first.unmount()
    openApp()
    expect(offer()).toBeNull()
    cleanup()
  }
})

test('Make it easier cuts a set; Back to planned restores it', async () => {
  garmin(); connected({ '2026-12-03': POOR_DAY })
  const user = await today()
  const before = sets(3)
  expect(before).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'Make it easier' }))
  expect(screen.getByText('Easier today')).toBeTruthy()
  expect(sets(3)).toBeLessThan(before)
  expect(sets(2)).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'Back to planned' }))
  expect(sets(3)).toBe(before)
  expect(screen.queryByText('Easier today')).toBeNull()
})

test('the offer renders in Ukrainian', async () => {
  garmin(); connected({ '2026-12-03': POOR_DAY })
  await today(climberData({ language: 'uk' }))
  expect(screen.getByText(/^Короткий сон, низький HRV і низький заряд Body Battery\. /)).toBeTruthy()
})

// Task 5: day navigation
const week = () => within(screen.getByRole('group', { name: 'Week' }))
const title = (name: string | RegExp) => screen.getByRole('heading', { name })

test('week strip shows Monday to Sunday of the selected day', async () => {
  garmin(); connected({})
  await progress(climberData({ sessions: [{ date: '2026-12-01', day: 'chest', entries: [] }] }))
  const chips = week().getAllByRole('button')
  expect(chips).toHaveLength(7)
  expect(chips.map(c => c.textContent)).toEqual(['Mon30', 'Tue1', 'Wed2', 'Thu3', 'Fri4', 'Sat5', 'Sun6'])
  expect(week().getByRole('button', { name: /Thursday 3 December/ }).getAttribute('aria-pressed')).toBe('true')
  expect(week().getByRole('button', { name: /Monday 30 November/ }).getAttribute('aria-pressed')).toBe('false')
  expect(chips.map(c => (c as HTMLButtonElement).disabled)).toEqual([false, false, false, false, true, true, true])
  expect(week().getByRole('button', { name: 'Tuesday 1 December, gym day' }).querySelector('.gm-dot')).toBeTruthy()
  expect(week().getByRole('button', { name: 'Wednesday 2 December' })).toBeTruthy()
})

test('tapping a chip selects that day', async () => {
  garmin(); connected({})
  const user = await progress()
  await user.click(week().getByRole('button', { name: /Tuesday 1 December/ }))
  expect(title('Tuesday 1 December')).toBeTruthy()
  expect(week().getByRole('button', { name: /Tuesday 1 December/ }).getAttribute('aria-pressed')).toBe('true')
})

test('previous and next day buttons move one day and stop at today', async () => {
  garmin(); connected({})
  const user = await progress()
  const next = screen.getByRole('button', { name: 'Next day' }) as HTMLButtonElement
  expect(next.disabled).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(title('Wednesday 2 December')).toBeTruthy()
  await user.click(next)
  expect(title('Thursday 3 December')).toBeTruthy()
  expect(next.disabled).toBe(true)
})

test('previous day from the 1st opens the previous month', async () => {
  const fetch = garmin(); connected({})
  const user = await progress()
  await user.click(week().getByRole('button', { name: /Tuesday 1 December/ }))
  await user.click(screen.getByRole('button', { name: 'Previous day' }))
  expect(title('Monday 30 November')).toBeTruthy()
  expect(screen.getByText('November 2026')).toBeTruthy()
  expect(week().getByRole('button', { name: /Monday 30 November/ }).getAttribute('aria-pressed')).toBe('true')
  await waitFor(() => expect(fetch.mock.calls.filter(([u]) => String(u).includes('/hrv-service/hrv/daily/2026-11-01/2026-11-30')).length).toBe(1))
})

test('Today button shows only away from today and returns to today', async () => {
  garmin(); connected({})
  const user = await progress()
  const panel = () => within(title(/ \d+ December/).closest('.box') as HTMLElement) // the tab bar has its own Today
  expect(panel().queryByRole('button', { name: 'Today' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Previous day' }))
  await user.click(panel().getByRole('button', { name: 'Today' }))
  expect(title('Thursday 3 December')).toBeTruthy()
  expect(panel().queryByRole('button', { name: 'Today' })).toBeNull()
})

test('day navigation renders in Ukrainian', async () => {
  garmin(); connected({})
  const { user } = openApp(climberData({ language: 'uk' }))
  await user.click(screen.getByRole('button', { name: 'Прогрес' }))
  expect(screen.getByRole('group', { name: 'Тиждень' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Наступний день' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Попередній день' }))
  expect(screen.getAllByRole('button', { name: 'Сьогодні' })).toHaveLength(2) // tab bar and panel
})

test('swiping the strip moves a week, clamped to today; a plain tap still picks the chip', async () => {
  garmin(); connected({})
  await progress()
  const strip = screen.getByRole('group', { name: 'Week' })
  const swipe = (from: number, to: number, on: Element = strip) => { fireEvent.pointerDown(on, { clientX: from }); fireEvent.pointerUp(on, { clientX: to }) }
  swipe(200, 140) // left: forward a week, clamped to today
  expect(title('Thursday 3 December')).toBeTruthy()
  swipe(140, 200) // right: back a week
  expect(title('Thursday 26 November')).toBeTruthy()
  swipe(200, 140)
  expect(title('Thursday 3 December')).toBeTruthy()
  fireEvent.pointerUp(strip, { clientX: 0 }) // stray pointerup without a pointerdown
  expect(title('Thursday 3 December')).toBeTruthy()
  const chip = within(strip).getByRole('button', { name: /Tuesday 1 December/ })
  swipe(150, 200, chip) // a swipe that ends on a chip: its click must not pick the chip
  fireEvent.click(chip)
  expect(title('Thursday 26 November')).toBeTruthy()
  swipe(100, 110) // too short: a tap
  fireEvent.click(within(strip).getByRole('button', { name: /Wednesday 25 November/ }))
  expect(title('Wednesday 25 November')).toBeTruthy()
})
