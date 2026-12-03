import { expect, test } from 'vitest'
import { emptyData } from './data'
import { addDays } from './dates'
import { shapeGlutes, strongClimber } from './fixtures'
import { nextLetter, toggleActivity } from './schedule'
import { buildPlan } from './select'
import type { Data, DraftItem, Profile, Slot, Target } from './types'
import * as w from './workout'
import { acceptExtras, acceptHarder, declineExtras, finish, optionsFor, previewWorkout, todaysWorkout, undoFinish, updateProfile } from './workout'

const D = '2026-12-03'
const editItem = (d: Data, slot: Slot, patch: Partial<DraftItem>, date = D) => w.editItem(d, slot, patch, date)
const setShort = (d: Data, short: boolean) => w.setShort(d, short, D)
const swapToday = (d: Data, slot: Slot, id: string) => w.swapToday(d, slot, id, D)
const swapForGood = (d: Data, slot: Slot, id: string) => w.swapForGood(d, slot, id, D)
const fresh = (p: Profile = strongClimber): Data => ({ ...emptyData('en'), profile: p, plan: buildPlan(p, [], D) })
const at = (value: number, more: Partial<Target> = {}): Target => ({ value, good: 0, hard: 0, sessions: 5, last: D, ...more })
const tick = (d: Data, slot: Slot) => editItem(d, slot, { done: true })
const done = (d: Data, date = D) => { const r = finish(d, date); if ('error' in r) throw new Error(r.error); return r.data }
const item = (d: Data, slot: Slot, date = D) => todaysWorkout(d, date).items.find(i => i.slot === slot)!

test('finish logs only ticked', () => {
  const d = done(tick(tick(fresh(), 'legs'), 'push'))
  expect(d.sessions).toEqual([{ date: D, letter: 'A', entries: [{ id: 'squat', sets: 2, reps: 6, value: 42.5 }, { id: 'bench-press', sets: 3, reps: 6, value: 37.5 }] }])
  expect(nextLetter(d)).toBe('B')
  expect(Object.keys(d.targets).sort()).toEqual(['bench-press@6', 'squat@6'])
  expect(d.draft).toBeNull()
})

test('nothing ticked', () => {
  expect(finish(fresh(), D)).toEqual({ error: 'nothingTicked' })
  expect(finish(editItem(fresh(), 'legs', { value: 50 }), D)).toEqual({ error: 'nothingTicked' })
})

test('unchanged tick stores the planned value', () =>
  expect(done(tick(fresh(), 'push')).targets['bench-press@6']).toEqual({ value: 37.5, good: 1, hard: 0, sessions: 1, last: D }))

test('a changed weight is logged and becomes the base; warm-up follows it', () => {
  const d = editItem(fresh(), 'push', { done: true, value: 60 })
  expect(item(d, 'push')).toMatchObject({ planned: 37.5, value: 60, changed: true, learning: true })
  expect(item(d, 'push').warmUp.map(w => w.weight)).toEqual([25, 35, 47.5])
  expect(done(d).targets['bench-press@6'].value).toBe(60)
})

test('lighter day takes one set off pulling and grip only, same weight', () => {
  const d = toggleActivity(fresh(), addDays(D, 1), 'climbing')
  const sets = (x: Data) => Object.fromEntries(todaysWorkout(x, D).items.map(i => [i.slot, i.sets]))
  expect(sets(fresh())).toEqual({ legs: 2, push: 3, pull: 3, focus1: 3, focus2: 3, core: 2 })
  expect(sets(d)).toEqual({ legs: 2, push: 3, pull: 2, focus1: 2, focus2: 2, core: 1 })
  expect(item(d, 'pull').value).toBe(item(fresh(), 'pull').value)
  expect(todaysWorkout(d, D).lighter).toEqual(['pull', 'grip'])
  expect(todaysWorkout(fresh(), D).lighter).toEqual([])
})

test('two goods on lighter days still progress', () => {
  let d = toggleActivity(toggleActivity(fresh(), '2026-12-04', 'climbing'), '2026-12-11', 'climbing')
  d = done(tick(d, 'pull'), D)
  d = done(tick(d, 'legs'), '2026-12-07')
  d = done(tick(d, 'pull'), '2026-12-10')
  expect(d.targets['seated-row@6'].value).toBe(40)
})

test('undo restores everything, and goes away when the next workout begins', () => {
  const before = tick(fresh(), 'legs')
  expect(undoFinish(done(before))).toEqual(before)
  expect(tick(done(before), 'legs').undo).toBeNull()
})

test('undo keeps calendar and measurement changes made after finishing', () => {
  const after = { ...toggleActivity(done(tick(fresh(), 'legs')), '2026-12-05', 'dance'), measurements: [{ date: D, weightKg: 79 }] }
  const back = undoFinish(after)
  expect(back.sessions).toEqual([])
  expect(back.days).toEqual({ '2026-12-05': ['dance'] })
  expect(back.measurements).toEqual([{ date: D, weightKg: 79 }])
})

test('swap today leaves the plan alone and logs the new exercise', () => {
  const d = swapToday(editItem(fresh(), 'legs', { done: true, value: 50 }), 'legs', 'leg-press')
  expect(item(d, 'legs')).toMatchObject({ done: false, changed: false })
  const end = done(tick(d, 'legs'))
  expect(end.plan).toEqual(fresh().plan)
  expect(end.sessions[0].entries.map(e => e.id)).toEqual(['leg-press'])
})

test('swap for good survives a rebuild, and can be taken back', () => {
  const d = swapForGood(tick(fresh(), 'push'), 'legs', 'leg-press')
  expect([d.plan!.A.legs, item(d, 'legs').ex.id, d.swappedOut]).toEqual(['leg-press', 'leg-press', ['squat']])
  expect(item(d, 'push').done).toBe(true)
  expect(updateProfile(d, { ...strongClimber, style: 'shape' }, D).plan!.A.legs).toBe('goblet-squat')
  expect(swapForGood(d, 'legs', 'squat').swappedOut).toEqual(['leg-press'])
})

test('swap options never lead to the same exercise twice', () => {
  const d = swapToday(fresh(), 'focus1', 'lateral-raise')
  expect(optionsFor(d, 'focus1', D)).toContain('assisted-pull-up')
  expect(optionsFor(d, 'focus1', D)).not.toContain('lateral-raise')
  expect(optionsFor(d, 'focus2', D)).not.toContain('assisted-pull-up')
  expect(optionsFor(d, 'focus2', D)).not.toContain('lateral-raise')
})

test('profile change mid-draft applies from the next workout', () => {
  const d = editItem(tick(fresh(), 'push'), 'legs', { value: 50 })
  const changed = updateProfile(d, { ...shapeGlutes, pain: ['shoulder'] }, D)
  expect(todaysWorkout(changed, D)).toEqual(todaysWorkout(d, D))
  const next = done(changed)
  expect(next.sessions[0].entries).toEqual([{ id: 'bench-press', sets: 3, reps: 6, value: 37.5 }])
  expect(todaysWorkout(next, D).items[0].reps).toBe(10)
  expect(next.plan!.B.focus1).toBe('hammer-curl')
})

test('a change of body weight alone keeps the plan', () => {
  const d = swapForGood(fresh(), 'legs', 'leg-press')
  expect(updateProfile(d, { ...strongClimber, weightKg: 70 }, '2027-01-01').plan).toEqual(d.plan)
})

test('midnight', () => {
  const end = done(tick(fresh(), 'legs'), '2026-12-04')
  expect(end.sessions).toMatchObject([{ date: '2026-12-04', entries: [{ id: 'squat' }] }])
})

test('two Hards at the bottom switch to the easier exercise', () => {
  const start: Data = { ...fresh(), targets: { 'hanging-knee-raise': at(5, { hard: 1 }) } }
  const end = done(editItem(start, 'core', { done: true, feedback: 'hard' }))
  expect(end.plan!.A.core).toBe('plank')
  expect(end.notices).toEqual([{ kind: 'easier', from: 'hanging-knee-raise', to: 'plank' }])
})

test('easier exercise already present: the next candidate instead', () => {
  const base = fresh({ ...strongClimber, focus: ['climbing'] })
  expect([base.plan!.A.focus1, base.plan!.A.focus2]).toEqual(['dead-hang', 'scapular-pull-up'])
  const end = done(editItem({ ...base, targets: { 'scapular-pull-up': at(5, { hard: 1 }) } }, 'focus2', { done: true, feedback: 'hard' }))
  expect(end.plan!.A.focus2).toBe('wrist-extension')
})

test('harder exercise is offered, then used only when accepted', () => {
  const start: Data = { ...fresh(), targets: { 'assisted-pull-up@10': at(2.5, { good: 1 }) } }
  const end = done(tick(start, 'focus1'))
  const n = { kind: 'offerHarder', from: 'assisted-pull-up', to: 'pull-up' } as const
  expect([end.notices, end.plan!.A.focus1]).toEqual([[n], 'assisted-pull-up'])
  expect(acceptHarder(end, n)).toMatchObject({ notices: [], plan: { A: { focus1: 'pull-up' } } })
})

test('after a month off both next workouts are lighter, and the target changes only if ticked', () => {
  const last = '2026-11-03'
  const d: Data = {
    ...fresh(), sessions: [{ date: last, letter: 'B', entries: [] }],
    targets: { 'bench-press@6': at(50, { last, good: 1 }), 'squat@6': at(60, { last }), 'lat-pulldown@6': at(50, { last: '2026-11-01' }) },
  }
  expect(item(d, 'push').planned).toBe(40)
  const end = done(tick(d, 'push'))
  expect(end.targets['bench-press@6']).toMatchObject({ value: 40, good: 1 })
  expect(end.targets['squat@6'].value).toBe(60)
  expect(todaysWorkout(end, '2026-12-05').items.find(i => i.slot === 'pull')).toMatchObject({ ex: { id: 'lat-pulldown' }, planned: 40 })
})

test('regular training with one exercise unticked for weeks is not a break', () => {
  const dates = ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28']
  const d: Data = { ...fresh(), sessions: dates.map(date => ({ date, letter: 'B', entries: [] })), targets: { 'bench-press@6': at(50, { last: '2026-11-01' }) } }
  expect(item(d, 'push').planned).toBe(50)
})

test('short on time hides the last two, but never a ticked one', () => {
  const slots = (d: Data) => todaysWorkout(d, D).items.map(i => i.slot)
  expect(slots(setShort(fresh(), true))).toEqual(['legs', 'push', 'pull', 'focus1'])
  expect(slots(setShort(tick(fresh(), 'core'), true))).toEqual(['legs', 'push', 'pull', 'focus1', 'core'])
})

test('preview ignores the workout in progress', () => {
  const d = swapToday(tick(fresh(), 'push'), 'legs', 'leg-press')
  expect(previewWorkout(d, 'A', D, D).items.map(i => [i.ex.id, i.done])).toContainEqual(['squat', false])
})

test('extras: accept changes the plan, decline only waits', () => {
  expect(acceptExtras(fresh(), '2027-01-20').plan!.A.focus1).toBe('lateral-raise')
  expect(declineExtras(fresh(), '2027-01-20').plan).toEqual({ ...fresh().plan, extrasSince: '2027-01-20' })
})

test('a slot nothing fits is reported', () => {
  const p: Profile = { ...strongClimber, pain: ['knee', 'lowerBack', 'shoulder', 'elbow', 'wrist', 'fingers'] }
  expect(todaysWorkout(fresh(p), D).missing).toEqual(['push', 'core'])
})

const bench = (last: string, dates: string[], more: Partial<Target> = {}): Data =>
  ({ ...fresh(), targets: { 'bench-press@6': at(50, { last, ...more }) }, sessions: dates.map(date => ({ date, letter: 'B', entries: [] })) })

test('a workout dated in the future is not a break', () => {
  for (const ahead of [20, 60]) expect(item(bench(addDays(D, ahead), [addDays(D, ahead)]), 'push')).toMatchObject({ planned: 50, learning: false })
  expect(item(bench(addDays(D, -2), [addDays(D, -2), '2027-03-01']), 'push').planned).toBe(50)
})

test('an exercise not done for 12 weeks restarts lighter even when training went on', () => {
  const weekly = Array.from({ length: 12 }, (_, i) => addDays(D, -84 + 7 * i))
  expect(item(bench(addDays(D, -84), weekly), 'push')).toMatchObject({ planned: 35, learning: true })
  expect(item(bench(addDays(D, -83), weekly), 'push').planned).toBe(50)
})

test('a new painful area replaces a workout begun with nothing ticked', () => {
  const begun = setShort(fresh(), false)
  expect(item(updateProfile(begun, { ...strongClimber, pain: ['shoulder'] }, D), 'push')?.ex.id).not.toBe('bench-press')
})

test('what was ticked before midnight is logged as shown', () => {
  const d = editItem(bench(addDays(D, -13), [addDays(D, -13)]), 'push', { done: true })
  expect(done(d, addDays(D, 1)).sessions.at(-1)).toMatchObject({ date: addDays(D, 1), entries: [{ value: 50 }] })
  const climb = toggleActivity(tick(fresh(), 'pull'), addDays(D, 2), 'climbing')
  expect(done(climb, addDays(D, 1)).sessions[0].entries[0].sets).toBe(3)
})

test('a workout begun but never ticked is gone the next day', () => {
  const d = swapToday(fresh(), 'legs', 'leg-press')
  expect(item(d, 'legs').ex.id).toBe('leg-press')
  expect(item(d, 'legs', addDays(D, 1)).ex.id).toBe('squat')
  const next = editItem(d, 'push', { done: true }, addDays(D, 1))
  expect([next.draft!.date, next.draft!.items.legs]).toEqual([addDays(D, 1), undefined])
})

test('a preview of a later day assumes training goes on', () => {
  const d = bench(addDays(D, -2), [addDays(D, -2)])
  const push = (date: string) => previewWorkout(d, 'A', date, D).items.find(i => i.slot === 'push')!.planned
  expect([push(addDays(D, 15)), push(addDays(D, 60))]).toEqual([50, 50])
})

test('keeping the extras does not take Undo away, and Undo does not ask again', () => {
  const end = declineExtras(done(tick(fresh(), 'legs')), '2027-01-20')
  expect(undoFinish(end)).toMatchObject({ sessions: [], plan: { extrasSince: '2027-01-20' } })
})
