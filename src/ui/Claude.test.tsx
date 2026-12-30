import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { GARMIN_KEY } from '../core/garmin'
import { dayOn } from '../core/schedule'
import type { Data } from '../core/types'
import { previewWorkout } from '../core/view'
import { climberData, D, openApp, stored, useCleanApp } from './testing'

useCleanApp()
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const sessions: Data['sessions'] = [
  { date: '2026-10-20', day: 'chest', entries: [{ id: 'bench-press', sets: 3, reps: 6, value: 30, feedback: 'good' }] },
  { date: '2026-11-26', day: 'chest', entries: [{ id: 'bench-press', sets: 3, reps: 6, value: 42.5, feedback: 'hard' }] },
  { date: '2026-12-01', day: 'backArms', entries: [{ id: 'seated-row', sets: 3, reps: 8, value: 40 }], garmin: { id: 1, minutes: 58, hr: 118, kcal: 320 } },
]
const activity = (activityId: number, activityName: string, typeKey: string, more = {}) => ({
  activityId, activityName, startTimeLocal: '2026-12-02 19:00:00', duration: 5400, averageHR: 121, calories: 540, activityType: { typeKey, parentTypeId: 0 }, ...more,
})
const FOUND = [activity(1, 'Gym session', 'strength_training'), activity(2, 'Evening wall', 'bouldering', { activityTrainingLoad: 84.6 })]

/** Garmin through the proxy: `found` answers the activity search, null means it cannot be reached. */
function garmin(found: object[] | null = FOUND) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = new URL(url).pathname
    if (path.endsWith('/token')) return new Response('a.b.c')
    if (path.startsWith('/activitylist-service/')) return found ? new Response(JSON.stringify(found)) : new Response('', { status: 502 })
    return new Response(path.startsWith('/hrv-service/') ? null : '[]', { status: path.startsWith('/hrv-service/') ? 204 : 200 })
  }))
  localStorage.setItem(GARMIN_KEY, JSON.stringify({
    key: 'secret-key', fetched: Date.now(),
    days: { [D]: { sleepMin: 336, hrv: 41, hrvLow: 46, hrvHigh: 60, battery: 52, restingHr: 58 }, '2026-12-01': { restingHr: 55 } },
  }))
}
async function progress(more: Partial<Data> = {}) {
  const { user } = openApp(climberData({ sessions, ...more }))
  await user.click(screen.getByRole('button', { name: more.language === 'uk' ? 'Прогрес' : 'Progress' }))
  return user
}
async function copied(user: Awaited<ReturnType<typeof progress>>, name = 'Copy for Claude') {
  await user.click(await screen.findByRole('button', { name }))
  return navigator.clipboard.readText()
}

test('without Garmin nothing about Claude is shown and nothing is fetched', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await progress()
  expect(document.body.textContent).not.toMatch(/Claude/)
  expect(fetch).not.toHaveBeenCalled()
})

test('copies workouts, Garmin days, other recordings and the next workout', async () => {
  garmin()
  const user = await progress()
  const text = await copied(user)
  expect(screen.getByRole('status').textContent).toBe('Copied. Paste it into Claude.')
  expect(text).toContain('Today: Thursday 3 December\nABOUT ME\nAge ')
  expect(text).toContain('- 26 Nov, Chest\n  - Bench press: 3 × 6 reps, 42.5 kg. Hard')
  expect(text).toContain('- 1 Dec, Back & arms (58 min, 118 bpm, 320 kcal)\n  - Seated row: 3 × 8 reps, 40 kg')
  expect(text.indexOf('- 1 Dec, Back')).toBeLessThan(text.indexOf('- 26 Nov, Chest')) // newest first
  expect(text).not.toContain('20 Oct') // over four weeks ago
  expect(text).toContain('- 3 Dec: Sleep 5.6 h; HRV 41 ms (usual 46–60); Body Battery, highest 52; Resting heart rate 58 bpm')
  expect(text).toContain('- 2 Dec: No data')
  expect(text).toContain('- 1 Dec: Resting heart rate 55 bpm')
  expect(text).toContain('- 2 Dec, Evening wall (bouldering): 90 min, 121 bpm, 540 kcal, training load 85')
  expect(text).toContain('- Saturday 5 December: Climbing')
  expect(text.split('NEXT WORKOUT')[1]).toMatch(/^, Friday 4 December: .+\n- .+: \d × /)
})

/** Sets per exercise under NEXT WORKOUT. */
const nextSets = (text: string) => [...text.split('NEXT WORKOUT')[1].matchAll(/^- .+?: (\d+) × /gm)].map(m => +m[1])

test('the next workout is worked out for its own day: Friday is lighter because of climbing on Saturday', async () => {
  garmin()
  const text = await copied(await progress())
  const friday = previewWorkout(stored(), dayOn(stored(), '2026-12-04', D)!, '2026-12-04', D)
  expect(friday.lighter).toContain('pull')
  expect(nextSets(text)).toEqual(friday.items.map(i => i.sets))
  expect(text).toContain('climbing is the next day')
})

test('after Friday is done, the next workout is Tuesday, with no mention of climbing the day after', async () => {
  vi.setSystemTime(new Date(2026, 11, 4, 20))
  garmin()
  const text = await copied(await progress({ sessions: [...sessions, { date: '2026-12-04', day: 'chest', entries: [] }] }))
  expect(text).toContain('NEXT WORKOUT, Tuesday 8 December: ')
  expect(text).not.toContain('climbing is the next day')
})

test('the button stays off until the last 14 days have arrived', async () => {
  garmin()
  const answer = vi.mocked(fetch).getMockImplementation()!
  let arrive = () => {}
  const held = new Promise<void>(r => { arrive = r })
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (!String(url).includes('/sleep-service/')) return answer(url, init)
    await held
    return new Response(JSON.stringify([{ calendarDate: D, sleepTimeSeconds: 25200 }]))
  })
  const user = await progress()
  await new Promise(r => setTimeout(r, 50)) // the activity search has answered by now
  expect((screen.getByRole('button', { name: /Getting your Garmin/ }) as HTMLButtonElement).disabled).toBe(true)
  arrive()
  expect(await copied(user)).toContain('- 3 Dec: Sleep 7 h')
  expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes('startDate=2026-11-20&endDate=2026-12-03'))).toBe(true)
})

test('numbers that could not be refreshed are said to be old', async () => {
  garmin()
  const answer = vi.mocked(fetch).getMockImplementation()!
  vi.mocked(fetch).mockImplementation(async (url, init) => (String(url).includes('/sleep-service/') ? new Response('', { status: 502 }) : answer(url, init)))
  expect(await copied(await progress())).toContain('GARMIN, LAST 14 DAYS\nCould not reach Garmin.')
})

test('the key, the birthday and recordings already attached to a workout stay out', async () => {
  garmin()
  const user = await progress()
  const before = stored()
  const text = await copied(user)
  expect(text).not.toContain('secret-key')
  expect(text).not.toContain(stored().profile!.birthday)
  expect(text).not.toContain('Gym session')
  expect(stored()).toEqual(before)
})

test('the button waits for Garmin; a failed search is said, not shown as no recordings', async () => {
  garmin(null)
  const user = await progress()
  await waitFor(() => expect((screen.getByRole('button', { name: 'Copy for Claude' }) as HTMLButtonElement).disabled).toBe(false))
  expect(await copied(user)).toContain('Could not be loaded')
})

test('a phone that refuses to copy gets the text to select', async () => {
  garmin()
  const user = await progress()
  const button = await screen.findByRole('button', { name: 'Copy for Claude' })
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('no', 'NotAllowedError'))
  await user.click(button)
  const box = await screen.findByRole('textbox', { name: /did not allow copying/ }) as HTMLTextAreaElement
  expect(box.value).toContain('NEXT WORKOUT')
  await user.click(box)
  expect(box.selectionEnd - box.selectionStart).toBe(box.value.length)
  expect(screen.queryByRole('status')).toBeNull()
})

test('works before the first workout', async () => {
  garmin([])
  const user = await progress({ sessions: [] })
  expect(await copied(user)).toMatch(/WORKOUTS, LAST 4 WEEKS\nNone/)
})

test('in Ukrainian', async () => {
  garmin()
  const user = await progress({ language: 'uk' })
  const text = await copied(user, 'Скопіювати для Claude')
  expect(text).toContain('НАСТУПНЕ ТРЕНУВАННЯ')
  expect(text).toContain('Сон 5,6 год')
  expect(text).not.toMatch(/undefined|NaN|\[object/)
})

test('an easy workout is named, so its weights do not read as lost strength', async () => {
  garmin()
  const user = await progress({ sessions: sessions.map((s, i) => (i === 2 ? { ...s, light: true } : s)) })
  const text = await copied(user)
  expect(text.match(/Easy workout by choice/g)).toHaveLength(1)
  expect(text).toMatch(/1 Dec, .*Easy workout by choice: .* \(58 min/)
})
