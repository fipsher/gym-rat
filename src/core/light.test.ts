import { describe, expect, test } from 'vitest'
import { correctEntry, correctSession, keepsTarget, markLight } from './correct'
import { parseData } from './data'
import { addDays } from './dates'
import { setLight } from './draft'
import { at, D, done, editItem, fresh, item } from './testing'
import { pastWorkout, savePastWorkout } from './past'
import { acceptVariant, updateProfile } from './plan'
import { seriesFor, weeklySets } from './progress'
import { recordsFor } from './records'
import type { Data, Feedback } from './types'
import { undoFinish } from './workout'

const KEY = 'bench-press@6'
const NEXT = addDays(D, 5)
const start = (more: Partial<Data> = {}): Data => ({
  ...fresh(), targets: { [KEY]: at(60, { last: addDays(D, -7), reps: 7, good: 0 }) },
  sessions: [{ date: addDays(D, -7), day: 'fullB', entries: [{ id: 'bench-press', sets: 3, reps: 7, low: 6, value: 60, amounts: [7, 7, 7] }] }], ...more,
})
/** Bench press at `weight`, on the day that has it. */
const lift = (d: Data, weight: number, feedback?: Feedback, date = D) => editItem(d, 'bench-press', {
  work: Array.from({ length: 3 }, () => ({ amount: 8, weight, done: true })), feedback,
}, date)
const light = (weight: number, feedback?: Feedback, d = start()) => done(lift(setLight(d, true, D), weight, feedback))

test('an easy workout is logged, but next weights, charts and records stay', () => {
  for (const f of [undefined, 'easy', 'good', 'hard', 'failed'] as const) {
    const before = start()
    const after = light(40, f, before)
    expect(after.sessions[1]).toMatchObject({ light: true, entries: [{ value: 40 }] })
    expect([after.targets, after.plan, after.notices]).toEqual([before.targets, before.plan, before.notices])
    expect(seriesFor(after)).toEqual(seriesFor(before))
    expect(recordsFor(after.sessions)).toEqual({ ...recordsFor(before.sessions), highlights: [[], []] })
    expect(parseData(JSON.stringify(after))).toEqual({ ok: true, data: after })
  }
  expect(done(lift(start(), 40)).targets[KEY].value).toBe(42.5) // without the switch
  expect(weeklySets(light(40), D)).toContainEqual(['chest', 3]) // the sets were done all the same
})

test('an easy workout still ends a break', () => {
  const after = light(40)
  const later = addDays(D, 10) // 17 days after the last full one
  const again = { ...after, plan: { ...after.plan!, days: [after.plan!.days[0]] } }
  expect(item(again, 'bench-press', later).value).toBe(60)
})

test('pain counts in an easy workout too', () => {
  const after = light(40, 'pain')
  expect(after.targets[KEY].value).toBeLessThan(40)
  expect(after.notices).toMatchObject([{ kind: 'pain', from: 'bench-press' }])
  expect(markLight(after, 1, false, D).targets).toEqual(after.targets)
})

test('a saved workout becomes easy and ordinary again, as if it had been set before', () => {
  for (const f of [undefined, 'easy', 'hard', 'failed'] as const) {
    const plain = done(lift(start(), 40, f)), easy = light(40, f)
    const { undo, ...marked } = markLight(plain, 1, true, D)
    expect({ ...marked, undo }).toEqual(easy)
    expect(markLight({ ...marked, undo }, 1, false, D)).toEqual(plain)
    expect(undoFinish({ ...marked, undo }).targets).toEqual(start().targets)
  }
})

test('marking an exercise moved out for an easier one puts it back', () => {
  const base = start({ targets: { 'pull-up': at(3, { last: addDays(D, -7) }) }, sessions: [] })
  const at3 = { ...base, plan: { ...base.plan!, days: [{ ...base.plan!.days[0], items: [{ place: 'pullUp' as const, main: false, id: 'pull-up' }] }] } }
  const failed = done(editItem(at3, 'pull-up', { done: true, feedback: 'failed' }))
  expect(failed.notices).toMatchObject([{ kind: 'easier', from: 'pull-up' }])
  const after = markLight(failed, 0, true, D)
  expect([after.plan, after.targets, after.notices]).toEqual([at3.plan, at3.targets, []])
})

test('an older workout: a later one that counted keeps its weight, one that did not follows', () => {
  const first = done(lift(start(), 40))
  const again = { ...first, plan: { ...first.plan!, days: [first.plan!.days[0]] } }
  const counted = done(lift(again, 50, undefined, NEXT), NEXT)
  const after = markLight(counted, 1, true, NEXT)
  expect(after.targets[KEY].value).toBe(52.5)
  expect(after.undo).toBeNull()
  const alsoLight = done(lift(setLight(again, true, NEXT), 30, undefined, NEXT), NEXT)
  expect(alsoLight.targets[KEY].value).toBe(42.5)
  expect(markLight(alsoLight, 1, true, NEXT).targets).toEqual(start().targets)
})

test('correcting an easy workout leaves the next weight alone', () => {
  const d = light(40)
  const after = correctSession(d, 1, d.sessions[1].entries.map(e => correctEntry(e, [{ amount: 8, weight: 45, done: true }])), D)
  expect(after.sessions[1]).toMatchObject({ light: true, entries: [{ value: 45 }] })
  expect(after.targets).toEqual(d.targets)
})

test('a workout from an older save says that its weight stays', () => {
  const easy = light(40)
  const old = { ...easy, sessions: easy.sessions.map(s => ({ ...s, entries: s.entries.map(({ goal: _, ...e }) => e) })) }
  expect([easy, old].map(d => keepsTarget(d, d.sessions[1]))).toEqual([false, false])
  expect(keepsTarget({ ...old, targets: { [KEY]: at(40, { last: D }) } }, old.sessions[1])).toBe(true)
})

test('Undo brings the workout back with the choice made after it was saved', () => {
  const plain = done(lift(start(), 40))
  const back = undoFinish(markLight(plain, 1, true, D))
  expect(back.draft!.light).toBe(true)
  expect(done(back).targets).toEqual(start().targets)
  expect(undoFinish(markLight(markLight(plain, 1, true, D), 1, false, D)).draft!.light).toBeUndefined()
})

test('the choice survives a plan change before the first set', () => {
  const n = { kind: 'variant' as const, from: 'bench-press', to: 'dumbbell-bench-press' }
  const d = setLight(start({ notices: [n] }), true, D)
  const after = acceptVariant(d, n)
  expect(after.draft).toMatchObject({ date: D, light: true, items: {} })
  expect(item(after, 'dumbbell-bench-press')).toBeTruthy()
  expect(updateProfile(d, { ...d.profile!, style: 'shape' }, D).draft!.light).toBe(true)
})

test('months of easy workouts are not a break', () => {
  const dates = Array.from({ length: 12 }, (_, i) => addDays(D, 7 * i))
  const entries = start().sessions[0].entries
  const sessions = [...start().sessions, ...dates.map(date => ({ date, day: 'fullB' as const, light: true as const, entries }))]
  expect(item(start({ sessions }), 'bench-press', addDays(D, 84)).value).toBe(60)
})

test('an easy workout left unfinished stays easy when it is saved later', () => {
  const d = lift(setLight(start(), true, D), 40)
  const after = savePastWorkout(d, pastWorkout(d, D, NEXT)!, NEXT)
  expect(after.sessions[1]).toMatchObject({ date: D, light: true })
  expect(after.targets).toEqual(d.targets)
})

test('a broken mark is refused', () => {
  const d = light(40)
  expect(parseData(JSON.stringify({ ...d, sessions: d.sessions.map(s => ({ ...s, light: 'yes' })) }))).toMatchObject({ ok: false })
})

describe('Pain marked after the workout that becomes easy', () => {
  const later = addDays(D, 1)
  /** Pain on bench press in a workout that ended without a ticked set. */
  const hurts = (d: Data) => {
    const next = editItem({ ...d, plan: { ...d.plan!, days: [d.plan!.days[0]] } }, 'bench-press', { feedback: 'pain' }, later)
    return done(next, later)
  }
  test('keeps the lighter weight, also when no set was ticked', () => {
    for (const weight of [40, 60, 80]) {
      const after = hurts(done(lift(start(), weight)))
      expect(after.sessions).toHaveLength(2)
      const easy = markLight(after, 1, true, later)
      expect(easy.targets[KEY].value).toBeLessThanOrEqual(after.targets[KEY].value)
      expect(easy.targets[KEY].value).toBeLessThan(60) // what it was before both
      expect([easy.targets[KEY].last, easy.plan]).toEqual([later, after.plan])
      expect(markLight(easy, 1, false, later).targets[KEY].value).toBeLessThanOrEqual(after.targets[KEY].value)
    }
  })
  test('keeps it for an exercise that had no weight before', () => {
    const after = hurts(done(lift(fresh(), 40)))
    expect(markLight(after, 0, true, later).targets).toEqual(after.targets)
  })
  test('keeps it when the Pain was at another rep count', () => {
    const d = done(lift(start(), 60))
    const entry = { id: 'bench-press', sets: 2, reps: 10, value: 40, feedback: 'pain' as const, goal: { value: 40, least: 10, high: 12, target: null } }
    const after = { ...d, targets: { ...d.targets, [KEY]: { ...d.targets[KEY], value: 52.5 } }, sessions: [...d.sessions, { date: later, day: 'fullB' as const, entries: [entry] }] }
    expect(markLight(after, 1, true, later).targets[KEY].value).toBe(52.5)
  })
  test('a mistyped heavy weight can still be corrected', () => {
    const after = hurts(done(lift(start(), 400)))
    expect(after.targets[KEY].value).toBeGreaterThan(300)
    const work = Array.from({ length: 3 }, () => ({ amount: 8, weight: 40, done: true }))
    const fixed = correctSession(after, 1, after.sessions[1].entries.map(e => correctEntry(e, work)), later)
    expect(fixed.targets[KEY].value).toBeLessThan(42.5)
  })
})
