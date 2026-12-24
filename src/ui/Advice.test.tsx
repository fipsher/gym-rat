import { screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { GARMIN_KEY } from '../core/garmin'
import type { Data } from '../core/types'
import { D, gymDayData, openApp, stored, useCleanApp } from './testing'

useCleanApp()
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const BENCH = 'bench-press'
const ANSWER = {
  gymRat: 1, after: 0, note: 'You recover well. Focus on sleep.', easier: true,
  changes: [
    { day: 'fullA', exercise: BENCH, sets: 4, why: 'Chest is behind.' },
    { day: 'fullA', exercise: 'squat', swapFor: 'leg-press', why: 'Easier to load.' },
    { day: 'fullA', exercise: BENCH, weight: 200 },
  ],
}
const reply = (more: object = {}) => `Sure!\n\`\`\`json\n${JSON.stringify({ ...ANSWER, ...more }, null, 2)}\n\`\`\``

async function open(more: Partial<Data> = {}) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
  localStorage.setItem(GARMIN_KEY, JSON.stringify({ key: 'k', fetched: Date.now(), days: { [D]: { sleepMin: 400 } } }))
  const { user } = openApp(gymDayData(more))
  await user.click(screen.getByRole('button', { name: more.language === 'uk' ? 'Прогрес' : 'Progress' }))
  return user
}
type User = Awaited<ReturnType<typeof open>>
async function paste(user: User, text: string) {
  await user.click(screen.getByRole('button', { name: 'Paste Claude’s answer' }))
  await user.click(await screen.findByRole('textbox', { name: 'Claude’s answer' }))
  await user.paste(text)
  await user.click(screen.getByRole('button', { name: 'Show the changes' }))
}
const day = (d: Data) => d.plan!.days[0].items.map(i => i.id)

test('shows the changes, makes the ticked ones, and takes them back', async () => {
  const user = await open()
  const before = stored()
  await paste(user, reply())
  const box = within(screen.getByRole('region', { name: 'Claude’s changes' }))
  expect(box.getByText('You recover well. Focus on sleep.')).toBeTruthy()
  expect(box.getByText('Chest is behind.')).toBeTruthy()
  expect(box.getByText('Too big a jump from your plan.')).toBeTruthy()
  expect(stored()).toEqual(before) // nothing changes before Apply
  await user.click(box.getByRole('checkbox', { name: /Squat → Leg press/ }))
  await user.click(box.getByRole('button', { name: 'Apply to my plan' }))
  expect(screen.getByRole('status').textContent).toMatch(/Your plan is updated/)
  expect(day(stored())).toEqual(day(before))
  expect(stored().plan!.days[0].items.find(i => i.id === BENCH)!.sets).toBe(4)
  expect(stored().easierNext).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Undo these changes' }))
  expect(stored()).toEqual(before)
})

test('a copied answer is read without pasting', async () => {
  const user = await open()
  await navigator.clipboard.writeText(reply())
  await user.click(screen.getByRole('button', { name: 'Paste Claude’s answer' }))
  expect(await screen.findByRole('region', { name: 'Claude’s changes' })).toBeTruthy()
})

test('the summary itself is no answer, and a wrong text can be corrected', async () => {
  const user = await open()
  await user.click(await screen.findByRole('button', { name: 'Copy for Claude' }))
  const summary = await navigator.clipboard.readText()
  expect(summary).toContain('"after": 0')
  expect(summary).toMatch(/MY PLAN.*\n- "fullA": .*\n {2}- "bench-press": Bench press, 3 × 6 reps, .* kg; takes sets 1–5, weight, reps 6–8/)
  await paste(user, 'Have a rest day.')
  expect(screen.getByText(/no answer for Gym Rat/)).toBeTruthy()
  await user.clear(screen.getByRole('textbox', { name: 'Claude’s answer' }))
  await user.click(screen.getByRole('textbox', { name: 'Claude’s answer' }))
  await user.paste(summary)
  await user.click(screen.getByRole('button', { name: 'Show the changes' }))
  expect(screen.getByText(/no answer for Gym Rat/)).toBeTruthy()
})

test('waits for a workout in progress and warns about an old summary', async () => {
  const user = await open()
  await user.click(screen.getByRole('button', { name: 'Today' }))
  await user.click(screen.getAllByRole('button', { name: /^Mark .+ as done$/ })[0])
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await paste(user, reply({ after: 5 }))
  expect(screen.getByText(/You have a workout in progress/)).toBeTruthy()
  expect(screen.getByText(/Your workouts have changed since/)).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Apply to my plan' }) as HTMLButtonElement).disabled).toBe(true)
})

test('no changes, and in Ukrainian', async () => {
  const user = await open({ language: 'uk' })
  await navigator.clipboard.writeText(reply({ easier: false, changes: [] }))
  await user.click(screen.getByRole('button', { name: 'Вставити відповідь Claude' }))
  expect(await screen.findByText('Claude не пропонує змін. Продовжуйте за планом.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Застосувати до плану' })).toBeNull()
})
