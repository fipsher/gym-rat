import { expect, test } from 'vitest'
import { PAINS } from './data'
import { buildPlan, candidates, gymDayCount, hasGrip, mainLiftsToAsk, placeOf, planKind, refreshExtras, swapOptions } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import { isEligible } from './select'
import type { Experience, Focus, Pain, Profile, TrainingDay, Week } from './types'

const D = '2026-12-03'
const ids = (d: TrainingDay) => d.items.map(i => i.id)
const withFocus = (...focus: Focus[]): Profile => ({ ...shapeGlutes, focus })

test('sample 1, two days', () => {
  const { days, extrasSince } = buildPlan(strongClimber, 2, [], D)
  expect(days.map(d => d.theme)).toEqual(['fullA', 'fullB'])
  expect(ids(days[0])).toEqual(['bench-press', 'squat', 'assisted-pull-up', 'romanian-deadlift', 'lateral-raise', 'tricep-pushdown', 'hanging-knee-raise'])
  expect(ids(days[1])).toEqual(['seated-row', 'incline-dumbbell-press', 'leg-press', 'seated-dumbbell-press', 'lying-leg-curl', 'bicep-curl', 'dead-hang'])
  expect(days.map(d => d.items.filter(i => i.main).length)).toEqual([3, 3])
  expect(extrasSince).toBe(D)
})

test('sample 2, two days', () => {
  const { days } = buildPlan(shapeGlutes, 2, [], D)
  expect(days.map(d => d.theme)).toEqual(['fullA', 'fullB'])
  expect(ids(days[0])).toEqual(['squat', 'hip-thrust', 'lat-pulldown', 'dumbbell-bench-press', 'cable-kickback', 'tricep-pushdown', 'plank'])
  expect(ids(days[1])).toEqual(['romanian-deadlift', 'split-squat', 'seated-row', 'incline-dumbbell-press', 'lying-leg-curl', 'bicep-curl', 'side-plank'])
})

test('themes per kind and day count', () => {
  const themes = (p: Profile) => [1, 2, 3, 4].map(n => buildPlan(p, n, [], D).days.map(d => d.theme).join(' '))
  expect(themes(withFocus('glutes'))).toEqual(['fullBody', 'fullA fullB', 'legsCore backArms glutes', 'legsCore back glutes shouldersArms'])
  expect(themes(withFocus('upper'))).toEqual(['fullBody', 'fullA fullB', 'chestShoulders legsCore backUpper', 'chest backUpper legsCore shouldersArms'])
  expect(themes(withFocus('allRound'))).toEqual(['fullBody', 'fullA fullB', 'legsCore chestShoulders back', 'legsCore chest back shouldersArms'])
})

test('kinds', () => {
  const k = (...focus: Focus[]) => planKind(withFocus(...focus))
  expect([k('upper', 'glutes'), k('legs', 'arms'), k('allRound'), k('core'), k('core', 'back'), k('climbing')])
    .toEqual(['glutes', 'balanced', 'balanced', 'balanced', 'upper', 'upper'])
})

test('gym days', () => {
  const week = (from: string, gym: number[]): Week => ({ from, days: { gym, climbing: [], dance: [], sport: [] } })
  expect([gymDayCount([]), gymDayCount([week(D, [])]), gymDayCount([week(D, [1])]), gymDayCount([week(D, [0, 1, 2, 3, 4])])]).toEqual([2, 2, 1, 4])
  expect(gymDayCount([week('2027-01-04', [0, 2, 4]), week(D, [1])])).toBe(3)
})

test('climbing puts grip work in the other plans too', () => {
  const last = (p: Profile) => buildPlan(p, 2, [], D).days[1].items.at(-1)
  expect(last(withFocus('glutes', 'climbing'))).toMatchObject({ place: 'grip', id: 'dead-hang' })
  expect(last(withFocus('glutes'))).toMatchObject({ place: 'core', id: 'side-plank' })
  const places = (p: Profile, n: number, day: number) => buildPlan(p, n, [], D).days[day].items.map(i => i.place)
  expect(places(withFocus('legs', 'climbing'), 2, 1)).toContain('grip')
  expect(places(withFocus('upper'), 2, 1)).toEqual(['row', 'incline', 'legPress', 'shoulders', 'legCurl', 'biceps', 'rear'])
  expect(places(withFocus('upper'), 3, 2)).toEqual(['pulldown', 'row', 'rear', 'biceps', 'rear', 'side'])
})

const areas: Focus[] = ['upper', 'climbing', 'glutes', 'back', 'arms', 'legs', 'core']
const picks: Focus[][] = [['allRound'], ...areas.map(a => [a])]
for (const [i, a] of areas.entries()) for (const [j, b] of areas.entries()) if (j > i) {
  picks.push([a, b])
  for (const c of areas.slice(j + 1)) picks.push([a, b, c])
}

// Style is left out: it does not affect which exercises are chosen.
test('every combination has at least 5 suitable, different exercises a day, and a squat without pain', () => {
  const pains: Pain[][] = [[], ...PAINS.map(p => [p]), ...PAINS.flatMap((a, i) => PAINS.slice(i + 1).map(b => [a, b]))]
  const problems: string[] = []
  for (const focus of picks) for (const experience of [0, 1, 2] as Experience[]) for (const n of [1, 2, 3, 4])
    for (const body of [{ sex: 'f', weightKg: 45 }, { sex: 'f', weightKg: 60 }, { sex: 'm', weightKg: 80 }] as const) for (const pain of pains) {
      const p: Profile = { ...strongClimber, ...body, focus, experience, pain }
      const plan = buildPlan(p, n, [], D)
      const bad = (d: TrainingDay) => {
        const x = ids(d).filter(id => id !== null)
        return x.length < 5 || new Set(x).size !== x.length || x.some(id => !isEligible(p, id, D))
      }
      const noSquat = !pain.length && !plan.days.some(d => ids(d).some(id => id === 'squat' || id === 'goblet-squat'))
      if (noSquat || plan.days.some(bad) || refreshExtras(p, plan, [], D).days.some(bad)) problems.push(JSON.stringify({ focus, experience, n, body, pain }))
    }
  expect(problems.slice(0, 8)).toEqual([])
}, 60_000)

test('all six painful areas never throw and never pick a painful exercise', () => {
  const p = { ...strongClimber, pain: [...PAINS] }
  for (const n of [1, 2, 3, 4]) for (const d of buildPlan(p, n, [], D).days) for (const id of ids(d)) if (id) expect(isEligible(p, id, D)).toBe(true)
})

test('a painful shoulder fills a chest day and marks it', () => {
  const { days } = buildPlan({ ...strongClimber, pain: ['shoulder', 'wrist'] }, 2, [], D)
  expect(days[0].items.filter(i => i.filled).length).toBeGreaterThan(0)
  expect(buildPlan(strongClimber, 2, [], D).days.flatMap(d => d.items).some(i => i.filled)).toBe(false)
})

test('known bench allows a beginner the barbell, but not through pain', () => {
  const first = (p: Profile) => ids(buildPlan(p, 2, [], D).days[0])[0]
  const beginner = { ...strongClimber, experience: 0 as const, known: { 'bench-press': 40 } }
  expect([first({ ...beginner, known: {} }), first(beginner), first({ ...beginner, pain: ['wrist'] })]).toEqual(['dumbbell-bench-press', 'bench-press', 'dumbbell-bench-press'])
})

test('swapped out stays out, unless nothing else is left', () => {
  const squat = (out: string[]) => ids(buildPlan(shapeGlutes, 2, out, D).days[0])[0]
  expect(squat(['squat'])).toBe('goblet-squat')
  expect(squat(Object.values(candidates).flat())).toBe('squat')
})

test('swap options: own candidates not in the day, otherwise the fill list', () => {
  const [legs] = buildPlan(shapeGlutes, 2, [], D).days
  expect(swapOptions(shapeGlutes, 'legsGlutes', legs.items, 0, [], D)).toEqual(['goblet-squat', 'leg-press', 'glute-bridge', 'seated-leg-curl'])
  expect(swapOptions(shapeGlutes, 'legsGlutes', legs.items, 0, ['leg-press'], D)).not.toContain('leg-press')
  const [core] = buildPlan(withFocus('legs'), 2, [], D).days
  const calves = core.items.findIndex(i => i.place === 'calves')
  expect(swapOptions(withFocus('legs'), 'legsCore', core.items, calves, [], D)).toContain('cable-kickback')
})

test('refresh keeps main lifts and moves extras to the next candidate', () => {
  const plan = buildPlan(shapeGlutes, 2, [], '2026-10-01')
  const next = refreshExtras(shapeGlutes, plan, [], D)
  expect(next.extrasSince).toBe(D)
  expect(ids(next.days[0])).toEqual(['squat', 'hip-thrust', 'lat-pulldown', 'machine-chest-press', 'hip-abduction-machine', 'overhead-tricep-extension', 'side-plank'])
  expect(ids(next.days[1])).toEqual(['romanian-deadlift', 'split-squat', 'seated-row', 'push-up', 'seated-leg-curl', 'hammer-curl', 'dead-bug'])
  const legs = withFocus('legs')
  expect(ids(refreshExtras(legs, buildPlan(legs, 2, [], D), [], D).days[0])).toContain('standing-calf-raise')
})

test('lifts to ask', () => {
  expect(mainLiftsToAsk(strongClimber)).toEqual(['squat', 'bench-press', 'seated-row'])
  expect(mainLiftsToAsk(shapeGlutes)).toEqual(['squat', 'hip-thrust', 'seated-row'])
  expect(mainLiftsToAsk({ ...strongClimber, experience: 0, pain: ['knee'] })).toEqual(['hip-thrust', 'bench-press', 'seated-row'])
})

test('place of an exercise', () => expect([placeOf('squat'), placeOf('cable-kickback'), placeOf('dead-hang')]).toEqual(['squat', 'glute', 'grip']))

test('a day prefers exercises the other days do not use', () => {
  const days = buildPlan(withFocus('upper'), 4, [], D).days
  const at = (n: number, place: string) => days[n].items.find(i => i.place === place)?.id
  expect([at(0, 'triceps'), at(3, 'triceps')]).toEqual(['tricep-pushdown', 'overhead-tricep-extension'])
})

test('refresh prefers exercises the other days do not use', () => {
  const plan = buildPlan(shapeGlutes, 2, [], D)
  // Day 2 skips the dead bug already in day 1.
  plan.days[0].items[3] = { place: 'core', main: true, id: 'dead-bug' }
  expect(refreshExtras(shapeGlutes, plan, [], D).days[1].items.at(-1)?.id).toBe('pallof-press')
})

test('a swapped-out exercise gives way to the fill list', () => {
  const calves = buildPlan(withFocus('legs'), 2, ['standing-calf-raise'], D).days[0].items.find(i => i.place === 'calves')
  expect(calves).toEqual({ place: 'calves', main: false, sets: 2, id: 'seated-row', filled: true })
})

test('grip work', () => expect([hasGrip(['squat', 'dead-hang']), hasGrip(['scapular-pull-up']), hasGrip(['squat', null])]).toEqual([true, true, false]))
