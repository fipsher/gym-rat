import { expect, test } from 'vitest'
import { addDays } from './dates'
import { buildPlan } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import { acceptHarder, acceptVariant, dismissNotice, offerVariants, rotateIfDue, saveWeek, updateProfile, upgradeSplit } from './plan'
import { at, D, done, editItem, fresh, planned, setShort, shown, swapForGood, tick } from './testing'
import type { Data, WeekDays } from './types'
import { todaysWorkout } from './view'
import { undoFinish } from './workout'

test('profile change mid-draft applies from the next workout', () => {
  const d = editItem(tick(fresh(), 'bench-press'), 'squat', { value: 12 })
  const changed = updateProfile(d, { ...shapeGlutes, pain: ['shoulder'] }, D)
  expect(todaysWorkout(changed, D)).toEqual(todaysWorkout(d, D))
  const next = done(changed)
  expect(next.sessions[0].entries).toMatchObject([{ id: 'bench-press', sets: 2, reps: 6, low: 6, value: 37.5, amounts: [6, 6] }])
  expect(todaysWorkout(next, D)).toMatchObject({ day: 'fullB', items: [{ reps: 10 }, {}, {}, {}, {}, {}, {}] })
})

test('a change of body weight alone keeps the plan', () => {
  const d = swapForGood(fresh(), 'squat', 'leg-press')
  expect(updateProfile(d, { ...strongClimber, weightKg: 70 }, '2027-01-01').plan).toEqual(d.plan)
})

test('two Hards at the bottom switch to the easier exercise', () => {
  const start: Data = { ...fresh(), targets: { 'hanging-knee-raise': at(5, { hard: 1 }) } }
  const end = done(editItem(start, 'hanging-knee-raise', { done: true, feedback: 'hard' }))
  expect(planned(end, 0).at(-1)).toBe('plank')
  expect(end.notices).toEqual([{ kind: 'easier', from: 'hanging-knee-raise', to: 'plank' }])
})

test('easier exercise already present: the next candidate instead', () => {
  const base = { ...fresh({ ...strongClimber, focus: ['climbing'] }, 3), sessions: [{ date: addDays(D, -1), day: 'legsCore' as const, entries: [] }] }
  expect(planned(base, 2).slice(-2)).toEqual(['dead-hang', 'scapular-pull-up'])
  const end = done(editItem({ ...base, targets: { 'scapular-pull-up': at(5, { hard: 1 }) } }, 'scapular-pull-up', { done: true, feedback: 'hard' }))
  expect(planned(end, 2).at(-1)).toBe('farmer-carry')
})

test('harder exercise is offered, then used only when accepted', () => {
  const end = done(tick({ ...fresh(), targets: { 'assisted-pull-up@6': at(2.5, { good: 1 }) } }, 'assisted-pull-up'))
  const n = { kind: 'offerHarder', from: 'assisted-pull-up', to: 'pull-up' } as const
  expect([end.notices, planned(end, 0)[2]]).toEqual([[n], 'assisted-pull-up'])
  const accepted = acceptHarder(end, n)
  expect([accepted.notices, planned(accepted, 0)[2]]).toEqual([[], 'pull-up'])
})

test('extras rotate after 56 days, main lifts stay', () => {
  const d = { ...fresh(), undo: fresh() as never, notices: [{ kind: 'rotated', from: 'a', to: 'b' }, { kind: 'easier', from: 'x', to: 'y' }] as Data['notices'] }
  const next = rotateIfDue(d, addDays(D, 56))
  const ids = (x: Data) => x.plan!.days.map(day => day.items.map(i => i.id))
  expect(next.plan!.extrasSince).toBe(addDays(D, 56))
  expect(next.plan!.days.map(day => day.items.filter(i => i.main).map(i => i.id))).toEqual(d.plan!.days.map(day => day.items.filter(i => i.main).map(i => i.id)))
  expect(planned(next, 0)[4]).toBe('rear-delt-fly')
  expect(next.notices).toContainEqual({ kind: 'rotated', from: 'lateral-raise', to: 'rear-delt-fly' })
  expect(next.notices.filter(n => n.kind === 'rotated').length).toBe(ids(next).flat().filter((id, i) => id !== ids(d).flat()[i]).length)
  expect([next.undo, next.notices.some(n => n.from === 'a'), next.notices.some(n => n.kind === 'easier')]).toEqual([null, false, true])
})

test('extras do not rotate before 56 days or while something is ticked', () => {
  const d = fresh()
  expect(rotateIfDue(d, addDays(D, 55))).toBe(d)
  const ticked = tick(d, 'bench-press')
  expect(rotateIfDue(ticked, addDays(D, 56))).toBe(ticked)
})

test('a new painful area replaces a workout begun with nothing ticked', () =>
  expect(shown(updateProfile(setShort(fresh(), false), { ...strongClimber, pain: ['shoulder'] }, D))).not.toContain('bench-press'))

test('Undo does not bring old extras back', () => {
  const end = { ...done(tick(fresh(), 'bench-press')), plan: { ...fresh().plan!, extrasSince: '2027-01-20' } }
  expect(undoFinish(end)).toMatchObject({ sessions: [], plan: { extrasSince: '2027-01-20' } })
})

const gym = (...days: number[]): WeekDays => ({ gym: days, climbing: [], dance: [], sport: [] })

test('a new week with another number of gym days rebuilds at once', () => {
  const n = { kind: 'offerHarder', from: 'assisted-pull-up', to: 'pull-up' } as const
  const d = saveWeek({ ...done(tick(fresh(), 'bench-press')), notices: [n] }, gym(0, 2, 4), '2026-12-07', D)
  expect(d.plan).toEqual(buildPlan(strongClimber, 3, [], D))
  expect([d.undo, d.notices, d.weeks, d.sessions.length]).toEqual([null, [], [{ from: '2026-12-07', days: gym(0, 2, 4) }], 1])
})

test('a new week with the same number keeps the plan, including From now on, and Undo', () => {
  const d = done(tick(swapForGood(fresh(), 'squat', 'leg-press'), 'leg-press'))
  const saved = saveWeek(d, gym(2, 5), '2026-12-07', D)
  expect([saved.plan, saved.undo, saved.weeks.length]).toEqual([d.plan, d.undo, 1])
})

test('a half-ticked workout survives a change to three gym days', () => {
  const d = tick(fresh(), 'bench-press')
  const saved = saveWeek(d, gym(0, 2, 4), '2026-12-07', D)
  expect(todaysWorkout(saved, D)).toEqual(todaysWorkout(d, D))
  const end = done(saved)
  expect(end.sessions).toMatchObject([{ day: 'fullA', entries: [{ id: 'bench-press' }] }])
  expect(todaysWorkout(end, D).day).toBe('legsCore')
})

test('a changed week replaces a begun workout with nothing ticked', () =>
  expect(todaysWorkout(saveWeek(editItem(fresh(), 'bench-press', { value: 50 }), gym(3), '2026-12-07', D), D).day).toBe('fullBody'))

test('a change of goals keeps the number of days from the calendar', () =>
  expect(updateProfile(saveWeek(fresh(), gym(0, 2, 4), '2026-12-07', D), shapeGlutes, D).plan!.days.map(x => x.theme)).toEqual(['legsCore', 'backArms', 'glutes']))

const LATER = addDays(D, 56)

const offered = (d: Data) => d.notices.filter(n => n.kind === 'variant').map(n => `${n.from}>${n.to}`)

test('offers a variant after 56 days', () => {
  const d = { ...fresh(), undo: fresh() as never }
  const next = offerVariants(d, LATER)
  expect(offered(next)).toEqual(['bench-press>dumbbell-bench-press', 'seated-row>one-arm-dumbbell-row'])
  expect([next.plan!.mainSince, next.undo, next.plan!.days]).toEqual([LATER, null, d.plan!.days])
  expect(offerVariants(d, addDays(D, 55))).toBe(d)
  expect(offerVariants(next, LATER)).toBe(next)
})

test('mainSince missing uses extrasSince; rotation keeps the old mainSince clock', () => {
  const d = fresh()
  const rotated = rotateIfDue(d, addDays(D, 56))
  expect(rotated.plan!.mainSince).toBe(D)
  expect(offered(offerVariants(rotated, LATER))).toHaveLength(2)
  expect(offerVariants({ ...d, plan: { ...d.plan!, mainSince: addDays(D, 40) } }, LATER)).toMatchObject({ plan: { mainSince: addDays(D, 40) } })
})

test('no offer for a painful or swapped-out variant', () => {
  const seated = (d: Data) => offered(offerVariants(d, LATER))
  const base = { ...fresh(), swappedOut: ['leg-press', 'dumbbell-bench-press'] }
  expect(seated(base)).toContain('seated-row>one-arm-dumbbell-row')
  expect(seated({ ...base, profile: { ...strongClimber, pain: ['lowerBack'] } })).not.toContain('seated-row>one-arm-dumbbell-row')
  expect(offered(offerVariants(fresh(), LATER)).some(n => n.startsWith('seated-row'))).toBe(true)
  expect(offered(offerVariants({ ...fresh(), swappedOut: ['one-arm-dumbbell-row'] }, LATER)).some(n => n.startsWith('seated-row'))).toBe(false)
})

test('nothing changes while something is ticked, even from another day', () => {
  const ticked = tick(fresh(), 'bench-press')
  expect(offerVariants(ticked, LATER)).toBe(ticked)
  expect(rotateIfDue(ticked, addDays(D, 56))).toBe(ticked)
  const old = { ...ticked, draft: { ...ticked.draft!, date: addDays(D, -3) } }
  expect(offerVariants(old, LATER)).toBe(old)
  expect(rotateIfDue(old, LATER)).toBe(old)
})

test('an untouched draft is dropped when rotation or an offer changes the plan', () => {
  const untouched = { ...fresh(), draft: { ...tick(fresh(), 'bench-press').draft!, items: {} } }
  expect(untouched.draft).not.toBeNull()
  expect(rotateIfDue(untouched, addDays(D, 56)).draft).toBeNull()
  expect(offerVariants(untouched, LATER).draft).toBeNull()
})

test('accept swaps the lift where free; keep leaves the plan', () => {
  const d = offerVariants(fresh(), LATER)
  const n = d.notices.find(x => x.from === 'seated-row')!
  const next = acceptVariant({ ...d, undo: fresh() as never }, n)
  expect([next.plan!.days[1].items.some(i => i.id === 'one-arm-dumbbell-row'), next.plan!.days[1].items.some(i => i.id === 'seated-row'), next.undo]).toEqual([true, false, null])
  expect(next.notices.some(x => x.from === 'seated-row')).toBe(false)
  expect(next.notices).toHaveLength(d.notices.length - 1)
  const kept = dismissNotice(d, n)
  expect([kept.plan, kept.notices.some(x => x.from === 'seated-row')]).toEqual([d.plan, false])
})

test('Undo never brings a variant offer back', () => {
  const end = { ...done(tick(fresh(), 'bench-press')), plan: { ...fresh().plan!, mainSince: LATER } }
  expect(undoFinish(end).plan!.mainSince).toBe(LATER)
})

test('no variant offer when the variant sits on another day', () => {
  const d = fresh({ ...shapeGlutes, focus: ['glutes'] }, 3)
  const o = offerVariants(d, LATER).notices.filter(n => n.kind === 'variant')
  expect(o.filter(a => o.some(b => b.from === a.to))).toEqual([])
  expect(o.every(a => !d.plan!.days.some(x => x.items.some(i => i.id === a.to)))).toBe(true)
})

test('accepting a variant removes it from swappedOut', () => {
  const d = { ...fresh(), swappedOut: ['leg-press'] }
  expect(acceptVariant(d, { kind: 'variant', from: 'squat', to: 'leg-press' } as never).swappedOut).toEqual([])
})

test('partial work persists across midnight, short mode, rotation and a new profile', () => {
  const d = editItem(fresh(), 'lateral-raise', { work: [{ amount: 14, done: true }, { amount: 12, done: false }] })
  const changed = updateProfile(setShort(d, true), shapeGlutes, D)
  expect(rotateIfDue(changed, addDays(D, 60))).toBe(changed)
  expect(done(changed, addDays(D, 1)).sessions[0].entries[0]).toMatchObject({ id: 'lateral-raise', sets: 1, amounts: [14] })
})

test('old split upgrades between sessions and keeps undo and checked work', () => {
  const old = fresh()
  old.plan!.days[0].theme = 'chestShouldersArms'
  old.plan!.days[1].theme = 'backLegs'
  const started = editItem(old, 'bench-press', { warmWeights: [20] })
  expect(upgradeSplit(started, D)).toBe(started)
  const result = upgradeSplit(done(tick(started, 'bench-press')), D)
  expect(result.plan!.days.map(x => x.theme)).toEqual(['fullA', 'fullB'])
  expect(undoFinish(result).draft!.items[0]).toMatchObject({ done: true, warmWeights: [20] })
})
