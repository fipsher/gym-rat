import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { GARMIN_KEY } from '../core/garmin'
import { GPT_KEY } from '../core/gpt'
import type { Data } from '../core/types'
import { backupFile } from '../store'
import { D, gymDayData, openApp, stored, useCleanApp } from './testing'

useCleanApp()
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const ANSWER = { gymRat: 1, after: 0, note: 'Sleep more.', easier: false, changes: [
  { day: 'fullA', exercise: 'bench-press', swapFor: null, sets: 4, weight: null, reps: null, seconds: null, why: 'Chest is behind.' },
] }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const completed = (advice: unknown = ANSWER) => json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(advice) }] }] })

/** OpenAI as `reply` answers; Garmin cannot be reached. */
function openai(reply: (init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    if (!url.startsWith('https://api.openai.com/')) return new Response('', { status: 502 })
    calls.push({ url, init })
    return reply(init)
  }))
  return calls
}
async function progress(more: Partial<Data> = {}) {
  localStorage.setItem(GPT_KEY, JSON.stringify({ key: 'sk-secret' }))
  const { user } = openApp(gymDayData(more))
  await user.click(screen.getByRole('button', { name: more.language === 'uk' ? 'Прогрес' : 'Progress' }))
  return user
}

test('asks GPT without Garmin, shows its changes, applies and undoes them', async () => {
  const calls = openai(() => completed())
  const user = await progress()
  expect(screen.queryByRole('button', { name: /Claude/ })).toBeNull()
  expect(calls).toHaveLength(0) // nothing before the tap
  const before = stored()
  await user.click(screen.getByRole('button', { name: 'Ask GPT' }))
  const box = within(await screen.findByRole('region', { name: 'GPT’s changes' }))
  expect(box.getByText('Sleep more.')).toBeTruthy()
  expect(stored()).toEqual(before)

  expect(calls[0].url).toBe('https://api.openai.com/v1/responses')
  expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer sk-secret')
  const { input } = JSON.parse(String(calls[0].init.body)) as { input: string }
  expect(input).toContain('MY PLAN')
  expect(input).not.toMatch(/GARMIN|sk-secret|undefined/)
  expect(input).not.toContain(before.profile!.birthday)

  await user.click(box.getByRole('button', { name: 'Apply to my plan' }))
  expect(stored().plan!.days[0].items.find(i => i.id === 'bench-press')!.sets).toBe(4)
  await user.click(screen.getByRole('button', { name: 'Undo these changes' }))
  expect(stored()).toEqual(before)
})

test('with Garmin too, both ways are there and GPT gets the Garmin numbers', async () => {
  const calls = openai(() => completed())
  localStorage.setItem(GARMIN_KEY, JSON.stringify({ key: 'k', fetched: Date.now(), days: { [D]: { sleepMin: 336 } } }))
  const user = await progress()
  expect(await screen.findByRole('button', { name: 'Copy for Claude' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Paste Claude’s answer' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Ask GPT' }))
  await screen.findByRole('region', { name: 'GPT’s changes' })
  expect(String(calls[0].init.body)).toContain('Sleep 5.6 h')
})

test.each([
  [json({ error: { code: 'credit_balance_exhausted', type: 'insufficient_quota' } }, 429), /no API credits left/],
  [json({}, 401), /does not accept this key/],
  [json({}, 403), /did not allow this request/],
  [json({ status: 'incomplete', output: [] }), /did not give an answer/],
  [completed({ gymRat: 1, changes: 'none' }), /did not give an answer/],
])('says what went wrong, and lets the owner try again (%#)', async (response, message) => {
  openai(() => response)
  const user = await progress()
  const before = stored()
  await user.click(screen.getByRole('button', { name: 'Ask GPT' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(message)
  expect(screen.getByRole('button', { name: 'Ask GPT' })).toBeTruthy()
  expect(stored()).toEqual(before)
})

test.each([[401, /does not accept this key/], [404, /did not allow this request/], [200, /usual cause is no API credits/]])(
  'a refusal the browser may not read is explained by a look-up (%i)', async (status, message) => {
    openai(init => { if (init.method === 'POST') throw new TypeError('Failed to fetch'); return json({}, status) })
    const user = await progress()
    await user.click(screen.getByRole('button', { name: 'Ask GPT' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(message)
  })

test('offline is said, and a cancelled question shows nothing', async () => {
  openai(() => { throw new TypeError('Failed to fetch') })
  const user = await progress()
  await user.click(screen.getByRole('button', { name: 'Ask GPT' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/No answer from OpenAI/)

  const calls = openai(init => new Promise((_, fail) => { init.signal!.addEventListener('abort', () => fail(new Error('aborted'))) }))
  await user.click(screen.getByRole('button', { name: 'Ask GPT' }))
  expect(screen.getByRole('status').textContent).toMatch(/Keep the app open/)
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(calls[0].init.signal!.aborted).toBe(true)
  expect(screen.getByRole('button', { name: 'Ask GPT' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('connects with a key in Me, refuses a wrong one, disconnects, and keeps the key out of backups', async () => {
  const calls = openai(init => json({}, (init.headers as Record<string, string>).Authorization === 'Bearer good' ? 200 : 401))
  vi.stubGlobal('confirm', () => true)
  const { user } = openApp(gymDayData())
  await user.click(screen.getByRole('button', { name: 'Me' }))
  await user.click(screen.getByRole('button', { name: /^GPT/ }))
  await user.type(screen.getByLabelText('OpenAI key'), 'bad')
  await user.click(screen.getByRole('button', { name: 'Connect' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/does not accept this key/)
  expect(localStorage.getItem(GPT_KEY)).toBeNull()

  await user.clear(screen.getByLabelText('OpenAI key'))
  await user.type(screen.getByLabelText('OpenAI key'), ' good ')
  await user.click(screen.getByRole('button', { name: 'Connect' }))
  expect(await screen.findByText(/^Connected/)).toBeTruthy()
  expect(JSON.parse(localStorage.getItem(GPT_KEY)!)).toEqual({ key: 'good' })
  expect(calls.every(c => c.init.method === 'GET')).toBe(true) // checking costs nothing
  expect(await backupFile(stored(), D).text()).not.toContain('good"')

  await user.click(screen.getByRole('button', { name: 'Disconnect' }))
  await waitFor(() => expect(localStorage.getItem(GPT_KEY)).toBeNull())
  expect(screen.getByLabelText('OpenAI key')).toBeTruthy()
})

test('a full reset removes the key', async () => {
  openai(() => completed())
  vi.stubGlobal('confirm', () => true)
  const user = await progress()
  await user.click(screen.getByRole('button', { name: 'Me' }))
  await user.click(screen.getByRole('button', { name: 'Full reset' }))
  expect(localStorage.getItem(GPT_KEY)).toBeNull()
})

test('in Ukrainian', async () => {
  openai(() => completed({ ...ANSWER, changes: [] }))
  const user = await progress({ language: 'uk' })
  await user.click(screen.getByRole('button', { name: 'Запитати GPT' }))
  expect(await screen.findByText('GPT не пропонує змін. Продовжуйте за планом.')).toBeTruthy()
})
