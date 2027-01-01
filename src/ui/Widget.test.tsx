import { screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { GARMIN_KEY } from '../core/garmin'
import type { Data } from '../core/types'
import { WIDGET_KEY, type WidgetPlan, type WidgetResult } from '../core/widget'
import { clearData } from '../store'
import { D, gymDayData, openApp, stored, useCleanApp } from './testing'

useCleanApp()
let opened: string[] = []
beforeEach(() => {
  opened = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { opened.push(this.href) })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })))
})

async function setup(more: Partial<Data> = {}) {
  const { user } = openApp(gymDayData(more))
  const uk = more.language === 'uk'
  await user.click(screen.getByRole('button', { name: uk ? 'Профіль' : 'Me' }))
  await user.click(screen.getByRole('button', { name: new RegExp(uk ? '^Віджет' : '^Widget') }))
  return user
}
const clipboard = () => navigator.clipboard.readText()

/** What the widget copies after the first exercise of the plan it got. */
function firstDone(plan: WidgetPlan, more: Partial<WidgetResult> = {}) {
  const [w] = plan.workouts
  return JSON.stringify({ gymRatResult: 1, date: D, day: w.day, items: [{ id: w.items[0].id, feedback: 'good', sets: w.items[0].sets.map(([amount, weight]) => ({ amount, weight, done: true })) }], ...more })
}

test('sends the plan, takes the workout back, and undo removes it again', async () => {
  const user = await setup()
  const before = stored()
  await user.click(screen.getByRole('button', { name: 'Update widget' }))
  expect(opened).toEqual(['scriptable:///run/Gym%20Rat?do=plan'])
  const plan = JSON.parse(await clipboard()) as WidgetPlan
  expect(plan.exercises['bench-press']).toMatchObject({ name: 'Bench press', muscles: 'Chest, also triceps, shoulders' })
  expect(stored()).toEqual(before)

  await navigator.clipboard.writeText(firstDone(plan))
  await user.click(screen.getByRole('button', { name: 'Paste workout' }))
  const preview = within(await screen.findByRole('region', { name: 'Workout from the widget' }))
  expect(preview.getByText('Bench press')).toBeTruthy()
  expect(preview.getByText(/^\d × 6 reps, [\d.]+ kg$/)).toBeTruthy()
  expect(stored()).toEqual(before)
  await user.click(preview.getByRole('button', { name: 'Save workout' }))
  expect(stored().sessions).toMatchObject([{ date: D, entries: [{ id: 'bench-press', feedback: 'good' }] }])

  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(stored().sessions).toEqual([])
  expect(stored().targets).toEqual(before.targets)
})

test('a second paste of the same workout is refused', async () => {
  const user = await setup()
  await user.click(screen.getByRole('button', { name: 'Update widget' }))
  await navigator.clipboard.writeText(firstDone(JSON.parse(await clipboard())))
  await user.click(screen.getByRole('button', { name: 'Paste workout' }))
  await user.click(await screen.findByRole('button', { name: 'Save workout' }))
  await user.click(screen.getByRole('button', { name: 'Paste workout' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/already saved/)
  expect(screen.queryByRole('button', { name: 'Save workout' })).toBeNull()
})

test('a phone that does not let the app read gets a field; wrong text is explained', async () => {
  const user = await setup()
  vi.spyOn(navigator.clipboard, 'readText').mockRejectedValue(new DOMException('no', 'NotAllowedError'))
  await user.click(screen.getByRole('button', { name: 'Paste workout' }))
  await user.type(screen.getByRole('textbox', { name: 'Workout from the widget' }), 'milk')
  await user.click(screen.getByRole('button', { name: 'Show the workout' }))
  expect((await screen.findByRole('alert')).textContent).toMatch(/no workout here/)
})

test('Today has the buttons only for someone who uses the widget, and a reset forgets that', async () => {
  const user = await setup()
  await user.click(screen.getByRole('button', { name: 'Today' }))
  expect(screen.queryByRole('button', { name: 'Paste workout' })).toBeNull()
  localStorage.setItem(WIDGET_KEY, '1')
  await user.click(screen.getByRole('button', { name: 'Today' }))
  expect(screen.getByRole('button', { name: 'Paste workout' })).toBeTruthy()
  clearData()
  expect(localStorage.getItem(WIDGET_KEY)).toBeNull()
})

test('warns when ticks in the app would be replaced', async () => {
  const user = await setup()
  await user.click(screen.getByRole('button', { name: 'Update widget' }))
  const copied = firstDone(JSON.parse(await clipboard()))
  await user.click(screen.getByRole('button', { name: 'Today' }))
  await user.click(screen.getAllByRole('button', { name: /^Mark .+ as done$/ })[1])
  await navigator.clipboard.writeText(copied)
  await user.click(screen.getByRole('button', { name: 'Paste workout' }))
  expect(await screen.findByText(/it replaces them/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(stored().draft).not.toBeNull()
})

test('copies the whole script, and the Garmin key only on its own button', async () => {
  localStorage.setItem(GARMIN_KEY, JSON.stringify({ key: 'secret-key', days: {} }))
  const user = await setup()
  await user.click(await screen.findByRole('button', { name: 'Copy the script' }))
  const script = await clipboard()
  expect(script).toMatch(/^\/\/ Gym Rat widget/)
  expect(script.trimEnd()).toMatch(/Script\.complete\(\)$/)
  expect(script).not.toContain('secret-key')
  await user.click(screen.getByRole('button', { name: 'Update widget' }))
  expect(await clipboard()).not.toContain('secret-key')
  await user.click(screen.getByRole('button', { name: 'Copy my Garmin key' }))
  expect(await clipboard()).toBe('secret-key')
})

test('in Ukrainian', async () => {
  const user = await setup({ language: 'uk' })
  await user.click(screen.getByRole('button', { name: 'Оновити віджет' }))
  const plan = JSON.parse(await clipboard()) as WidgetPlan
  expect(plan).toMatchObject({ language: 'uk', exercises: { 'bench-press': { name: 'Жим штанги лежачи' } } })
  await navigator.clipboard.writeText(firstDone(plan))
  await user.click(screen.getByRole('button', { name: 'Вставити тренування' }))
  expect((await screen.findByRole('region', { name: 'Тренування з віджета' })).textContent).toMatch(/Жим штанги лежачи.* кг.*Добре/)
})
