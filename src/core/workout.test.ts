import { expect, test } from 'vitest'
import { addDays } from './dates'
import { nextDay, toggleActivity } from './schedule'
import { at, bench, D, done, editItem, fresh, item, second, setEasier, shown, swapToday, tick } from './testing'
import type { Data } from './types'
import { attachRecording, finish, undoFinish } from './workout'

test('finish logs only ticked', () => {
  const d = done(tick(tick(fresh(), 'bench-press'), 'lateral-raise'))
  expect(d.sessions).toMatchObject([{ date: D, day: 'fullA', entries: [{ id: 'bench-press', sets: 2, reps: 6, low: 6, value: 37.5, amounts: [6, 6] }, { id: 'lateral-raise', sets: 2, reps: 12, low: 12, value: 4, amounts: [12, 12] }] }])
  expect(nextDay(d)).toBe(1)
  expect(Object.keys(d.targets).sort()).toEqual(['bench-press@6', 'lateral-raise@12'])
  expect(d.draft).toBeNull()
})

test('nothing ticked', () => {
  expect(finish(fresh(), D)).toEqual({ error: 'nothingTicked' })
  expect(finish(editItem(fresh(), 'bench-press', { value: 50 }), D)).toEqual({ error: 'nothingTicked' })
})

test('unchanged tick stores the planned value', () =>
  expect(done(tick(fresh(), 'bench-press')).targets['bench-press@6']).toEqual({ value: 37.5, good: 0, hard: 0, sessions: 1, last: D, reps: 7 }))

test('finish records reps done and low', () => {
  const d = done(tick({ ...fresh(), targets: { 'bench-press@6': at(37.5, { reps: 8 }) } }, 'bench-press'))
  expect(d.sessions[0].entries[0]).toMatchObject({ reps: 8, low: 6 })
  expect(d.targets['bench-press@6']).toMatchObject({ value: 40, reps: 6 })
})

test('a changed weight is logged and becomes the base; warm-up follows it', () => {
  const d = editItem(fresh(), 'bench-press', { done: true, value: 60 })
  expect(item(d, 'bench-press')).toMatchObject({ planned: 37.5, value: 60, changed: true, learning: true })
  expect(item(d, 'bench-press').warmUp.map(w => w.weight)).toEqual([25, 35, 47.5])
  expect(done(d).targets['bench-press@6'].value).toBe(60)
})

test('two goods on lighter days still progress', () => {
  let d = toggleActivity(toggleActivity(second(), '2026-12-04', 'climbing'), '2026-12-11', 'climbing')
  d = done(tick(d, 'seated-row'), D)
  d = done(editItem(d, 'bench-press', { done: true }, '2026-12-07'), '2026-12-07')
  d = done(editItem(d, 'seated-row', { done: true }, '2026-12-10'), '2026-12-10')
  expect(d.targets['seated-row@8']).toMatchObject({ value: 37.5, reps: 10 })
})

test('undo restores everything, and goes away when the next workout begins', () => {
  const before = tick(fresh(), 'bench-press')
  expect(undoFinish(done(before))).toEqual(before)
  expect(tick(done(before), 'leg-press').undo).toBeNull()
})

test('undo keeps calendar and measurement changes made after finishing', () => {
  const after = { ...toggleActivity(done(tick(fresh(), 'bench-press')), '2026-12-05', 'dance'), measurements: [{ date: D, weightKg: 79 }] }
  const back = undoFinish(after)
  expect(back.sessions).toEqual([])
  expect(back.days).toEqual({ '2026-12-05': ['dance'] })
  expect(back.measurements).toEqual([{ date: D, weightKg: 79 }])
})

test('midnight', () => {
  const end = done(tick(fresh(), 'bench-press'), '2026-12-04')
  expect(end.sessions).toMatchObject([{ date: '2026-12-04', entries: [{ id: 'bench-press' }] }])
})

test('after a month off both next workouts are lighter, and the target changes only if ticked', () => {
  const last = '2026-11-03'
  const d: Data = {
    ...fresh(), sessions: [{ date: last, day: 'fullB', entries: [] }],
    targets: { 'bench-press@6': at(50, { last, good: 1 }), 'squat@6': at(60, { last }), 'seated-row@8': at(50, { last: '2026-11-01' }) },
  }
  expect(item(d, 'bench-press').planned).toBe(40)
  const end = done(tick(d, 'bench-press'))
  expect(end.targets['bench-press@6']).toMatchObject({ value: 40, reps: 7 })
  expect(end.targets['squat@6'].value).toBe(60)
  expect(item(end, 'seated-row', '2026-12-05').planned).toBe(40)
})

test('what was ticked before midnight is logged as shown', () => {
  const d = editItem(bench(addDays(D, -13), [addDays(D, -13)]), 'bench-press', { done: true })
  expect(done(d, addDays(D, 1)).sessions.at(-1)).toMatchObject({ date: addDays(D, 1), entries: [{ value: 50 }] })
  const climb = toggleActivity(tick(second(), 'seated-row'), addDays(D, 2), 'climbing')
  expect(done(climb, addDays(D, 1)).sessions.at(-1)!.entries[0].sets).toBe(2)
})

test('a workout begun but never ticked is gone the next day', () => {
  const d = swapToday(fresh(), 'squat', 'leg-press')
  expect(shown(d)[1]).toBe('leg-press')
  expect(shown(d, addDays(D, 1))[1]).toBe('squat')
  const next = editItem(d, 'bench-press', { done: true }, addDays(D, 1))
  expect([next.draft!.date, next.draft!.items[1]]).toEqual([addDays(D, 1), undefined])
})

const rec = { id: 9, minutes: 50, hr: 120 }

test('finishing an easier workout records the reduced sets', () =>
  expect(done(tick(setEasier(second(), true), 'leg-press')).sessions.at(-1)!.entries).toMatchObject([{ id: 'leg-press', sets: 1 }]))

test('attaching a recording keeps Undo', () => {
  const d = done(tick(fresh(), 'bench-press'))
  const withRec = attachRecording(d, 0, rec)
  expect(withRec.undo).not.toBeNull()
  expect(withRec).toEqual({ ...d, sessions: [{ ...d.sessions[0], garmin: rec }] })
  expect(attachRecording(withRec, 0, null)).toEqual(d)
  expect(attachRecording(d, 1, rec)).toBe(d)
})

test('Undo removes only the newest workout and keeps recordings on older ones', () => {
  const first = attachRecording(done(tick(fresh(), 'bench-press')), 0, rec)
  const end = attachRecording(done(tick(first, 'leg-press')), 1, { id: 10, minutes: 40 })
  expect(undoFinish(end).sessions).toEqual(first.sessions)
})

test('Undo without Garmin gives the same result as before', () => {
  const end = done(tick(tick(second(), 'leg-press'), 'seated-row'))
  expect(undoFinish(end)).toEqual({ ...end, ...end.undo, plan: { ...end.undo!.plan!, extrasSince: end.plan!.extrasSince }, undo: null })
})

test('uneven sets use the lowest result, pain never advances a target', () => {
  const work = [{ amount: 8, done: true }, { amount: 7, done: true }]
  const d = done(editItem(fresh(), 'bench-press', { work }))
  expect(d.sessions[0].entries[0]).toMatchObject({ reps: 7, amounts: [8, 7] })
  expect(done(editItem(fresh(), 'bench-press', { work, feedback: 'pain' })).targets).toEqual({ 'bench-press@6': { value: 32.5, good: 0, hard: 0, sessions: 0, last: D } })
})

test('mixed loads are kept in order without raising the target, warm-up alone is not work', () => {
  const base = editItem(fresh(), 'bench-press', { warmWeights: [20] })
  expect(finish(base, D)).toEqual({ error: 'nothingTicked' })
  const work = [{ amount: 8, weight: 40, done: true }, { amount: 6, weight: 35, done: true }]
  const result = done(editItem(base, 'bench-press', { work, feedback: 'easy' }))
  expect(result.sessions[0].entries[0]).toMatchObject({ weights: [40, 35], amounts: [8, 6], warmWeights: [20], sets: 2 })
  expect(result.targets).toEqual({})
})
