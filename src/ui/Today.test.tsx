import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { addDays } from '../core/dates'
import { buildPlan } from '../core/days'
import { fullDataV1, strongClimber } from '../core/fixtures'
import { gymDayData as climberData, D, openApp, stored, useCleanApp } from './testing'

useCleanApp()

const press = (user: UserEvent, name: string | RegExp) => user.click(screen.getByRole('button', { name }))
const thursday = (days: Partial<Record<'gym' | 'climbing' | 'dance' | 'sport', number[]>>) =>
  climberData({ weeks: [{ from: '2026-11-02', days: { gym: [1, 4], climbing: [], dance: [], sport: [], ...days } }] })

test('a day without gym says so, shows the next workout, and it can still be done', async () => {
  const { user } = openApp(thursday({}))
  expect(screen.getByRole('heading', { name: 'No gym today' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: /^Next workout: Full body — legs & chest/ })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Finish workout' })).toBeNull()
  await press(user, 'Do it today anyway')
  expect(screen.getByRole('button', { name: 'Finish workout' })).toBeTruthy()
})

test('a climbing day shows the climbing warm-up, a dance day the banner', () => {
  openApp(thursday({ climbing: [3] }))
  expect(screen.getByRole('heading', { name: 'Climbing day' })).toBeTruthy()
  expect(screen.getAllByRole('listitem')).toHaveLength(6)
  expect(screen.queryByRole('button', { name: 'Finish workout' })).toBeNull()
  cleanup()
  openApp(thursday({ dance: [3] }))
  expect(screen.getByText('Go dance, baby! 💃')).toBeTruthy()
  expect(screen.queryByText(/^Next workout/)).toBeNull()
})

test('with no fixed gym days the workout shows every day', () => {
  openApp(thursday({ gym: [] }))
  expect(screen.getByRole('button', { name: 'Finish workout' })).toBeTruthy()
})
const weight = () => (screen.getByLabelText('Set 1 · Weight in kg') as HTMLInputElement).value

test('a row shows the numbers and opens the page; the round button only ticks', async () => {
  const { user } = openApp(climberData())
  expect(screen.getByRole('button', { name: /^Bench press/ }).textContent).toContain('2 × 6 reps, 37.5 kg')
  expect(screen.getByRole('button', { name: /^Hanging knee raise/ }).textContent).toContain('2 × 5 reps')
  await press(user, 'Mark Bench press as done')
  expect(screen.getByRole('heading', { name: 'Full body — legs & chest' })).toBeTruthy()
  expect(screen.getByText('Day 1 of 2')).toBeTruthy()
  expect(stored().draft!.items[0]!.done).toBe(true)
  await press(user, /^Bench press/)
  expect(screen.getByRole('heading', { name: 'Bench press' })).toBeTruthy()
})

test('+ raises the weight and the warm-up follows; typing accepts a comma and ignores junk', async () => {
  const { user } = openApp(climberData())
  await press(user, /^Bench press/)
  const warmUp = () => within(screen.getByRole('table')).getAllByRole('row').filter(x => x.textContent?.includes('Warm-up')).map(x => within(x).getAllByRole('cell').map(y => y.textContent).slice(0, 2))
  expect(warmUp()).toEqual([['20', '8'], ['27.5', '5']])
  await user.click(screen.getByLabelText('Set 1 · Weight in kg'))
  await press(user, 'Set 1 · More')
  expect(weight()).toBe('40')
  expect(warmUp()).toEqual([['20', '8'], ['30', '5']])
  for (const [typed, result] of [['42,5', '42.5'], ['abc', '42.5'], ['0', '42.5']]) {
    await user.clear(screen.getByLabelText('Set 1 · Weight in kg'))
    await user.type(screen.getByLabelText('Set 1 · Weight in kg'), `${typed}{Enter}`)
    expect(weight()).toBe(result)
  }
})

test('"Done, back to list" ticks, and closing the app keeps ticks, weight and feedback', async () => {
  const { user } = openApp(climberData())
  await press(user, /^Bench press/)
  await user.click(screen.getByLabelText('Set 1 · Weight in kg'))
  await press(user, 'Set 1 · More'); await press(user, 'Hard'); await press(user, 'Done, back to list')
  expect(screen.getByRole('button', { name: 'Mark Bench press as done' }).getAttribute('aria-pressed')).toBe('true')
  cleanup()
  const again = openApp()
  expect(screen.getByText(/1 of 7 done/)).toBeTruthy()
  await press(again.user, /^Bench press/)
  expect(weight()).toBe('40')
  expect(screen.getByRole('button', { name: 'Hard' }).getAttribute('aria-pressed')).toBe('true')
})

test('finish with nothing ticked says so; with a tick shows done, undo and the next workout', async () => {
  const { user } = openApp(climberData())
  await press(user, 'Finish workout')
  expect(screen.getByText(/Nothing is ticked yet/)).toBeTruthy()
  expect(stored().sessions).toEqual([])
  await press(user, 'Mark Bench press as done'); await press(user, 'Finish workout')
  expect(screen.getByRole('heading', { name: 'Done for today' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Next workout: Full body — back & biceps' })).toBeTruthy()
  expect(stored().sessions).toHaveLength(1)
  await press(user, 'Undo')
  expect(stored().sessions).toEqual([])
  expect(screen.getByText(/1 of 7 done/)).toBeTruthy()
})

test('the next day shows the next workout', () => {
  openApp(climberData({ sessions: [{ date: addDays(D, -1), day: 'fullA', entries: [{ id: 'bench-press', sets: 3, reps: 6, value: 40 }] }] }))
  expect(screen.getByRole('heading', { name: 'Full body — back & biceps' })).toBeTruthy()
  expect(screen.getByText('Day 2 of 2')).toBeTruthy()
})

test('no player loads before a tap, and the YouTube search is always there', async () => {
  const { user, container } = openApp(climberData())
  await press(user, /^Bench press/)
  expect(container.querySelector('iframe')).toBeNull()
  expect(screen.getByRole('link', { name: 'Search YouTube' })).toBeTruthy()
})

test('swap: "Just today" leaves the plan, "From now on" changes it', async () => {
  const { user } = openApp(climberData())
  await press(user, /^Bench press/); await press(user, /Swap exercise/); await press(user, /^Dumbbell bench press/)
  expect(screen.getByRole('heading', { name: 'Dumbbell bench press' })).toBeTruthy()
  expect(stored().plan!.days[0].items[0].id).toBe('bench-press')
  await press(user, /Swap exercise/); await press(user, 'From now on'); await press(user, /^Incline push-up/)
  expect([stored().plan!.days[0].items[0].id, stored().swappedOut]).toEqual(['incline-push-up', ['bench-press']])
})

test('swap: three suggestions on other equipment first, or any exercise', async () => {
  const { user } = openApp(climberData())
  await press(user, /^Bench press/); await press(user, /Swap exercise/)
  const picks = () => screen.getAllByRole('button').filter(b => b.querySelector('b') && !/Bench press/.test(b.textContent!))
  expect(picks()).toHaveLength(3)
  expect(picks()[0].textContent).not.toMatch(/^Bench press/)
  await press(user, 'Pick any exercise'); await press(user, /^Plank/)
  expect(screen.getByRole('heading', { name: 'Plank' })).toBeTruthy()
  expect(stored().plan!.days[0].items[0].id).toBe('bench-press')
})

test('short on time, lighter day and the notices', async () => {
  const { user } = openApp(climberData({
    days: { [addDays(D, 1)]: ['climbing'] }, lastBackup: null,
    sessions: [{ date: addDays(D, -40), day: 'fullA', entries: [{ id: 'plank', sets: 2, reps: 0, value: 30 }] }],
    notices: [{ kind: 'easier', from: 'pull-up', to: 'assisted-pull-up' }, { kind: 'offerHarder', from: 'incline-push-up', to: 'push-up' }],
  }))
  expect(screen.getByText(/Fewer pulling and grip sets/)).toBeTruthy()
  expect(screen.getByText(/Pull-up was hard twice/)).toBeTruthy()
  await press(user, 'Yes, switch')
  expect(stored().notices).toHaveLength(1)
  await press(user, 'Later')
  expect(screen.queryByText(/last backup/)).toBeNull()
  await user.click(screen.getByRole('switch', { name: /Short on time/ }))
  expect(screen.getAllByRole('button', { name: /^Mark / })).toHaveLength(4)
})

test('extras rotate by themselves, say so once, and OK clears it', async () => {
  vi.setSystemTime(new Date(2027, 0, 29, 12))
  const { user } = openApp(climberData())
  expect(screen.queryByText(/Six weeks/)).toBeNull()
  expect(screen.getByText('New this month: Rear delt fly instead of Lateral raise.')).toBeTruthy()
  expect(stored().plan!.extrasSince).toBe('2027-01-29')
  expect([0, 4].map(i => stored().plan!.days[0].items[i].id)).toEqual(['bench-press', 'rear-delt-fly'])
  await press(user, 'OK')
  expect(screen.queryByText(/New this month/)).toBeNull()
  expect(stored().notices.filter(n => n.kind === 'rotated')).toEqual([])
})

test('the rotation notice reads in Ukrainian too', () => {
  vi.setSystemTime(new Date(2027, 0, 29, 12))
  openApp(climberData({ language: 'uk' }))
  expect(screen.getAllByText(/^Новинка цього місяця: .+ замість .+\.$/)).toBeTruthy()
})

test('a workout left unfinished can be saved under its own day, then today goes on', async () => {
  const { user } = openApp(climberData())
  await press(user, 'Mark Bench press as done')
  cleanup()
  vi.setSystemTime(new Date(2026, 11, 8, 12))
  const again = openApp()
  expect(screen.getByText(/begun on Thursday 3 December/)).toBeTruthy()
  await press(again.user, 'Save it for that day')
  expect(stored().sessions).toMatchObject([{ date: D, entries: [{ id: 'bench-press' }] }])
  expect(screen.getByRole('heading', { name: 'Full body — back & biceps' })).toBeTruthy()
  expect(screen.queryByText(/begun on/)).toBeNull()
})

test('a workout left unfinished can be dropped, after asking', async () => {
  const { user } = openApp(climberData())
  await press(user, 'Mark Bench press as done')
  cleanup()
  vi.setSystemTime(new Date(2026, 11, 8, 12))
  const again = openApp()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await press(again.user, 'Start again')
  expect(screen.getByText(/1 of 7 done/)).toBeTruthy()
  confirm.mockReturnValue(true)
  await press(again.user, 'Start again')
  expect(screen.getByText(/0 of 7 done/)).toBeTruthy()
  expect(stored().sessions).toEqual([])
})

test('Undo is still there the next morning, until a workout is begun', async () => {
  const { user } = openApp(climberData())
  await press(user, 'Mark Bench press as done'); await press(user, 'Finish workout')
  cleanup()
  vi.setSystemTime(new Date(2026, 11, 4, 8))
  const again = openApp()
  await press(again.user, 'Undo the last finished workout')
  expect(stored().sessions).toEqual([])
  await press(again.user, 'Mark Lateral raise as done')
  expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull()
})

test('a weight still being typed is kept when the keyboard stays open', async () => {
  const { user } = openApp(climberData())
  for (const leave of ['Done, back to list', '‹ Back to list', 'Calendar']) {
    await press(user, /^Bench press/)
    const typed = { 'Done, back to list': '60', '‹ Back to list': '62.5', Calendar: '65' }[leave]!
    await user.clear(screen.getByLabelText('Set 1 · Weight in kg'))
    await user.type(screen.getByLabelText('Set 1 · Weight in kg'), typed)
    fireEvent.click(screen.getByRole('button', { name: leave })) // a click that does not move focus
    expect(stored().draft!.items[0]!.work![0].weight).toBe(+typed)
  }
})

test('a workout begun in the old version keeps its name and has no day number', () => {
  localStorage.setItem('gymrat', JSON.stringify({ ...fullDataV1, language: 'en' }))
  openApp()
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Workout B')
  expect(screen.queryByText(/^Day \d/)).toBeNull()
  expect(screen.getByText(/1 of 4 done/)).toBeTruthy()
})

test('a chest day with a painful shoulder says it was adjusted', () => {
  const profile = { ...strongClimber, pain: ['shoulder' as const] }
  openApp(climberData({ profile, plan: buildPlan(profile, 2, [], D) }))
  expect(screen.getByText('Adjusted for your painful areas.')).toBeTruthy()
  cleanup()
  openApp(climberData())
  expect(screen.queryByText(/Adjusted/)).toBeNull()
})

test('the day says what it trains, also for the next workout', async () => {
  const { user } = openApp(climberData())
  expect(screen.getByText(/^Mostly: .*glutes/)).toBeTruthy()
  expect(screen.getByText(/^Also: /)).toBeTruthy()
  await press(user, 'Mark Bench press as done'); await press(user, 'Finish workout')
  expect(screen.getByText(/^Mostly: .*back/)).toBeTruthy()
})

test('a main-lift offer asks to switch or keep, in both languages', async () => {
  const { user } = openApp(climberData({ notices: [{ kind: 'variant', from: 'squat', to: 'leg-press' }] }))
  expect(screen.getByText('8 weeks of Squat. Switch to Leg press for the next 8 weeks?')).toBeTruthy()
  await press(user, 'Keep')
  expect(stored().notices).toEqual([])
  cleanup()
  openApp(climberData({ language: 'uk', notices: [{ kind: 'variant', from: 'squat', to: 'leg-press' }] }))
  expect(screen.getByText(/^8 тижнів .+\. Замінити на .+ на наступні 8 тижнів\?$/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Замінити' })).toBeTruthy()
})

test('Switch changes the plan', async () => {
  const { user } = openApp(climberData({ notices: [{ kind: 'variant', from: 'squat', to: 'leg-press' }] }))
  await press(user, 'Switch')
  expect(stored().plan!.days.flatMap(d => d.items.map(i => i.id))).toContain('leg-press')
  expect(stored().notices).toEqual([])
})

test('a weigh-in reminder comes two weeks after the last measurement and OK puts it off', async () => {
  const sessions = [{ date: addDays(D, -30), day: 'fullA' as const, entries: [] }]
  const reminder = () => screen.queryByText(/Time to check your body weight/)
  openApp(climberData({ sessions, measurements: [{ date: addDays(D, -13), weightKg: 80 }] }))
  expect(reminder()).toBeNull()
  cleanup()
  const { user } = openApp(climberData({ sessions, measurements: [{ date: addDays(D, -14), weightKg: 80 }] }))
  await press(user, 'OK')
  expect([reminder(), stored().weighReminded]).toEqual([null, D])
})

test('warm-up, equipment step and individual sets survive reload and only checked work is logged', async () => {
  const { user } = openApp(climberData())
  await press(user, /^Bench press/)
  const step = screen.getByLabelText('Weight step (kg)')
  await user.selectOptions(step, '5')
  expect(weight()).toBe('35')
  await user.click(screen.getByLabelText('Set 1 · Weight in kg'))
  await press(user, 'Set 1 · More')
  expect(weight()).toBe('40')
  await user.click(screen.getByLabelText('Warm-up 1'))
  await press(user, /Add set/)
  await press(user, 'Remove last set')
  await user.type(screen.getByLabelText('Set 1 · Reps'), '8{Enter}')
  await user.click(screen.getByLabelText('Set 1'))
  cleanup()
  const again = openApp()
  await press(again.user, /^Bench press/)
  expect((screen.getByLabelText('Warm-up 1') as HTMLInputElement).checked).toBe(true)
  expect((screen.getByLabelText('Set 1') as HTMLInputElement).checked).toBe(true)
  expect((screen.getByLabelText('Set 2') as HTMLInputElement).checked).toBe(false)
  expect(stored().steps).toEqual({ 'bench-press': 5 })
  await press(again.user, 'Save checked sets')
  await press(again.user, 'Finish workout')
  expect(stored().sessions[0].entries).toMatchObject([
    { id: 'bench-press', value: 40, low: 6, reps: 8, sets: 1, amounts: [8], warmWeights: [20] },
  ])
  expect(stored().targets).toEqual({})
})

test('pain before the first set: the plan says what replaced it, and it can be put back', async () => {
  const { user } = openApp(climberData())
  await press(user, /^Bench press/); await press(user, 'Pain')
  await user.click(screen.getAllByRole('button', { name: /Back to list/ })[0])
  await press(user, /^Mark .*squat as done/i); await press(user, 'Finish workout')
  expect(screen.getByText(/You marked Bench press with Pain, so the plan now has /)).toBeTruthy()
  expect(screen.getByText(/does not give medical advice/)).toBeTruthy()
  expect(stored().plan!.days[0].items[0]).toMatchObject({ id: 'machine-chest-press', was: 'bench-press' })
  await press(user, 'Put it back')
  expect(stored().plan!.days[0].items[0].id).toBe('bench-press')
  expect([stored().notices, stored().swappedOut]).toEqual([[], []])
  expect(screen.queryByText(/with Pain/)).toBeNull()
})

test('the pain notices are in Ukrainian too', () => {
  const data = climberData({ language: 'uk', notices: [{ kind: 'pain', from: 'squat', to: 'squat' }] })
  openApp(data)
  expect(screen.getByText(/ви позначили біль. Вправа лишається в плані/)).toBeTruthy()
})

test('finishing shows only the latest improvements and undo restores the old best', async () => {
  const data = climberData({ sessions: [{ date: '2026-12-01', day: 'fullB', entries: [{ id: 'bench-press', sets: 2, reps: 6, value: 30 }] }] })
  const { user } = openApp(data)
  await press(user, 'Mark Bench press as done')
  expect(screen.queryByText('New personal record')).toBeNull()
  await press(user, 'Finish workout')
  expect(screen.getByText('New personal record')).toBeTruthy()
  expect(screen.getByText('Previous best · 30 kg × 6 reps')).toBeTruthy()
  expect(Object.keys(stored())).toEqual(Object.keys(data))
  await press(user, 'Undo')
  expect(stored().sessions).toEqual(data.sessions)
  await press(user, 'Progress')
  await user.click(screen.getByText('Personal records'))
  expect(screen.getByText('30 kg × 6 reps')).toBeTruthy()
})

test('a same-day tie does not replay the earlier highlight', () => {
  const sessions = [30, 40, 40].map(value => ({ date: D, day: 'A' as const, entries: [{ id: 'bench-press', sets: 2, reps: 6, value }] }))
  openApp(climberData({ sessions }))
  expect(screen.getByText('Done for today')).toBeTruthy()
  expect(screen.queryByText('New personal record')).toBeNull()
})

test('on a rest day the next workout opens each exercise without starting it', async () => {
  const { user } = openApp(thursday({}))
  await user.click(screen.getByRole('button', { name: /^Bench press/ }))
  expect(screen.getByRole('dialog', { name: 'Bench press' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: /Back to list/ }))
  expect(screen.getByRole('heading', { name: /^Next workout/ })).toBeTruthy()
  expect(stored().draft).toBeNull()
})

test('an easy workout is chosen on Today and can be changed after it is saved', async () => {
  const { user } = openApp(climberData({ days: { [D]: ['gym'] } }))
  const easy = () => screen.getByRole('switch', { name: /Easy workout/ })
  await user.click(easy())
  expect(easy().getAttribute('aria-checked')).toBe('true')
  await user.click(screen.getAllByRole('button', { name: /^Mark / })[0])
  await press(user, 'Finish workout')
  expect(easy().getAttribute('aria-checked')).toBe('true')
  expect(screen.getByText(/your next weights stay as they were/)).toBeTruthy()
  expect([stored().sessions[0].light, stored().targets]).toEqual([true, {}])
  await user.click(easy())
  expect(screen.getByText(/weights are updated/)).toBeTruthy()
  expect(stored().sessions[0].light).toBeUndefined()
  expect(Object.keys(stored().targets)).toHaveLength(1)
  await press(user, 'Calendar')
  await user.click(easy())
  expect([stored().sessions[0].light, stored().targets]).toEqual([true, {}])
})
