import { screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { activitiesOn } from '../core/schedule'
import type { Data } from '../core/types'
import { climberData, D, openApp, stored, useCleanApp } from './testing'

useCleanApp()

const press = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }))
async function calendar(more: Partial<Data> = {}) {
  const app = openApp(climberData(more))
  await press(app.user, 'Calendar')
  return app.user
}
const doneOnDec1 = { sessions: [{ date: '2026-12-01', day: 'A' as const, entries: [{ id: 'squat', sets: 2, reps: 6, value: 42.5 }] }] }

test('months move with the arrows, Today returns, weeks start on Monday', async () => {
  const user = await calendar()
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy()
  expect(document.querySelector('.weekdays')!.textContent).toMatch(/^Mon/)
  expect(document.querySelectorAll('.month .blank')).toHaveLength(1) // 1 December 2026 is a Tuesday
  await press(user, 'Next month')
  expect(screen.getByRole('heading', { name: 'January 2027' })).toBeTruthy()
  await press(user, 'Previous month'); await press(user, 'Previous month')
  expect(screen.getByRole('heading', { name: 'November 2026' })).toBeTruthy()
  await user.click(screen.getAllByRole('button', { name: 'Today' })[0])
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy()
})

test('day names say what is planned; a gym day shows its theme, the lighter note and the exercises', async () => {
  const user = await calendar({ sessions: [{ date: '2026-12-01', day: 'fullA', entries: [] }] })
  await press(user, 'Friday 4 December: Gym')
  expect(screen.getByText('Gym: Full body — back & biceps')).toBeTruthy()
  expect(screen.getByText(/Fewer pulling and grip sets/)).toBeTruthy()
  await press(user, 'Show exercises')
  expect(screen.getByText('Seated row')).toBeTruthy()
  expect(screen.getAllByText(/^1 × 8 reps, 37.5 kg$/)).toHaveLength(1)
})

test('move: past and gym days are refused and keep move mode, a free day works', async () => {
  const user = await calendar()
  await press(user, /^Friday 4 December/); await press(user, 'Move')
  await press(user, /^Tuesday 1 December/)
  expect(screen.getByText('Pick today or a later day.')).toBeTruthy()
  await press(user, /^Tuesday 8 December/)
  expect(screen.getByText(/already a gym day/)).toBeTruthy()
  expect(screen.getByText(/Moving “Full body — legs & chest”/)).toBeTruthy()
  await press(user, /^Monday 7 December/)
  expect(screen.getByText(/Moved to Monday 7 December/)).toBeTruthy()
  expect([activitiesOn(stored(), '2026-12-04'), activitiesOn(stored(), '2026-12-07')]).toEqual([[], ['gym']])
})

test('skip names the day the workout moves to; gym can be added', async () => {
  const user = await calendar()
  await press(user, /^Friday 4 December/); await press(user, 'Skip')
  expect(screen.getByText(/“Full body — legs & chest” moves to Tuesday 8 December/)).toBeTruthy()
  await press(user, '+ Add gym')
  expect(screen.getByText(/Gym added. “Full body — legs & chest”/)).toBeTruthy()
})

test('climbing toggles on any day, also in the past', async () => {
  const user = await calendar()
  await press(user, /^Wednesday 2 December/); await press(user, 'Climbing')
  expect(stored().days['2026-12-02']).toEqual(['climbing'])
  await press(user, 'Climbing')
  expect(stored().days['2026-12-02']).toEqual([])
})

test('a past planned day is missed, without Move or Add gym', async () => {
  const user = await calendar()
  await press(user, 'Tuesday 1 December: Gym, missed')
  for (const name of ['Move', 'Skip', '+ Add gym']) expect(screen.queryByRole('button', { name })).toBeNull()
})

test('a completed day lists what was done', async () => {
  const user = await calendar(doneOnDec1)
  await press(user, 'Tuesday 1 December: Gym, done')
  expect(screen.getByText('2 × 6 reps, 42.5 kg')).toBeTruthy()
  expect(screen.getByText('Gym: Workout A')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Move' })).toBeNull()
})

test('the usual week changes from next Monday, with a warning before saving', async () => {
  const user = await calendar(doneOnDec1)
  await press(user, 'Change my usual week')
  expect(screen.getByText(/This replaces planned days/)).toBeTruthy()
  await press(user, 'Gym Tue'); await press(user, 'Gym Wed'); await press(user, 'Next Monday'); await press(user, 'Save new week')
  expect(screen.getByText(/Your new week starts on Monday 7 December/)).toBeTruthy()
  expect(screen.queryByText(/You now have/)).toBeNull()
  expect(activitiesOn(stored(), '2026-12-04')).toEqual(['gym'])
  expect(activitiesOn(stored(), '2026-12-09')).toEqual(['gym'])
  expect(activitiesOn(stored(), '2026-12-08')).toEqual([])
  expect(stored().sessions).toHaveLength(1)
})

test('the gym line comes last, right above its exercises', async () => {
  const { user } = openApp(climberData({
    weeks: [{ from: '2026-11-02', days: { gym: [], climbing: [], dance: [3], sport: [] } }],
    sessions: [{ date: D, day: 'A', entries: [{ id: 'squat', sets: 3, reps: 6, value: 40 }] }],
  }))
  await user.click(screen.getByRole('button', { name: 'Calendar' }))
  const text = document.querySelector('main')!.textContent!
  const at = text.indexOf('Gym: Workout A')
  expect(text.slice(0, at)).toMatch(/Dance$/)
  expect(text.slice(at)).toMatch(/^Gym: Workout A✓ doneSquat/)
})

test('a third gym day shows the new training days before saving, and says so afterwards', async () => {
  const user = await calendar()
  await press(user, 'Change my usual week')
  expect(screen.getByText('Full body — legs & chest · Full body — back & biceps')).toBeTruthy()
  await press(user, 'Gym Wed')
  expect(screen.getByText('Chest & shoulders · Legs & core · Back & grip')).toBeTruthy()
  expect(stored().plan!.days).toHaveLength(2)
  await press(user, 'Save new week')
  expect(screen.getByText(/You now have 3 training days: Chest & shoulders · Legs & core · Back & grip\./)).toBeTruthy()
  expect(stored().plan!.days).toHaveLength(3)
})

test('the calendar names the workout in progress today', async () => {
  const { user } = openApp(climberData({ days: { [D]: ['gym'] } }))
  await press(user, 'Mark Bench press as done')
  await press(user, 'Me'); await press(user, /Goals and style/)
  await press(user, 'Upper body'); await press(user, 'Climbing'); await press(user, 'Glutes'); await press(user, 'Save')
  await press(user, 'Calendar')
  expect(screen.getByText('Gym: Full body — legs & chest')).toBeTruthy()
})

test('a finished day keeps the name it had, also when the grip work was left out', async () => {
  const user = await calendar({ sessions: [{ date: '2026-12-01', day: 'fullB', entries: [{ id: 'squat', sets: 3, reps: 6, value: 40 }] }] })
  await press(user, 'Tuesday 1 December: Gym, done')
  expect(screen.getByText('Gym: Full body — back & biceps')).toBeTruthy()
})

test('an upcoming gym day says what it trains, a day without gym does not', async () => {
  const user = await calendar()
  await press(user, /^Friday 4 December/)
  expect(screen.getByText(/^Mostly: .*glutes/)).toBeTruthy()
  await press(user, /^Saturday 5 December/)
  expect(screen.queryByText(/^Mostly/)).toBeNull()
})

test('log a missed workout, add a forgotten exercise without duplicates, then undo the addition', async () => {
  const user = await calendar()
  await press(user, 'Tuesday 1 December: Gym, missed')
  await press(user, 'Log workout')
  expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
  await press(user, 'Mark Bench press as done')
  await press(user, 'Save')
  expect(stored().sessions).toMatchObject([{ date: '2026-12-01', day: 'fullA', entries: [{ id: 'bench-press' }] }])
  expect(screen.getByRole('button', { name: 'Tuesday 1 December: Gym, done' })).toBeTruthy()
  await press(user, 'Add missed exercises')
  expect(screen.queryByRole('button', { name: 'Mark Bench press as done' })).toBeNull()
  await press(user, 'Mark all done')
  await press(user, 'Save')
  expect(stored().sessions).toHaveLength(1)
  expect(stored().sessions[0].entries).toHaveLength(stored().plan!.days[0].items.length)
  expect(screen.queryByRole('button', { name: 'Add missed exercises' })).toBeNull()
  await press(user, 'Undo the last change')
  expect(stored().sessions[0].entries).toHaveLength(1)
})

test('yesterday can be logged on a rest day without touching today’s draft', async () => {
  const { user } = openApp(climberData({ days: { [D]: ['gym'] } }))
  await press(user, 'Mark Bench press as done')
  const before = stored()
  await press(user, 'Calendar')
  await press(user, /^Wednesday 2 December/)
  await press(user, 'Log workout')
  await press(user, 'Mark all done')
  await press(user, 'Cancel')
  expect(stored()).toEqual(before)
  await press(user, 'Log workout')
  await press(user, /^Bench press/)
  await user.click(screen.getByRole('checkbox', { name: 'Set 1' }))
  await press(user, 'Save')
  expect(stored().draft).toEqual(before.draft)
  expect(stored().sessions).toMatchObject([{ date: '2026-12-02', entries: [{ id: 'bench-press', sets: 1 }] }])
})

test('a past workout can be logged with a swapped exercise, for that workout only', async () => {
  const user = await calendar()
  await press(user, 'Tuesday 1 December: Gym, missed')
  await press(user, 'Log workout')
  await press(user, /^Bench press/); await press(user, /Swap exercise/)
  expect(screen.queryByRole('button', { name: 'From now on' })).toBeNull()
  await press(user, /^Dumbbell bench press/)
  expect(screen.queryByRole('button', { name: /^Bench press/ })).toBeNull()
  await press(user, 'Mark Dumbbell bench press as done')
  await press(user, 'Save')
  expect(stored().sessions).toMatchObject([{ date: '2026-12-01', entries: [{ id: 'dumbbell-bench-press' }] }])
  expect(stored().sessions[0].entries).toHaveLength(1)
  expect([stored().plan!.days[0].items[0].id, stored().swappedOut]).toEqual(['bench-press', []])
  expect(screen.getByText('Dumbbell bench press')).toBeTruthy()
  // What is saved already is not offered again when adding to the same day.
  await press(user, 'Add missed exercises')
  await press(user, /^Bench press/); await press(user, /Swap exercise/); await press(user, 'Pick any exercise')
  expect(screen.queryByRole('button', { name: /^Dumbbell bench press/ })).toBeNull()
  await press(user, /Back$/)
  expect(screen.getByRole('button', { name: 'Mark Bench press as done' })).toBeTruthy()
})

const typo = {
  sessions: [{ date: '2026-12-01', day: 'fullA' as const, entries: [{ id: 'bench-press', sets: 2, reps: 6, low: 6, value: 400, amounts: [6, 6] }] }],
  targets: { 'bench-press@6': { value: 400, good: 0, hard: 0, sessions: 1, last: '2026-12-01', reps: 7 } },
}
const type = async (user: UserEvent, name: string, text: string) => {
  const field = screen.getByRole('textbox', { name })
  await user.clear(field); await user.type(field, text)
}

test('a mistyped weight can be corrected, shows in Progress and can be undone', async () => {
  const user = await calendar(typo)
  await press(user, 'Tuesday 1 December: Gym, done')
  await press(user, 'Correct weights and reps')
  await press(user, /^Bench press/)
  expect(screen.queryByRole('checkbox')).toBeNull()
  await type(user, 'Set 1 · Weight in kg', '40')
  await type(user, 'Set 2 · Weight in kg', '40')
  await type(user, 'Set 2 · Reps', '7')
  await press(user, 'Save') // straight from the field
  expect(stored().sessions[0].entries).toEqual([{ id: 'bench-press', sets: 2, reps: 6, low: 6, value: 40, amounts: [6, 7] }])
  expect(stored().targets['bench-press@6'].value).toBe(40)
  await press(user, 'Progress')
  expect(screen.getByRole('img', { name: /from 40 kg to 40 kg/ })).toBeTruthy()
})

test('a correction can be cancelled or undone', async () => {
  const user = await calendar(typo)
  await press(user, 'Tuesday 1 December: Gym, done')
  const before = stored()
  const change = async () => {
    await press(user, 'Correct weights and reps'); await press(user, /^Bench press/)
    await type(user, 'Set 1 · Weight in kg', '40')
  }
  await change(); await press(user, 'Cancel')
  expect(stored()).toEqual(before)
  await change(); await press(user, 'Save')
  expect(stored().sessions[0].entries[0].weights).toEqual([40, 400])
  await press(user, 'Undo the last change')
  expect(stored()).toEqual(before)
})

test('a correction in Ukrainian', async () => {
  const { user } = openApp(climberData({ ...typo, language: 'uk' }))
  await press(user, 'Календар')
  await press(user, /[^0-9]1 грудня/)
  await press(user, 'Виправити вагу й повторення')
  expect(screen.getByText(/щоб виправити числа/)).toBeTruthy()
})

test('an exercise of an upcoming workout opens to show how it is performed, and changes nothing', async () => {
  const user = await calendar()
  await press(user, /^Friday 4 December/)
  const before = stored()
  await press(user, 'Show exercises')
  await press(user, /^Bench press/)
  const page = within(screen.getByRole('dialog', { name: 'Bench press' }))
  expect(page.getByRole('img', { name: 'Animation: Bench press' })).toBeTruthy()
  expect(page.getByText(/^Target \d × /)).toBeTruthy()
  for (const name of ['How to do it', 'Why this exercise', 'Coach video', 'Muscle map']) expect(page.getByRole('heading', { name })).toBeTruthy()
  expect(page.queryByRole('checkbox')).toBeNull()
  expect(page.queryByRole('textbox')).toBeNull()
  await user.click(page.getByRole('button', { name: /Back to list/ }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Bench press/ }))
  await user.keyboard('{Enter}')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(stored()).toEqual(before)
})
