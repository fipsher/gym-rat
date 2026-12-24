import { expect, test } from 'vitest'
import { byId, exercises } from './catalogue'
import { emptyData } from './data'
import { addDays } from './dates'
import { buildPlan } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import { nextDay, toggleActivity } from './schedule'
import type { Data, DraftItem, Profile, Target, WeekDays } from './types'
import * as w from './workout'
import { acceptHarder, acceptVariant, attachRecording, dayMuscles, finish, optionsFor, offerVariants, previewWorkout, rotateIfDue, saveWeek, todaysWorkout, undoFinish, updateProfile } from './workout'

const D = '2026-12-03'
const fresh = (p: Profile = strongClimber, n = 2): Data => ({ ...emptyData('en'), profile: p, plan: buildPlan(p, n, [], D) })
/** Day 2 of the plan is next: back, legs & grip for strongClimber. */
const second = (d: Data = fresh()): Data => ({ ...d, sessions: [{ date: addDays(D, -2), day: d.plan!.days[0].theme, entries: [] }] })
const index = (d: Data, id: string, date = D) => todaysWorkout(d, date).items.find(i => i.ex.id === id)!.index
const editItem = (d: Data, id: string, patch: Partial<DraftItem>, date = D) => w.editItem(d, index(d, id, date), patch, date)
const setShort = (d: Data, short: boolean) => w.setShort(d, short, D)
const swapToday = (d: Data, from: string, to: string) => w.swapToday(d, index(d, from), to, D)
const swapForGood = (d: Data, from: string, to: string) => w.swapForGood(d, index(d, from), to, D)
const options = (d: Data, id: string) => optionsFor(d, index(d, id), D)
const at = (value: number, more: Partial<Target> = {}): Target => ({ value, good: 0, hard: 0, sessions: 5, last: D, ...more })
const tick = (d: Data, id: string) => editItem(d, id, { done: true })
const done = (d: Data, date = D) => { const r = finish(d, date); if ('error' in r) throw new Error(r.error); return r.data }
const item = (d: Data, id: string, date = D) => todaysWorkout(d, date).items.find(i => i.ex.id === id)!
const shown = (d: Data, date = D) => todaysWorkout(d, date).items.map(i => i.ex.id)
const planned = (d: Data, n: number) => d.plan!.days[n].items.map(i => i.id)

test('finish logs only ticked', () => {
  const d = done(tick(tick(fresh(), 'bench-press'), 'lateral-raise'))
  expect(d.sessions).toEqual([{ date: D, day: 'fullA', entries: [{ id: 'bench-press', sets: 2, reps: 6, low: 6, value: 37.5, amounts: [6, 6] }, { id: 'lateral-raise', sets: 2, reps: 12, low: 12, value: 4, amounts: [12, 12] }] }])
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

test('old target without reps starts at the bottom', () =>
  expect(item({ ...fresh(), targets: { 'bench-press@6': at(50) } }, 'bench-press')).toMatchObject({ reps: 6, low: 6 }))
test('reps outside the range are clamped', () =>
  expect(item({ ...fresh(), targets: { 'bench-press@6': at(50, { reps: 12 }) } }, 'bench-press').reps).toBe(8))
test('a restart resets reps', () => {
  const last = addDays(D, -60)
  const d: Data = { ...fresh(), targets: { 'bench-press@6': at(50, { reps: 8, last }) }, sessions: [{ date: last, day: 'fullB', entries: [] }] }
  expect(item(d, 'bench-press').reps).toBe(6)
})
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

test('lighter day takes one set off pulling and grip only, same weight', () => {
  const d = toggleActivity(second(), addDays(D, 1), 'climbing')
  const sets = (x: Data) => Object.fromEntries(todaysWorkout(x, D).items.map(i => [i.ex.id, i.sets]))
  expect(sets(second())).toEqual({ 'leg-press': 2, 'incline-dumbbell-press': 2, 'seated-row': 2, 'seated-dumbbell-press': 2, 'lying-leg-curl': 2, 'bicep-curl': 2, 'dead-hang': 2 })
  expect(sets(d)).toEqual({ 'leg-press': 2, 'incline-dumbbell-press': 2, 'seated-row': 1, 'seated-dumbbell-press': 2, 'lying-leg-curl': 2, 'bicep-curl': 1, 'dead-hang': 1 })
  expect(item(d, 'seated-row').value).toBe(item(second(), 'seated-row').value)
  expect(todaysWorkout(d, D).lighter).toEqual(['pull', 'grip'])
  expect(todaysWorkout(second(), D).lighter).toEqual([])
})

test('dance tomorrow keeps both full-body days in sync and only reduces leg sets', () => {
  for (const day of [0, 1]) {
    const plan = fresh({ ...shapeGlutes, pain: ['knee'] })
    const normal = previewWorkout(plan, day, D, D)
    const dance = previewWorkout(toggleActivity(plan, addDays(D, 1), 'dance'), day, D, D)
    expect(dance.day).toBe(previewWorkout(fresh(strongClimber), day, D, D).day)
    expect(dance.lighter).toEqual(['legs'])
    expect(dance.items.map(i => [i.ex.id, i.value, i.sets])).toEqual(normal.items.map(i =>
      [i.ex.id, i.value, i.ex.tags.includes('legs') ? Math.max(1, i.sets - 1) : i.sets]))
  }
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

test('swap today leaves the plan alone and logs the new exercise', () => {
  const d = swapToday(editItem(fresh(), 'squat', { done: true, value: 50 }), 'squat', 'leg-press')
  expect(item(d, 'leg-press')).toMatchObject({ done: false, changed: false })
  const end = done(tick(d, 'leg-press'))
  expect(end.plan).toEqual(fresh().plan)
  expect(end.sessions.at(-1)!.entries.map(e => e.id)).toEqual(['leg-press'])
})

test('swap for good survives a rebuild, and can be taken back', () => {
  const d = swapForGood(tick(fresh(), 'bench-press'), 'squat', 'leg-press')
  expect([planned(d, 0)[1], shown(d)[1], d.swappedOut]).toEqual(['leg-press', 'leg-press', ['squat']])
  expect(item(d, 'bench-press').done).toBe(true)
  expect(planned(updateProfile(d, { ...strongClimber, style: 'shape' }, D), 0)[1]).toBe('goblet-squat')
  expect(swapForGood(d, 'leg-press', 'squat').swappedOut).toEqual(['leg-press'])
})

test('From now on changes only its own day of the plan', () => {
  const before = second(fresh(strongClimber, 4))
  const d = swapForGood({ ...before, sessions: [] }, 'tricep-pushdown', 'overhead-tricep-extension')
  expect(planned(d, 0)).toContain('overhead-tricep-extension')
  expect(d.plan!.days.slice(1)).toEqual(before.plan!.days.slice(1))
})

test('From now on when the day is gone changes the workout in progress and the swapped-out list', () => {
  const changed = updateProfile(tick(fresh(), 'bench-press'), shapeGlutes, D)
  const d = swapForGood(changed, 'squat', 'leg-press')
  expect([shown(d)[1], d.swappedOut, d.plan]).toEqual(['leg-press', ['squat'], changed.plan])
})

test('swap options never lead to the same exercise twice', () => {
  const start = { ...fresh({ ...shapeGlutes, focus: ['glutes'] }, 3), sessions: [{ date: addDays(D, -1), day: 'backArms' as const, entries: [] }] }
  expect(shown(start).slice(3, 5)).toEqual(['cable-kickback', 'hip-abduction-machine'])
  const d = swapToday(start, 'cable-kickback', 'glute-bridge')
  expect(options(d, 'glute-bridge')).toContain('cable-kickback')
  expect(options(d, 'glute-bridge')).not.toContain('glute-bridge')
  const second = options(d, 'hip-abduction-machine')
  expect(second.length).toBeGreaterThan(0)
  for (const id of ['cable-kickback', 'glute-bridge']) expect(second).not.toContain(id)
})

test('a From now on swap can be taken back on the Swap page, also where there is only one other exercise', () => {
  const d = swapForGood(second(fresh(shapeGlutes)), 'bicep-curl', 'hammer-curl')
  expect(options(d, 'hammer-curl')[0]).toBe('bicep-curl')
  expect(options(d, 'hammer-curl')).toContain('machine-row')
  expect(swapForGood(d, 'hammer-curl', 'bicep-curl').swappedOut).toEqual(['hammer-curl'])
  expect(options(swapForGood(fresh(), 'squat', 'leg-press'), 'leg-press')).not.toContain('squat') // other squats are left
})

test('profile change mid-draft applies from the next workout', () => {
  const d = editItem(tick(fresh(), 'bench-press'), 'squat', { value: 12 })
  const changed = updateProfile(d, { ...shapeGlutes, pain: ['shoulder'] }, D)
  expect(todaysWorkout(changed, D)).toEqual(todaysWorkout(d, D))
  const next = done(changed)
  expect(next.sessions[0].entries).toEqual([{ id: 'bench-press', sets: 2, reps: 6, low: 6, value: 37.5, amounts: [6, 6] }])
  expect(todaysWorkout(next, D)).toMatchObject({ day: 'fullB', items: [{ reps: 10 }, {}, {}, {}, {}, {}, {}] })
})

test('a change of body weight alone keeps the plan', () => {
  const d = swapForGood(fresh(), 'squat', 'leg-press')
  expect(updateProfile(d, { ...strongClimber, weightKg: 70 }, '2027-01-01').plan).toEqual(d.plan)
})

test('midnight', () => {
  const end = done(tick(fresh(), 'bench-press'), '2026-12-04')
  expect(end.sessions).toMatchObject([{ date: '2026-12-04', entries: [{ id: 'bench-press' }] }])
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

test('regular training with one exercise unticked for weeks is not a break', () =>
  expect(item(bench('2026-11-01', ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28']), 'bench-press').planned).toBe(50))

test('both short days stay full-body, with legs and chest first then rows on the balanced plan', () => {
  const balanced = fresh({ ...strongClimber, focus: ['allRound'] })
  expect(shown(balanced).slice(0, 2)).toEqual(['squat', 'bench-press'])
  expect(shown(second(balanced))[0]).toBe('seated-row')
  for (const plan of [balanced, fresh(), fresh(shapeGlutes)]) {
    for (const day of [plan, second(plan)]) {
      const short = setShort(tick(day, shown(day)[0]), true)
      const items = todaysWorkout(short, D).items
      expect(items[0].done).toBe(true)
      expect(items.flatMap(i => i.ex.tags)).toEqual(expect.arrayContaining(['legs', 'push', 'pull']))
    }
  }
})

test('short on time keeps the first four, and anything ticked', () => {
  const four = ['bench-press', 'squat', 'assisted-pull-up', 'romanian-deadlift']
  expect(shown(setShort(fresh(), true))).toEqual(four)
  expect(shown(setShort(tick(fresh(), 'hanging-knee-raise'), true))).toEqual([...four, 'hanging-knee-raise'])
})

test('preview ignores the workout in progress', () => {
  const d = swapToday(tick(fresh(), 'bench-press'), 'lateral-raise', 'rear-delt-fly')
  const p = previewWorkout(d, 0, D, D)
  expect([p.day, p.items.map(i => [i.ex.id, i.done])[4], p.items[0].done]).toEqual(['fullA', ['lateral-raise', false], false])
  expect(previewWorkout(d, 1, D, D).day).toBe('fullB')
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

test('missing lists places with no exercise', () => {
  const p: Profile = { ...strongClimber, pain: ['knee', 'lowerBack', 'shoulder', 'elbow', 'wrist', 'fingers'] }
  const d = fresh(p)
  d.plan!.days[0].items.at(-1)!.id = null
  expect(todaysWorkout(d, D)).toMatchObject({ missing: ['hangingCore'], adjusted: true })
  expect(todaysWorkout(fresh(), D).missing).toEqual([])
})

test('adjusted only with pain and an exercise from the fill list', () => {
  const adjusted = (p: Profile, swappedOut: string[] = []) =>
    todaysWorkout({ ...fresh(), profile: p, plan: buildPlan(p, 2, swappedOut, D) }, D).adjusted
  const legs: Profile = { ...shapeGlutes, focus: ['legs'] }
  expect([adjusted({ ...strongClimber, pain: ['shoulder'] }), adjusted({ ...strongClimber, pain: ['fingers'] }), adjusted(strongClimber), adjusted(legs, ['standing-calf-raise'])])
    .toEqual([true, true, false, false])
})

test('grip is named only with the Climbing goal and grip work', () => {
  const grip = (p: Profile, n = 1) => previewWorkout(fresh(p), n, D, D).grip
  expect([grip(strongClimber), grip(strongClimber, 0), grip({ ...strongClimber, focus: ['back'] }), grip({ ...strongClimber, focus: ['back'], pain: ['shoulder', 'elbow'] })])
    .toEqual([true, false, false, false])
})

const bench = (last: string, dates: string[], more: Partial<Target> = {}): Data =>
  ({ ...fresh(), targets: { 'bench-press@6': at(50, { last, ...more }) }, sessions: dates.map(date => ({ date, day: 'fullB', entries: [] })) })

test('a workout dated in the future is not a break', () => {
  for (const ahead of [20, 60]) expect(item(bench(addDays(D, ahead), [addDays(D, ahead)]), 'bench-press')).toMatchObject({ planned: 50, learning: false })
  expect(item(bench(addDays(D, -2), [addDays(D, -2), '2027-03-01']), 'bench-press').planned).toBe(50)
})

test('an exercise not done for 12 weeks restarts lighter even when training went on', () => {
  const weekly = Array.from({ length: 12 }, (_, i) => addDays(D, -84 + 7 * i))
  expect(item(bench(addDays(D, -84), weekly), 'bench-press')).toMatchObject({ planned: 35, learning: true })
  expect(item(bench(addDays(D, -83), weekly), 'bench-press').planned).toBe(50)
})

test('a new painful area replaces a workout begun with nothing ticked', () =>
  expect(shown(updateProfile(setShort(fresh(), false), { ...strongClimber, pain: ['shoulder'] }, D))).not.toContain('bench-press'))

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

test('a preview of a later day assumes training goes on', () => {
  const d = bench(addDays(D, -2), [addDays(D, -2)])
  const push = (date: string) => previewWorkout(d, 0, date, D).items[0].planned
  expect([push(addDays(D, 15)), push(addDays(D, 60))]).toEqual([50, 50])
})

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

test('the day summary ranks muscles by sets', () => {
  const legs = fresh(shapeGlutes)
  expect(dayMuscles(todaysWorkout(legs, D).items)).toEqual({ mostly: ['gluteal', 'quadriceps', 'hamstring'], also: ['triceps', 'upper-back'] })
  const chest = dayMuscles(todaysWorkout(fresh(), D).items.slice(0, 1)).mostly
  expect([...chest].sort()).toEqual(['chest', 'front-deltoids', 'triceps'])
  const [calf] = todaysWorkout(fresh({ ...shapeGlutes, focus: ['legs'] }), D).items.filter(i => i.ex.id === 'standing-calf-raise')
  expect(dayMuscles([calf])).toEqual({ mostly: ['calves'], also: [] })
})

test('the day summary changes with a swap', () => {
  const muscles = (d: Data) => dayMuscles(todaysWorkout(d, D).items)
  const d = fresh(shapeGlutes)
  expect(muscles(d).mostly).toContain('quadriceps')
  expect(muscles(swapToday(d, 'squat', 'seated-leg-curl')).mostly).not.toContain('quadriceps')
})

const setEasier = (d: Data, on: boolean) => w.setEasier(d, on, D)
const sets = (x: Data) => Object.fromEntries(todaysWorkout(x, D).items.map(i => [i.ex.id, i.sets]))
const rec = { id: 9, minutes: 50, hr: 120 }

test('easier takes one set off each exercise, never below 1, same weights', () => {
  const d = setEasier(second(), true)
  expect(sets(d)).toEqual({ 'leg-press': 1, 'incline-dumbbell-press': 1, 'seated-row': 1, 'seated-dumbbell-press': 1, 'lying-leg-curl': 1, 'bicep-curl': 1, 'dead-hang': 1 })
  expect(todaysWorkout(d, D).items.map(i => [i.value, i.warmUp])).toEqual(todaysWorkout(second(), D).items.map(i => [i.value, i.warmUp]))
  expect(d.draft!.easier).toBe(true)
  expect('easier' in setEasier(d, false).draft!).toBe(false)
  expect(sets(setEasier(d, false))).toEqual(sets(second()))
})

test('easier does not stack with the lighter day before climbing', () => {
  const d = setEasier(toggleActivity(second(), addDays(D, 1), 'climbing'), true)
  expect(sets(d)).toEqual({ 'leg-press': 1, 'incline-dumbbell-press': 1, 'seated-row': 1, 'seated-dumbbell-press': 1, 'lying-leg-curl': 1, 'bicep-curl': 1, 'dead-hang': 1 })
})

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
  const kept = w.dismissNotice(d, n)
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

test('swap choices: three suggestions, other equipment first, and everything that does not hurt', () => {
  const d: Data = { ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, 2, [], D) }
  const { items } = todaysWorkout(d, D)
  for (const i of items) {
    const { suggested, all } = w.swapChoices(d, i.index, D)
    expect(suggested).toHaveLength(3)
    expect(suggested.some(id => items.some(x => x.ex.id === id))).toBe(false)
    expect(all.length).toBeGreaterThan(20)
    if (i.ex.kind === 'M') expect(byId[suggested[0]].kind).not.toBe('M')
  }
})

test('two weekly visits cover pressing, pulling and lower body for both onboarding profiles', () => {
  const returning: Profile = { ...strongClimber, heightCm: 179, weightKg: 65, experience: 2, focus: ['upper', 'back', 'climbing'] }
  const beginner: Profile = { ...shapeGlutes, birthday: '1999-01-01', heightCm: 165, experience: 0, pain: ['knee'] }
  for (const profile of [returning, beginner]) {
    const data = saveWeek(fresh(profile), { gym: [1, 4], climbing: [6], dance: profile === beginner ? [2] : [], sport: [] }, D, D)
    for (const day of [0, 1]) {
      const { items } = previewWorkout(data, day, D, D)
      expect(items.length).toBe(7)
      expect(items.every(i => i.sets === 2)).toBe(true)
      const tags = items.slice(0, 4).flatMap(i => i.ex.tags)
      expect(tags).toEqual(expect.arrayContaining(['legs', 'pull', 'push']))
      if (profile === beginner) expect(items.every(i => !i.ex.avoid.includes('knee'))).toBe(true)
    }
    const tuesday = previewWorkout(data, 0, '2026-12-08', D)
    expect(tuesday.lighter).toEqual(profile === beginner ? ['legs'] : [])
    expect(previewWorkout(data, 1, '2026-12-05', D).lighter).toContain('pull')
  }
})

test('custom machine increments apply to warmups, progression and assisted loads', () => {
  const d = w.equipmentStep(second(), 'seated-row', 5)
  const row = item(d, 'seated-row')
  expect(row.value).toBe(35)
  expect(row.warmUp.every(s => s.weight % 5 === 0)).toBe(true)
  const result = done(editItem(d, 'seated-row', { done: true, feedback: 'easy' }))
  expect(result.targets['seated-row@8'].value).toBe(40)
  const assisted = w.equipmentStep(fresh(), 'assisted-pull-up', 5)
  expect(done(editItem(assisted, 'assisted-pull-up', { done: true, feedback: 'easy' })).targets['assisted-pull-up@6'].value).toBe(25)
})

test('partial work persists across midnight, short mode, rotation and a new profile', () => {
  const d = editItem(fresh(), 'lateral-raise', { work: [{ amount: 14, done: true }, { amount: 12, done: false }] })
  const changed = updateProfile(setShort(d, true), shapeGlutes, D)
  expect(rotateIfDue(changed, addDays(D, 60))).toBe(changed)
  expect(done(changed, addDays(D, 1)).sessions[0].entries[0]).toMatchObject({ id: 'lateral-raise', sets: 1, amounts: [14] })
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

test('old split upgrades between sessions and keeps undo and checked work', () => {
  const old = fresh()
  old.plan!.days[0].theme = 'chestShouldersArms'
  old.plan!.days[1].theme = 'backLegs'
  const started = editItem(old, 'bench-press', { warmWeights: [20] })
  expect(w.upgradeSplit(started, D)).toBe(started)
  const result = w.upgradeSplit(done(tick(started, 'bench-press')), D)
  expect(result.plan!.days.map(x => x.theme)).toEqual(['fullA', 'fullB'])
  expect(undoFinish(result).draft!.items[0]).toMatchObject({ done: true, warmWeights: [20] })
})

test('priority sets build up after the introductory visits and reset after a pause', () => {
  const profile: Profile = { ...shapeGlutes, pain: ['knee'], experience: 0 }
  const base = fresh(profile)
  const sessions = [-14, -10, -7, -3].map(offset => ({ date: addDays(D, offset), day: 'fullA' as const, entries: [] }))
  const data = { ...base, sessions }
  expect(sets(data)).toMatchObject({ 'seated-row': 4, 'bicep-curl': 3, 'incline-dumbbell-press': 2 })
  expect(item({ ...data, sessions: sessions.slice(1) }, 'seated-row').sets).toBe(2)
  expect(item(data, 'seated-row', addDays(D, 40)).sets).toBe(2)
})

test('a late finish uses the original draft and can be undone', () => {
  const yesterday = addDays(D, -1)
  const d = editItem(fresh(), 'bench-press', { value: 40, done: true }, yesterday)
  const past = w.pastWorkout(d, yesterday, D)!
  const saved = w.savePastWorkout(d, past, D)
  expect(saved).toEqual(done(d, yesterday))
  expect(undoFinish(saved)).toEqual(d)
  expect(w.savePastWorkout(saved, past, D)).toBe(saved)
  expect(w.pastWorkout(d, D, D)).toBeNull()
  expect(w.pastWorkout(d, addDays(D, 1), D)).toBeNull()
})

test('inserting a past session keeps later results, recordings and a live draft', () => {
  const yesterday = addDays(D, -1)
  const later = attachRecording(done(tick(fresh(), 'bench-press')), 0, { id: 1, minutes: 45 })
  const d = tick(later, 'seated-row')
  const past = w.pastWorkout(d, yesterday, D)!
  expect(past.targets).toEqual({})
  const saved = w.savePastWorkout(d, editItem(past, 'bench-press', { done: true }, yesterday), D)
  expect(saved.sessions.map(s => s.date)).toEqual([yesterday, D])
  expect(saved.sessions[1]).toEqual(later.sessions[0])
  expect(saved.targets).toEqual(d.targets)
  expect(saved.draft).toEqual(d.draft)
  expect(nextDay(saved)).toBe(nextDay(d))
})

const pain = (d: Data, id: string, more: Partial<DraftItem> = {}) => editItem(d, id, { feedback: 'pain', ...more })
const painNotice = (from: string, to: string) => ({ kind: 'pain' as const, from, to })
const once = (p: Profile = strongClimber) => fresh(p, 1)

test('a painful exercise is replaced in the very next workout', () => {
  const start = once()
  expect(shown(start)).toContain('bench-press')
  const end = done(pain(start, 'bench-press', { done: true }))
  const next = shown(end, addDays(D, 2))
  expect(next).not.toContain('bench-press')
  expect(next).toHaveLength(shown(start).length)
  // The dumbbell press loads the same shoulder and elbow; the machine only the shoulder.
  expect(end.notices).toEqual([painNotice('bench-press', 'machine-chest-press')])
  expect(end.plan!.days[0].items.find(i => i.was)).toMatchObject({ place: 'chest', id: 'machine-chest-press', was: 'bench-press' })
  expect(end.swappedOut).toEqual(['bench-press'])
  expect(end.sessions[0].entries[0].feedback).toBe('pain')
})

test('pain counts when no set of that exercise was ticked, also when a short day would hide it', () => {
  const end = done(tick(pain(fresh(), 'bench-press'), 'squat'))
  expect(end.sessions[0].entries.map(e => e.id)).toEqual(['squat'])
  expect(planned(end, 0)).not.toContain('bench-press')
  const short = done(tick(setShort(pain(fresh(), 'hanging-knee-raise'), true), 'squat'))
  expect(planned(short, 0)).not.toContain('hanging-knee-raise')
})

test('put back returns the painful exercise to its place, lighter', () => {
  const start: Data = { ...once(), targets: { 'bench-press@6': at(50, { reps: 8, good: 1 }) } }
  const end = done(pain(start, 'bench-press', { done: true }))
  expect(w.canPutBack(end, end.notices[0])).toBe(true)
  const back = w.putBack(end, end.notices[0])
  expect([back.plan, back.swappedOut, back.notices, back.undo]).toEqual([start.plan, [], [], null])
  expect(item(back, 'bench-press', addDays(D, 2))).toMatchObject({ planned: 45, reps: 6 })
})

test('a weight already lowered during the workout is the one that gets lighter', () => {
  const end = done(pain(fresh(), 'bench-press', { value: 30, done: true }))
  expect(end.targets['bench-press@6'].value).toBe(25)
})

test('help from the machine goes up after pain', () => {
  const start: Data = { ...fresh(), targets: { 'assisted-pull-up@6': at(20) } }
  const end = done(pain(start, 'assisted-pull-up', { done: true }))
  expect(end.targets['assisted-pull-up@6'].value).toBeGreaterThan(20)
})

test('swapped just for the day after pain: stays in the plan, lighter, and says so', () => {
  const swapped = swapToday(pain(once(), 'bench-press'), 'bench-press', 'incline-push-up')
  expect(swapped.draft!.items[index(once(), 'bench-press')]).toEqual({ done: false, swap: 'incline-push-up', hurt: ['bench-press'] })
  const end = done(tick(swapped, 'incline-push-up'))
  expect(end.plan).toEqual(once().plan)
  expect([end.notices, end.swappedOut]).toEqual([[painNotice('bench-press', 'bench-press')], []])
  expect(item(end, 'bench-press', addDays(D, 2)).planned).toBe(32.5)
  // Choosing it again takes the mark back.
  expect(swapToday(swapped, 'incline-push-up', 'bench-press').draft!.items[index(once(), 'bench-press')]).toEqual({ done: false })
})

test('swapped from now on after pain: the choice stands and the old exercise is lighter if it returns', () => {
  const end = done(tick(swapForGood(pain(fresh(), 'bench-press'), 'bench-press', 'dumbbell-bench-press'), 'dumbbell-bench-press'))
  expect([planned(end, 0)[0], end.notices, end.swappedOut]).toEqual(['dumbbell-bench-press', [], ['bench-press']])
  expect(end.targets['bench-press@6'].value).toBe(32.5)
})

test('no suitable replacement: the exercise stays, lighter', () => {
  const start = once()
  const others = exercises.map(e => e.id).filter(id => !planned(start, 0).includes(id))
  const end = done(pain({ ...start, swappedOut: others }, 'bench-press', { done: true }))
  expect([end.plan, end.swappedOut]).toEqual([start.plan, others])
  expect(end.notices).toEqual([painNotice('bench-press', 'bench-press')])
  expect(end.targets['bench-press@6'].value).toBe(32.5)
})

test('a replacement never loads an area already marked as painful, whatever hurts', () => {
  for (const p of [strongClimber, shapeGlutes, { ...strongClimber, pain: ['shoulder' as const] }, { ...shapeGlutes, pain: ['knee' as const] }]) {
    for (const day of [fresh(p), second(fresh(p))]) for (const id of shown(day)) {
      const end = done(pain(day, id, { done: true }))
      for (const x of end.plan!.days) {
        const ids = x.items.flatMap(i => i.id ?? [])
        expect(ids).not.toContain(id)
        expect(new Set(ids).size).toBe(ids.length)
        expect(ids.filter(i => byId[i].avoid.some(a => p.pain.includes(a)))).toEqual([])
      }
    }
  }
})

test('two painful exercises do not replace each other, and the replacement can hurt too', () => {
  const end = done(pain(pain(once(), 'bench-press', { done: true }), 'squat', { done: true }))
  expect(planned(end, 0)).not.toEqual(expect.arrayContaining(['bench-press']))
  expect(planned(end, 0)).not.toEqual(expect.arrayContaining(['squat']))
  const date = addDays(D, 2)
  const first = done(pain(once(), 'bench-press', { done: true }))
  const again = done(editItem(first, 'machine-chest-press', { done: true, feedback: 'pain' }, date), date)
  expect(again.notices).toHaveLength(1)
  expect(again.notices[0].from).toBe('machine-chest-press')
  expect(shown(again, addDays(D, 4))).not.toEqual(expect.arrayContaining(['bench-press']))
})

test('undo takes the pain change back, and a manual swap ends the offer to put it back', () => {
  const start = pain(once(), 'bench-press', { done: true })
  const end = done(start)
  const undone = undoFinish(end)
  expect([undone.plan, undone.targets, undone.swappedOut, undone.notices]).toEqual([start.plan, {}, [], []])
  const date = addDays(D, 2)
  const own = w.swapForGood(end, index(end, 'machine-chest-press', date), 'incline-push-up', date)
  expect(w.canPutBack(own, end.notices[0])).toBe(false)
})

test('pain in a workout that only goes into history leaves the plan alone', () => {
  const past = addDays(D, -3)
  const start: Data = { ...once(), sessions: [{ date: addDays(D, -1), day: 'fullBody', entries: [] }] }
  const editor = w.pastWorkout(start, past, D)!
  const saved = w.savePastWorkout(start, w.editItem(editor, 0, { done: true, feedback: 'pain' }, past), D)
  expect(saved.sessions).toHaveLength(2)
  expect([saved.plan, saved.targets, saved.swappedOut]).toEqual([start.plan, start.targets, []])
})

test('stopping before any set is ticked still applies the pain, logs nothing and keeps the mark overnight', () => {
  const marked = pain(once(), 'bench-press')
  const tomorrow = addDays(D, 1)
  expect(w.draftOn(marked, tomorrow)).toBe(marked.draft)
  const end = done(marked, tomorrow)
  expect([end.sessions, end.draft, end.undo]).toEqual([[], null, null])
  expect(end.notices).toEqual([painNotice('bench-press', 'machine-chest-press')])
  expect(shown(end, tomorrow)).not.toContain('bench-press')
})

test('a past workout with only a pain mark is not saved', () => {
  const past = addDays(D, -3)
  const start = { ...once(), sessions: [{ date: addDays(D, -9), day: 'fullBody' as const, entries: [] }] }
  expect(w.savePastWorkout(start, w.editItem(w.pastWorkout(start, past, D)!, 0, { feedback: 'pain' }, past), D)).toBe(start)
})

test.each([0, 2.5, 5, 10, 20])('%s kg of help always rises after pain', value => {
  const end = done(pain({ ...fresh(), targets: { 'assisted-pull-up@6': at(value) } }, 'assisted-pull-up', { done: true }))
  expect(end.targets['assisted-pull-up@6'].value).toBeGreaterThan(value)
})

test('a hold or reps cut short count, but not below the lowest the plan uses', () => {
  const core = { ...once({ ...strongClimber, focus: ['allRound'] }), targets: { plank: at(60) } }
  const after = (amount: number) => done(pain(core, 'plank', { work: [{ amount, done: true }, { amount: 60, done: false }] })).targets.plank.value
  expect([after(60), after(20), after(3)]).toEqual([50, 15, 10])
})

test('the replacement loads fewer of the painful areas, or comes from the fill list', () => {
  for (const d of [fresh(), second(), fresh(shapeGlutes), second(fresh(shapeGlutes))]) for (const id of shown(d)) {
    const n = done(pain(d, id, { done: true })).notices.find(x => x.kind === 'pain')!
    const { avoid } = byId[id]
    const shared = byId[n.to].avoid.filter(a => avoid.includes(a)).length
    expect([id, n.to, n.to !== id && (!shared || shared < avoid.length)]).toEqual([id, n.to, true])
  }
  expect(done(pain(second(), 'bicep-curl', { done: true })).notices[0].to).not.toBe('hammer-curl')
})

test('every rep count of the painful exercise gets lighter', () => {
  const targets = { 'bench-press@6': at(50, { reps: 8 }), 'bench-press@10': at(40) }
  const end = done(pain({ ...fresh(), targets }, 'bench-press', { done: true }))
  expect([end.targets['bench-press@6'].value, end.targets['bench-press@10'].value]).toEqual([45, 35])
})
