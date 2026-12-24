import { expect, test } from 'vitest'
import { correctEntry, correctSession, savedItem } from './correct'
import { emptyData, parseData } from './data'
import { addDays } from './dates'
import { buildPlan } from './days'
import { strongClimber } from './fixtures'
import { seriesFor } from './progress'
import type { Data, DraftItem, Feedback, Target, WorkSet } from './types'
import { attachRecording, editItem, finish, todaysWorkout } from './workout'

const D = '2026-12-03'
const BEFORE = addDays(D, -2)
const KEY = 'bench-press@6'
const fresh = (more: Partial<Data> = {}): Data => ({ ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, 2, [], D), ...more })
const find = (d: Data, id: string, date: string) => todaysWorkout(d, date).items.find(i => i.ex.id === id)!
const edit = (d: Data, id: string, patch: Partial<DraftItem>, date: string) => editItem(d, find(d, id, date).index, patch, date)
const done = (d: Data, date: string) => { const r = finish(d, date); if ('error' in r) throw new Error(r.error); return r.data }
const sets = (...all: [amount: number, weight?: number][]): WorkSet[] =>
  all.map(([amount, weight]) => ({ amount, ...(weight !== undefined && { weight }), done: true }))
/** A workout with one exercise. */
const log = (id: string, work: WorkSet[], feedback?: Feedback, d = fresh()) => done(edit(d, id, { work, feedback }, BEFORE), BEFORE)
const correct = (d: Data, id: string, work: WorkSet[], n = 0) =>
  correctSession(d, n, d.sessions[n].entries.map(e => e.id === id ? correctEntry(e, work) : e), D)

test('a mistyped weight is corrected in history, chart and next weight, as if it had been typed right', () => {
  const wrong = log('bench-press', sets([6, 400], [6, 400]))
  expect(wrong.targets[KEY].value).toBe(400)
  const right = correct(wrong, 'bench-press', sets([6, 40], [6, 40]))
  const typed = log('bench-press', sets([6, 40], [6, 40]))
  expect(right).toEqual({ ...typed, undo: null })
  expect(seriesFor(right)[0].points).toEqual([{ date: BEFORE, value: 40 }])
  const again = { ...right, plan: { ...right.plan!, days: [right.plan!.days[0]] } } // the same training day comes round
  expect(find(again, 'bench-press', D)).toMatchObject({ value: 40, reps: 7 })
  expect(parseData(JSON.stringify(right))).toEqual({ ok: true, data: right })
})

test('feedback given at the time still counts', () => {
  for (const f of ['easy', 'hard', 'failed'] as const) {
    const right = correct(log('bench-press', sets([6, 400], [6, 400]), f), 'bench-press', sets([6, 40], [6, 40]))
    expect(right.targets).toEqual(log('bench-press', sets([6, 40], [6, 40]), f).targets)
  }
})

test('corrected reps stay on the same Progress line, and too few of them earn nothing', () => {
  const right = correct(log('bench-press', sets([8, 40], [8, 40])), 'bench-press', sets([8, 40], [4, 40]))
  expect(right.sessions[0].entries[0]).toMatchObject({ reps: 4, low: 6, value: 40, amounts: [8, 4] })
  expect(seriesFor(right)).toHaveLength(1)
  expect(seriesFor(right)[0].reps).toBe(6)
  expect(right.targets[KEY]).toMatchObject({ value: 40, reps: 6, good: 0 })
})

test('one wrong set that kept the workout from counting', () => {
  const wrong = log('bench-press', sets([6, 40], [6, 400]))
  expect(wrong.targets).toEqual({})
  const right = correct(wrong, 'bench-press', sets([6, 40], [6, 40]))
  expect(right.sessions[0].entries[0].weights).toBeUndefined()
  expect(right.targets).toEqual(log('bench-press', sets([6, 40], [6, 40])).targets)
})

test('pain and a workout with a set left out still do not set the next weight', () => {
  const pain = log('bench-press', sets([6, 400], [6, 400]), 'pain')
  expect(correct(pain, 'bench-press', sets([6, 40], [6, 40])).targets).toEqual({})
  const oneSet = log('bench-press', sets([6, 400]))
  expect(correct(oneSet, 'bench-press', sets([6, 40])).targets).toEqual({})
})

test('a later result decides the next weight, unless it did not count', () => {
  const later = (work: WorkSet[]) => {
    const wrong = log('bench-press', sets([6, 400], [6, 400]))
    // The same training day comes round again.
    const d = { ...wrong, plan: { ...wrong.plan!, days: [wrong.plan!.days[0]] } }
    return done(edit(d, 'bench-press', { work }, addDays(D, -1)), addDays(D, -1))
  }
  const counted = later(sets([7, 42.5], [7, 42.5]))
  expect(counted.targets[KEY].last).toBe(addDays(D, -1))
  const kept = correct(counted, 'bench-press', sets([6, 40], [6, 40]))
  expect(kept.targets).toEqual(counted.targets)
  expect(seriesFor(kept)[0].points.map(p => p.value)).toEqual([40, 42.5])
  const cutShort = later(sets([3, 42.5]))
  expect(cutShort.targets[KEY]).toMatchObject({ value: 400, last: BEFORE })
  expect(correct(cutShort, 'bench-press', sets([6, 40], [6, 40])).targets[KEY].value).toBe(40)
})

test('other exercises, their targets and a recording stay as they were', () => {
  const d = attachRecording(done(edit(edit(fresh(), 'bench-press', { done: true }, BEFORE), 'lateral-raise', { done: true }, BEFORE), BEFORE), 0, { id: 1, minutes: 45 })
  const right = correct(d, 'bench-press', sets([6, 30], [6, 30]))
  expect(right.sessions[0].entries[1]).toBe(d.sessions[0].entries[1])
  expect(right.sessions[0].garmin).toEqual({ id: 1, minutes: 45 })
  expect(right.targets['lateral-raise@12']).toEqual(d.targets['lateral-raise@12'])
})

test('what is ticked in the workout in progress keeps its numbers', () => {
  const wrong = log('bench-press', sets([6, 60], [6, 60]))
  const d = { ...wrong, plan: { ...wrong.plan!, days: [wrong.plan!.days[0]] } }
  const ticked = edit(d, 'bench-press', { done: true }, D)
  const right = correct(ticked, 'bench-press', sets([6, 40], [6, 40]))
  expect(right.targets[KEY].value).toBe(40)
  expect(find(right, 'bench-press', D)).toMatchObject({ value: 60, done: true })
  expect(find(right, 'bench-press', D).work.map(s => s.amount)).toEqual(find(ticked, 'bench-press', D).work.map(s => s.amount))
})

test('entries of older versions, without a list per set, can be corrected', () => {
  const target: Target = { value: 600, good: 1, hard: 0, sessions: 4, last: BEFORE }
  const d = fresh({ targets: { 'squat@6': target }, sessions: [{ date: BEFORE, day: 'A', entries: [{ id: 'squat', sets: 2, reps: 6, value: 600 }, { id: 'plank', sets: 2, reps: 0, value: 30 }] }] })
  expect(savedItem(d, d.sessions[0].entries[0]).work).toEqual(sets([6, 600], [6, 600]))
  const right = correct(d, 'squat', sets([6, 60], [6, 60]))
  expect(right.sessions[0].entries).toEqual([{ id: 'squat', sets: 2, reps: 6, value: 60, amounts: [6, 6] }, d.sessions[0].entries[1]])
  expect(right.targets['squat@6']).toMatchObject({ value: 60, sessions: 4 })
  expect(parseData(JSON.stringify(right)).ok).toBe(true)
  expect(correct(d, 'plank', sets([40], [35])).sessions[0].entries[1]).toEqual({ id: 'plank', sets: 2, reps: 0, value: 35, amounts: [40, 35] })
})

test('saving without a change does nothing', () => {
  const d = log('bench-press', sets([6, 40], [6, 40]))
  expect(correct(d, 'bench-press', sets([6, 40], [6, 40]))).toBe(d)
  expect(correctSession(d, 5, [], D)).toBe(d)
})
