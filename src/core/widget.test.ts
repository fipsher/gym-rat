import { expect, test } from 'vitest'
import { addDays } from './dates'
import { D, done, editItem, fresh, index, item, planned, setEasier, shown, swapToday, tick } from './testing'
import type { Data } from './types'
import { importResult, parseResult, widgetPlan, type Import, type WidgetResult } from './widget'
import { undoFinish } from './workout'

const words = { title: () => 'Title', exercise: () => ({ name: 'Name', muscles: 'Muscles', tips: [] }) }
const week = (gym: number[], climbing: number[] = []) => [{ from: '2026-11-02', days: { gym, climbing, dance: [], sport: [] } }]
const data = (more: Partial<Data> = {}): Data => ({ ...fresh(), weeks: week([0, 3]), ...more })

/** The next workout as the widget would copy it with the first `n` exercises ticked. */
function result(d: Data, n = 2, more: Partial<WidgetResult> = {}): WidgetResult {
  const [w] = widgetPlan(d, D, words).workouts
  return {
    gymRatResult: 1, date: D, day: w.day as WidgetResult['day'],
    items: w.items.map((i, k) => ({ id: i.id, sets: i.sets.map(([amount, weight]) => ({ amount, ...(weight !== undefined && { weight }), done: k < n })) })), ...more,
  }
}
const saved = (r: Import) => { if ('problem' in r) throw new Error(r.problem); return r }
const sorted = (d: Data) => ({ ...d, undo: null })

test('the plan has every workout once, the next one first, and the gym days of two weeks', () => {
  const d = data()
  const p = widgetPlan(d, D, words)
  expect(p.gymDays).toEqual([D, '2026-12-07', '2026-12-10', '2026-12-14'])
  expect(p.workouts.map(w => w.items.map(i => i.id))).toEqual([planned(d, 0), planned(d, 1)])
  expect(Object.keys(p.exercises).sort()).toEqual([...new Set([...planned(d, 0), ...planned(d, 1)])].sort())
  expect(widgetPlan(done(tick(d, planned(d, 0)[0]!)), D, words)).toMatchObject({ gymDays: ['2026-12-07', '2026-12-10', '2026-12-14'], workouts: [{ day: d.plan!.days[1].theme }, {}] })
  expect(widgetPlan(data({ weeks: [] }), D, words).gymDays).toEqual([])
})

test('the numbers are those of Today, with swaps, fewer sets and the last result', () => {
  const [a] = planned(data(), 0)
  const d = swapToday(setEasier(data({ sessions: [{ date: addDays(D, -3), day: 'A', entries: [{ id: 'push-up', sets: 2, reps: 0, value: 12, feedback: 'hard' }] }] }), true), a!, 'push-up')
  const [w] = widgetPlan(d, D, words).workouts
  expect(w.easier).toBe(true)
  expect(w.items.map(i => i.id)).toEqual(shown(d))
  expect(w.items[0]).toMatchObject({ cut: true, last: { sets: 2, amount: 12, feedback: 'hard' } })
  expect(w.items[1].sets).toHaveLength(item(d, w.items[1].id).sets)
  expect(w.items[1].sets[0]).toEqual([item(d, w.items[1].id).reps, item(d, w.items[1].id).value])
})

test('an imported workout gives the same as ticking it in the app', () => {
  const d = data()
  const [a, b] = planned(d, 0)
  const r = result(d)
  r.items[0].feedback = 'good'
  const inApp = done(editItem(tick(d, b!), a!, { done: true, feedback: 'good' }))
  const { data: after, replaces } = saved(importResult(d, r, D))
  expect(replaces).toBe(false)
  expect(after.targets).toEqual(inApp.targets)
  expect(after.plan).toEqual(inApp.plan)
  expect(after.sessions.map(s => s.entries.map(e => [e.id, e.sets, e.reps, e.value, e.feedback]))).toEqual(inApp.sessions.map(s => s.entries.map(e => [e.id, e.sets, e.reps, e.value, e.feedback])))
  expect(sorted(undoFinish(after))).toEqual(sorted(d))
})

test('ticks in the app are replaced only after a warning, and undo brings them back', () => {
  const d = tick(data(), planned(data(), 0)[2]!)
  const { data: after, replaces } = saved(importResult(d, result(d, 1), D))
  expect(replaces).toBe(true)
  expect(after.sessions.at(-1)!.entries).toHaveLength(1)
  expect(undoFinish(after).draft).toEqual(d.draft)
})

test('an earlier day is saved for that day, and a draft of today stays', () => {
  const d = tick(data(), planned(data(), 0)[2]!)
  const { data: after, replaces } = saved(importResult(d, result(data(), 2, { date: addDays(D, -1) }), D))
  expect(replaces).toBe(false)
  expect(after.sessions.at(-1)).toMatchObject({ date: addDays(D, -1), entries: [{}, {}] })
  expect(after.draft).toEqual(d.draft)
})

test('a workout out of turn is saved under its own name', () => {
  const d = data()
  const [, w] = widgetPlan(d, D, words).workouts
  const r = { ...result(d), day: w.day as WidgetResult['day'], items: [{ id: w.items[0].id, sets: w.items[0].sets.map(([amount, weight]) => ({ amount, weight, done: true })) }] }
  expect(saved(importResult(d, r, D)).data.sessions.at(-1)).toMatchObject({ day: w.day, entries: [{ id: w.items[0].id }] })
})

test('an exercise that left the plan since is still logged', () => {
  const d = data()
  const r = result(d)
  const without = { ...d, plan: { ...d.plan!, days: d.plan!.days.map((x, i) => (i ? x : { ...x, items: x.items.slice(1) })) } }
  expect(saved(importResult(without, r, D)).data.sessions.at(-1)!.entries.map(e => e.id).sort()).toEqual(r.items.slice(0, 2).map(i => i.id).sort())
  const gone = { ...d, plan: { ...d.plan!, days: d.plan!.days.slice(1) } }
  const after = saved(importResult(gone, r, D)).data
  expect(after.sessions.at(-1)).toMatchObject({ day: r.day, entries: [{}, {}] })
  expect(after.plan).toEqual(gone.plan)
})

test('pain in the widget changes the plan as in the app', () => {
  const d = data()
  const r = result(d, 0)
  r.items[0].feedback = 'pain'
  const after = saved(importResult(d, r, D)).data
  expect(after.sessions).toHaveLength(0)
  expect(planned(after, 0)).not.toContain(planned(d, 0)[0])
  expect(index(d, r.items[0].id)).toBe(0)
})

test('refuses a day that is saved, a day to come and a workout without ticks', () => {
  const d = data()
  const r = result(d)
  expect(importResult(saved(importResult(d, r, D)).data, r, D)).toEqual({ problem: 'saved' })
  expect(importResult(d, r, addDays(D, -1))).toEqual({ problem: 'future' })
  expect(importResult(d, result(d, 0), D)).toEqual({ problem: 'nothing' })
})

test('reads only what the widget can have written', () => {
  const good = result(data())
  const change = (fn: (r: Record<string, unknown> & WidgetResult) => void) => { const r = structuredClone(good) as Record<string, unknown> & WidgetResult; fn(r); return parseResult(JSON.stringify(r)) }
  expect(parseResult(`Copied: ${JSON.stringify(good)}`)).toMatchObject({ ok: true })
  expect(parseResult('milk, eggs')).toEqual({ ok: false, reason: 'none' })
  expect(parseResult('{"gymRatResult":1,')).toEqual({ ok: false, reason: 'invalid' })
  expect(parseResult('{"gymRatResult":2}')).toEqual({ ok: false, reason: 'newerVersion' })
  for (const bad of [
    change(r => { r.date = '2026-02-31' }), change(r => { r.day = 'A' as never }), change(r => { r.items = [] }), change(r => { r.items[0].id = 'toString' }),
    change(r => { r.items[0].sets = [] }), change(r => { r.items[0].sets[0].amount = 1.5 }), change(r => { r.items[0].sets[0].weight = 900 }),
    change(r => { delete r.items[0].sets[0].weight }), change(r => { r.items[1] = r.items[0] }), change(r => { r.items[0].feedback = 'great' as never }),
  ]) expect(bad).toEqual({ ok: false, reason: 'invalid' })
})

test('the sets the widget asked for count, also on another day', () => {
  const d = setEasier(data(), true)
  const r = result(d, 9, { date: addDays(D, 1), easier: true })
  const after = saved(importResult(d, r, addDays(D, 1))).data
  expect(after.sessions.at(-1)!.entries.some(e => e.goal?.missed)).toBe(false)
  const half = result(data(), 1)
  half.items[0].sets[0].done = false
  expect(saved(importResult(data(), half, D)).data.sessions.at(-1)!.entries[0].goal?.missed).toBe(true)
})

test('a second workout of a day is saved as well, today or later', () => {
  const d = data()
  const one = saved(importResult(d, result(d), D)).data
  const two = result(one)
  for (const today of [D, addDays(D, 1)]) {
    const after = saved(importResult(one, two, today)).data
    expect(after.sessions.map(s => [s.date, s.day])).toEqual([[D, d.plan!.days[0].theme], [D, d.plan!.days[1].theme]])
    expect(Object.keys(after.targets).some(k => k.startsWith(two.items[0].id))).toBe(true)
    expect(importResult(after, two, today)).toEqual({ problem: 'saved' })
  }
})

test('pain before the first set changes the plan on a later day too', () => {
  const d = data()
  const r = result(d, 0)
  r.items[0].feedback = 'pain'
  const after = saved(importResult(d, r, addDays(D, 1))).data
  expect(after.sessions).toHaveLength(0)
  expect(after.draft).toBeNull()
  expect(planned(after, 0)).not.toContain(r.items[0].id)
  for (const today of [addDays(D, 1), addDays(D, 2)]) expect(importResult(after, r, today)).toEqual({ problem: 'saved' })
})

test('an older workout leaves the next weights alone, but pain in it still counts', () => {
  const d = tick(data(), planned(data(), 0)[2]!)
  const r = result(data(), 2, { date: addDays(D, -1) })
  const plain = saved(importResult(d, r, D))
  expect(plain).toMatchObject({ historyOnly: true, data: { targets: d.targets, plan: d.plan } })
  r.items[0].feedback = 'pain'
  const { data: after } = saved(importResult(d, r, D))
  expect(after.sessions.at(-1)).toMatchObject({ date: addDays(D, -1), entries: [{ feedback: 'pain' }, {}] })
  expect(after.plan!.days[0].items.map(i => i.id)).not.toContain(r.items[0].id)
  expect(Object.keys(after.targets).filter(k => !(k in d.targets)).map(k => k.split('@')[0])).toEqual([r.items[0].id])
  expect(after.draft).toEqual(d.draft)
})

test('the other workouts follow the one in progress', () => {
  const d = tick(data({ sessions: [{ date: addDays(D, -1), day: data().plan!.days[0].theme, entries: [{ id: 'push-up', sets: 2, reps: 0, value: 12 }] }] }), planned(data(), 1)[0]!)
  const draft = { ...d.draft!, day: d.plan!.days[0].theme }
  expect(widgetPlan({ ...d, draft }, D, words).workouts.map(w => w.day)).toEqual(d.plan!.days.map(x => x.theme))
  const gone = widgetPlan({ ...d, draft: { ...draft, day: 'chest' } }, D, words)
  expect(gone.workouts.map(w => w.day)).toEqual(['chest', d.plan!.days[1].theme, d.plan!.days[0].theme])
})
