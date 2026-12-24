import { expect, test } from 'vitest'
import { addDays } from './dates'
import { buildPlan } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import { equipmentStep, saveWeek } from './plan'
import { toggleActivity } from './schedule'
import { at, bench, D, done, editItem, fresh, item, second, setEasier, sets, setShort, shown, swapToday, tick } from './testing'
import type { Data, Profile } from './types'
import { dayMuscles, previewWorkout, todaysWorkout } from './view'

test('old target without reps starts at the bottom', () =>
  expect(item({ ...fresh(), targets: { 'bench-press@6': at(50) } }, 'bench-press')).toMatchObject({ reps: 6, low: 6 }))

test('reps outside the range are clamped', () =>
  expect(item({ ...fresh(), targets: { 'bench-press@6': at(50, { reps: 12 }) } }, 'bench-press').reps).toBe(8))

test('a restart resets reps', () => {
  const last = addDays(D, -60)
  const d: Data = { ...fresh(), targets: { 'bench-press@6': at(50, { reps: 8, last }) }, sessions: [{ date: last, day: 'fullB', entries: [] }] }
  expect(item(d, 'bench-press').reps).toBe(6)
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

test('a workout dated in the future is not a break', () => {
  for (const ahead of [20, 60]) expect(item(bench(addDays(D, ahead), [addDays(D, ahead)]), 'bench-press')).toMatchObject({ planned: 50, learning: false })
  expect(item(bench(addDays(D, -2), [addDays(D, -2), '2027-03-01']), 'bench-press').planned).toBe(50)
})

test('an exercise not done for 12 weeks restarts lighter even when training went on', () => {
  const weekly = Array.from({ length: 12 }, (_, i) => addDays(D, -84 + 7 * i))
  expect(item(bench(addDays(D, -84), weekly), 'bench-press')).toMatchObject({ planned: 35, learning: true })
  expect(item(bench(addDays(D, -83), weekly), 'bench-press').planned).toBe(50)
})

test('a preview of a later day assumes training goes on', () => {
  const d = bench(addDays(D, -2), [addDays(D, -2)])
  const push = (date: string) => previewWorkout(d, 0, date, D).items[0].planned
  expect([push(addDays(D, 15)), push(addDays(D, 60))]).toEqual([50, 50])
})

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
  const d = equipmentStep(second(), 'seated-row', 5)
  const row = item(d, 'seated-row')
  expect(row.value).toBe(35)
  expect(row.warmUp.every(s => s.weight % 5 === 0)).toBe(true)
  const result = done(editItem(d, 'seated-row', { done: true, feedback: 'easy' }))
  expect(result.targets['seated-row@8'].value).toBe(40)
  const assisted = equipmentStep(fresh(), 'assisted-pull-up', 5)
  expect(done(editItem(assisted, 'assisted-pull-up', { done: true, feedback: 'easy' })).targets['assisted-pull-up@6'].value).toBe(25)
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
