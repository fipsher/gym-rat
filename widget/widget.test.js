// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { poorRecovery } from '../src/core/garmin'
import { stepDown, stepUp } from '../src/core/dose'
import { byId } from '../src/core/catalogue'
import { D, fresh, item } from '../src/core/testing'
import { importResult, parseResult, widgetPlan } from '../src/core/widget'
import { phone } from './scriptable'

const words = { title: v => `Day ${v.day}`, exercise: e => ({ name: e.id, muscles: 'Back', tips: ['Sit tall', 'Pull'] }) }
const week = gym => [{ from: '2026-11-02', days: { gym, climbing: [], dance: [], sport: [] } }]
const data = (more = {}) => ({ ...fresh(), weeks: week([0, 3]), ...more }) // Thursday, D, is a gym day
const KEY = 'gymrat-garmin-key'

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 3, 12) }))
afterEach(() => vi.useRealTimers())

/** A phone whose widget has the plan. */
async function loaded(d = data(), options = {}) {
  const p = phone(options)
  p.clipboard = JSON.stringify(widgetPlan(d, D, words))
  await p.app({ do: 'plan' })
  return p
}
const result = async (p, workout = 0) => {
  await p.app({ do: 'copy', workout: String(workout) })
  const parsed = parseResult(p.clipboard)
  await p.widget()
  if (!parsed.ok) throw new Error(parsed.reason)
  return parsed.result
}
const first = d => widgetPlan(d, D, words).workouts[0]

const answers = { sleepTimeSeconds: 20_000, lastNightAvg: 40, balancedLow: 50, maxValue: 70 }
/** Garmin as the app knows it. */
const garmin = (more = {}, token = { status: 200, body: 'token' }) => ({ url, method }) => {
  const v = { ...answers, ...more }
  if (method === 'POST') return token
  const day = { calendarDate: D }
  return { body: JSON.stringify(url.includes('/sleep/') ? [{ ...day, sleepTimeSeconds: v.sleepTimeSeconds }]
    : url.includes('/hrv/') ? { hrvSummaries: [{ ...day, lastNightAvg: v.lastNightAvg, baseline: { balancedLow: v.balancedLow } }] }
      : { data: [{ ...day, bodyBattery: { maxValue: v.maxValue } }] }) }
}

test('without a plan it says what to do, and a wrong clipboard changes nothing', async () => {
  const p = phone()
  expect((await p.widget()).words).toContain('No plan yet')
  p.clipboard = 'shopping list'
  await p.app({ do: 'plan' })
  expect(p.alerts.at(-1)).toContain('no Gym Rat plan')
  p.language = 'uk'
  expect((await p.widget()).words).toContain('Плану ще немає')
})

test('a whole workout goes from the app to the widget and back', async () => {
  const d = data()
  const p = await loaded(d)
  const plan = first(d)
  const w = await p.widget()
  expect(w.words).toContain(plan.title)
  expect(w.words).toContain('Today')
  expect(w.words).toContain(`0 of ${plan.items.length} done`)
  expect(w.words).not.toContain('Copy results')

  const [id] = [plan.items[0].id], planned = plan.items[0].sets[0][1]
  await p.tap('tick:1', 'open:0', 'weight:+', 'done', 'amount:-', 'done', 'feedback:hard')
  expect((await p.widget()).words).toContain('Next exercise') // all sets done: it waits for the feedback
  expect((await p.tap('next')).words).toContain(plan.items[2].id)
  expect((await p.tap('list')).words).toContain(`2 of ${plan.items.length} done`)
  const heavier = stepUp(byId[id], planned)
  const r = await result(p)
  expect(r.items[0]).toMatchObject({ id, feedback: 'hard', sets: [
    { weight: heavier, amount: plan.items[0].sets[0][0], done: true }, { weight: heavier, amount: plan.items[0].sets[0][0] - 1, done: true }, { weight: heavier, amount: plan.items[0].sets[0][0] - 1, done: true },
  ].slice(0, plan.items[0].sets.length) })

  const saved = importResult(d, r, D)
  expect(saved.replaces).toBe(false)
  const session = saved.data.sessions.at(-1)
  expect(session).toMatchObject({ date: D, day: plan.day })
  expect(session.entries.map(e => e.id)).toEqual(plan.items.slice(0, 2).map(i => i.id))
  expect(session.entries[0]).toMatchObject({ value: heavier, feedback: 'hard' })
  expect(saved.data.targets[Object.keys(saved.data.targets).find(k => k.startsWith(id))].last).toBe(D)
})

test('the weights follow the same grid as in the app', async () => {
  for (const id of ['lat-pulldown', 'bicep-curl', 'bench-press', 'assisted-pull-up']) {
    const ex = byId[id]
    for (const start of [0, 9, 10, 20, 41]) {
      const p = phone()
      p.clipboard = JSON.stringify({
        gymRatPlan: 1, made: D, language: 'en', gymDays: [D], workouts: [{ day: 'back', title: 'Back', items: [{ id, sets: [[10, start]], low: 10, high: 12 }] }],
        exercises: { [id]: { name: id, muscles: '', tips: [], unit: 'reps', weight: widgetPlanWeight(ex) } },
      })
      await p.app({ do: 'plan' })
      const up = await p.tap('open:0', 'weight:+')
      expect(up.words, `${id} ${start} up`).toContain(`${stepUp(ex, start)} × 10`)
      const q = await p.tap('weight:-')
      expect(q.words, `${id} ${start} down`).toContain(`${stepDown(ex, stepUp(ex, start))} × 10`)
    }
  }
})
const widgetPlanWeight = ex => ({ step: ex.kind === 'D' ? 0 : 2.5, least: ex.kind === 'B' ? 20 : ex.id === 'assisted-pull-up' ? 0 : ex.kind === 'D' ? 1 : 2.5, hold: 'bar' })

test('a finished set can be picked and taken back', async () => {
  const p = await loaded()
  const n = first(data()).items[0].sets.length
  await p.tap('open:0', ...Array(n).fill('done'))
  expect((await p.tap('set:0')).words).toContain('Set 1: not done')
  await p.tap('undo')
  expect((await p.tap('list')).words.some(x => x.startsWith('0 of'))).toBe(true)
})

test('a new weight reaches the sets still to do, not the finished ones', async () => {
  const p = await loaded()
  await p.tap('open:0', 'done', 'weight:+')
  const { sets } = (await result(p)).items[0]
  expect(sets[1].weight).toBeGreaterThan(sets[0].weight)
  expect(sets.slice(1).every(s => s.weight === sets[1].weight)).toBe(true)
  expect(sets.map(s => s.done)).toEqual(sets.map((_, i) => i === 0))
})

test('arrows show every workout; a tick there keeps its own day', async () => {
  const d = data()
  const p = await loaded(d)
  const [a, b] = widgetPlan(d, D, words).workouts
  const other = await p.tap('go:+')
  expect(other.words).toContain(b.title)
  expect(other.words).toContain('Monday')
  await p.tap('tick:0')
  expect((await p.tap('go:+')).words).toContain(a.title)
  expect(await result(p, 1)).toMatchObject({ day: b.day, date: D })
  expect((await p.widget()).words).toContain(a.title) // copied, so the next open one is shown
})

test('a tick after midnight still belongs to the day the workout began', async () => {
  const d = data()
  const p = await loaded(d)
  await p.tap('tick:0')
  vi.setSystemTime(new Date(2026, 11, 4, 0, 30))
  await p.tap('tick:1')
  const r = await result(p)
  expect(r.date).toBe(D)
  expect(importResult(d, r, '2026-12-04').data.sessions.at(-1)).toMatchObject({ date: D, entries: [{}, {}] })
})

test('undone ticks leave nothing to copy', async () => {
  const p = await loaded()
  await p.tap('tick:0', 'tick:0')
  await p.app({ do: 'copy', workout: '0' })
  expect(p.alerts.at(-1)).toContain('Nothing is ticked')
  await p.app({ do: 'copy', workout: '99' })
  expect(p.alerts.at(-1)).toContain('Nothing is ticked')
})

test('a new plan does not silently drop results that were not copied', async () => {
  const p = await loaded()
  await p.tap('tick:0')
  const plan = p.clipboard
  p.answers = [0]
  await p.app({ do: 'plan' })
  expect(parseResult(p.clipboard).ok).toBe(true)
  p.clipboard = plan
  p.answers = [1]
  await p.app({ do: 'plan' })
  expect((await p.widget()).words.some(x => x.startsWith('0 of'))).toBe(true)
})

test('a change after copying can be copied again', async () => {
  const p = await loaded()
  await p.tap('tick:0')
  await result(p)
  await p.tap('go:-', 'tick:1')
  const all = widgetPlan(data(), D, words).workouts.length
  const r = all === 2 ? await result(p, 1) : null
  expect(r?.items.filter(i => i.sets.every(s => s.done))).toHaveLength(1)
})

test('after two weeks it asks for a new plan', async () => {
  const p = await loaded()
  vi.setSystemTime(new Date(2026, 11, 17, 12))
  expect((await p.widget()).words).toContain('Update the plan in Gym Rat')
})

test('poor recovery offers one set fewer, and the app counts it as planned', async () => {
  const d = data()
  const p = await loaded(d, { garmin: garmin() })
  p.keychain.set(KEY, 'secret')
  const w = await p.widget()
  expect(w.ids).toContain('easier')
  const before = first(d).items.map(i => i.sets.length)
  await p.tap('easier', 'tick:0')
  const r = await result(p)
  expect(r.easier).toBe(true)
  expect(r.items.map(i => i.sets.length)).toEqual(before.map(n => Math.max(1, n - 1)))
  expect(importResult(d, r, D).data.sessions.at(-1).entries[0].goal.missed).toBeUndefined()
  expect(item(importResult(d, r, D).data.undo, r.items[0].id).sets).toBe(before[0])
})

test('judges recovery as the app does', async () => {
  for (const [sleepMin, hrv, battery] of [[300, 40, 70], [300, 60, 70], [400, 60, 80], [300, 60, 30], [400, 40, 39], [360, 50, 40]]) {
    const p = await loaded(data(), { garmin: garmin({ sleepTimeSeconds: sleepMin * 60, lastNightAvg: hrv, maxValue: battery }) })
    p.keychain.set(KEY, 'secret')
    const poor = poorRecovery({ sleepMin, hrv, hrvLow: 50, battery }).length > 0
    expect((await p.widget()).ids.includes('easier'), `${sleepMin} ${hrv} ${battery}`).toBe(poor)
    expect((await p.widget('medium')).words).toContain(poor ? 'Go easier today' : 'Ready to train')
  }
})

test('asks Garmin rarely: one token a day, numbers every half hour, never on a tap', async () => {
  const p = await loaded(data(), { garmin: garmin() })
  p.keychain.set(KEY, 'secret')
  const posts = () => p.requests.filter(r => r.method === 'POST').length
  await p.widget(); await p.widget(); await p.tap('tick:0', 'tick:1')
  expect([posts(), p.requests.length]).toEqual([1, 4])
  vi.setSystemTime(new Date(2026, 11, 3, 13))
  await p.tap('tick:2')
  expect(p.requests).toHaveLength(4)
  await p.widget()
  expect([posts(), p.requests.length]).toEqual([1, 7])
  expect(p.requests.every(r => r.url.startsWith('https://personal.connectapi.garmin.com/'))).toBe(true)
})

test('a tick made while Garmin is still answering is kept', async () => {
  let p
  const answer = garmin()
  p = await loaded(data(), { garmin: async r => { if (r.method === 'POST') await p.tap('tick:0'); return answer(r) } })
  p.keychain.set(KEY, 'secret')
  expect((await p.widget()).words.some(x => x.startsWith('1 of'))).toBe(true)
  expect((await result(p)).items[0].sets.every(s => s.done)).toBe(true)
})

test('a refused key is not tried again for an hour, and the workout works without Garmin', async () => {
  const p = await loaded(data(), { garmin: garmin({}, { status: 403, body: '' }) })
  p.keychain.set(KEY, 'wrong')
  for (const minute of [0, 31, 45]) { vi.setSystemTime(new Date(2026, 11, 3, 12, minute)); await p.widget() }
  expect(p.requests).toHaveLength(1)
  expect((await p.widget('medium')).words).toContain('Garmin refused the key')
  expect((await p.tap('tick:0')).words.some(x => x.startsWith('1 of'))).toBe(true)
  vi.setSystemTime(new Date(2026, 11, 3, 13, 20))
  await p.widget()
  expect(p.requests).toHaveLength(2)
})

test('the key is checked and stays out of the plan, the state and the results', async () => {
  const p = await loaded(data(), { garmin: garmin() })
  p.answers = [1, 0]; p.typed = ' secret '
  await p.app()
  expect(p.alerts.at(-1)).toBe('Garmin accepts the key.')
  expect(p.requests[0].headers.Authorization).toBe('ApiKey secret')
  await p.tap('tick:0')
  await p.app({ do: 'copy', workout: '0' })
  expect(p.clipboard + [...p.files.values()].join()).not.toContain('secret')
})

test('every screen draws in both languages, in every size and on a small phone', async () => {
  for (const language of ['en', 'uk']) for (const screen of [[390, 844], [375, 667]]) {
    const p = await loaded(data({ language }), { screen, garmin: garmin() })
    p.keychain.set(KEY, 'secret')
    for (const family of ['small', 'medium', 'large', 'accessoryRectangular', 'accessoryCircular', 'accessoryInline']) await p.widget(family)
    const screens = [await p.tap('open:0'), await p.tap('info:on'), await p.tap('info:off'), await p.tap('list'), await p.tap('tick:0')]
    for (const w of screens) expect(w.words.join()).not.toMatch(/undefined|NaN|\[object/)
    expect(screens[1].all().some(x => x.kind === 'image' && x.image.url)).toBe(true)
  }
})

test('a long workout gets pages', async () => {
  const plan = widgetPlan(data(), D, words), [w] = plan.workouts
  w.items = Array.from({ length: 11 }, (_, i) => w.items[i % w.items.length])
  const p = phone()
  p.clipboard = JSON.stringify(plan)
  await p.app({ do: 'plan' })
  const one = await p.widget(), two = await p.tap('page:1')
  const ticks = x => x.ids.filter(i => i.startsWith('tick:'))
  expect(ticks(one).concat(ticks(two))).toEqual(w.items.map((_, i) => `tick:${i}`))
})

test('a tap on an old drawing changes nothing', async () => {
  const p = await loaded()
  await p.tap('tick:0')
  await p.app({ do: 'copy', workout: '0' })
  expect((await p.tap('tick:3')).words.some(x => x.startsWith('0 of'))).toBe(true) // it draws the workout that is due now
  await p.app({ do: 'copy', workout: '1' })
  expect(p.alerts.at(-1)).toContain('Nothing is ticked')
})

test('asks before it forgets a copied workout that Gym Rat has not saved', async () => {
  const d = data()
  const p = await loaded(d)
  await p.tap('tick:0')
  const r = await result(p)
  const load = async from => { p.clipboard = JSON.stringify(widgetPlan(from, D, words)); p.answers = [1]; const before = p.alerts.length; await p.app({ do: 'plan' }); return p.alerts.length - before }
  const q = new Map(p.files)
  expect(await load(d)).toBe(2)
  q.forEach((v, k) => p.files.set(k, v))
  expect(await load(importResult(d, r, D).data)).toBe(1)
  expect((await p.widget('medium')).words).toContain('Done for today')
})

test('fewer sets keep a changed weight, and looking at a set changes no result', async () => {
  const p = await loaded(data(), { garmin: garmin() })
  p.keychain.set(KEY, 'secret')
  await p.widget()
  const before = first(data()).items[0].sets
  await p.tap('open:0', 'weight:-', 'list', 'easier', 'easier', 'tick:0')
  const r = await result(p)
  expect(r.items[0].sets).toHaveLength(before.length)
  expect(r.items[0].sets.every(s => s.weight < before[0][1])).toBe(true)
  expect((await p.tap('go:-', 'open:0', 'set:1', 'list')).words).toContain('Copied')
})

test('one poor measure is named, and a lost connection pauses for minutes only', async () => {
  let online = false
  const answer = garmin({ lastNightAvg: 60 })
  const p = await loaded(data(), { garmin: r => { if (!online) throw new Error('offline'); return answer(r) } })
  p.keychain.set(KEY, 'secret')
  await p.widget()
  online = true
  vi.setSystemTime(new Date(2026, 11, 3, 12, 6))
  await p.tap('refresh')
  const { words: seen } = await p.widget('medium')
  expect(seen).toContain('Ready to train')
  expect(seen).toContain('Short sleep')
})
