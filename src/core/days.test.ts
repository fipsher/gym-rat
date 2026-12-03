import { expect, test } from 'vitest'
import { PAINS } from './data'
import { buildDays, candidates, gymDayCount, liftsToAsk, placeOf, planKind, refreshDayExtras, swapChoices } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import { isEligible } from './select'
import type { Experience, Focus, Pain, Profile, TrainingDay, Week } from './types'

const D = '2026-12-03'
const ids = (d: TrainingDay) => d.items.map(i => i.id)
const withFocus = (...focus: Focus[]): Profile => ({ ...shapeGlutes, focus })

test('sample 1, two days', () => {
  const { days, extrasSince } = buildDays(strongClimber, 2, [], D)
  expect(days.map(d => d.theme)).toEqual(['chestShouldersArms', 'backLegs'])
  expect(ids(days[0])).toEqual(['bench-press', 'seated-dumbbell-press', 'incline-dumbbell-press', 'lateral-raise', 'tricep-pushdown', 'hanging-knee-raise'])
  expect(ids(days[1])).toEqual(['squat', 'assisted-pull-up', 'seated-row', 'romanian-deadlift', 'bicep-curl', 'dead-hang'])
  expect(days.map(d => d.items.filter(i => i.main).length)).toEqual([3, 3])
  expect(extrasSince).toBe(D)
})

test('sample 2, two days', () => {
  const { days } = buildDays(shapeGlutes, 2, [], D)
  expect(days.map(d => d.theme)).toEqual(['legsGlutes', 'backArms'])
  expect(ids(days[0])).toEqual(['squat', 'hip-thrust', 'romanian-deadlift', 'split-squat', 'cable-kickback'])
  expect(ids(days[1])).toEqual(['lat-pulldown', 'seated-row', 'seated-dumbbell-press', 'bicep-curl', 'tricep-pushdown', 'plank'])
})

test('themes per kind and day count', () => {
  const themes = (p: Profile) => [1, 2, 3, 4].map(n => buildDays(p, n, [], D).days.map(d => d.theme).join(' '))
  expect(themes(withFocus('glutes'))).toEqual(['fullBody', 'legsGlutes backArms', 'legsCore backArms glutes', 'legsCore back glutes shouldersArms'])
  expect(themes(withFocus('upper'))).toEqual(['fullBody', 'chestShouldersArms backLegs', 'chestShoulders legsCore backUpper', 'chest backUpper legsCore shouldersArms'])
  expect(themes(withFocus('allRound'))).toEqual(['fullBody', 'legsCore upperBody', 'legsCore chestShoulders back', 'legsCore chest back shouldersArms'])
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
  const last = (p: Profile) => buildDays(p, 2, [], D).days[1].items.at(-1)
  expect(last(withFocus('glutes', 'climbing'))).toMatchObject({ place: 'grip', id: 'dead-hang' })
  expect(last(withFocus('glutes'))).toMatchObject({ place: 'core', id: 'plank' })
  const places = (p: Profile, n: number, day: number) => buildDays(p, n, [], D).days[day].items.map(i => i.place)
  expect(places(withFocus('legs', 'climbing'), 2, 1)).toContain('grip')
  expect(places(withFocus('upper'), 2, 1)).toEqual(['squat', 'pulldown', 'row', 'hinge', 'biceps', 'rear'])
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
      const plan = buildDays(p, n, [], D)
      const bad = (d: TrainingDay) => {
        const x = ids(d).filter(id => id !== null)
        return x.length < 5 || new Set(x).size !== x.length || x.some(id => !isEligible(p, id, D))
      }
      const noSquat = !pain.length && !plan.days.some(d => ids(d).some(id => id === 'squat' || id === 'goblet-squat'))
      if (noSquat || plan.days.some(bad) || refreshDayExtras(p, plan, [], D).days.some(bad)) problems.push(JSON.stringify({ focus, experience, n, body, pain }))
    }
  expect(problems.slice(0, 8)).toEqual([])
}, 60_000)

test('all six painful areas never throw and never pick a painful exercise', () => {
  const p = { ...strongClimber, pain: [...PAINS] }
  for (const n of [1, 2, 3, 4]) for (const d of buildDays(p, n, [], D).days) for (const id of ids(d)) if (id) expect(isEligible(p, id, D)).toBe(true)
})

test('a painful shoulder fills a chest day and marks it', () => {
  const { days } = buildDays({ ...strongClimber, pain: ['shoulder'] }, 2, [], D)
  expect(days[0].items.filter(i => i.filled).length).toBeGreaterThan(0)
  expect(buildDays(strongClimber, 2, [], D).days.flatMap(d => d.items).some(i => i.filled)).toBe(false)
})

test('known bench allows a beginner the barbell, but not through pain', () => {
  const first = (p: Profile) => ids(buildDays(p, 2, [], D).days[0])[0]
  const beginner = { ...strongClimber, experience: 0 as const, known: { 'bench-press': 40 } }
  expect([first({ ...beginner, known: {} }), first(beginner), first({ ...beginner, pain: ['wrist'] })]).toEqual(['dumbbell-bench-press', 'bench-press', 'dumbbell-bench-press'])
})

test('swapped out stays out, unless nothing else is left', () => {
  const squat = (out: string[]) => ids(buildDays(shapeGlutes, 2, out, D).days[0])[0]
  expect(squat(['squat'])).toBe('goblet-squat')
  expect(squat(Object.values(candidates).flat())).toBe('squat')
})

test('swap options: own candidates not in the day, otherwise the fill list', () => {
  const [legs] = buildDays(shapeGlutes, 2, [], D).days
  expect(swapChoices(shapeGlutes, 'legsGlutes', legs.items, 0, [], D)).toEqual(['goblet-squat', 'leg-press', 'glute-bridge', 'seated-leg-curl'])
  expect(swapChoices(shapeGlutes, 'legsGlutes', legs.items, 0, ['leg-press'], D)).not.toContain('leg-press')
  const [core] = buildDays(withFocus('legs'), 2, [], D).days
  const calves = core.items.findIndex(i => i.place === 'calves')
  expect(swapChoices(withFocus('legs'), 'legsCore', core.items, calves, [], D)).toContain('cable-kickback')
})

test('refresh keeps main lifts and moves extras to the next candidate', () => {
  const plan = buildDays(shapeGlutes, 2, [], '2026-10-01')
  const next = refreshDayExtras(shapeGlutes, plan, [], D)
  expect(next.extrasSince).toBe(D)
  expect(ids(next.days[0])).toEqual(['squat', 'hip-thrust', 'romanian-deadlift', 'step-up', 'hip-abduction-machine'])
  expect(ids(next.days[1])).toEqual(['lat-pulldown', 'seated-row', 'seated-dumbbell-press', 'hammer-curl', 'overhead-tricep-extension', 'side-plank'])
  const legs = withFocus('legs')
  expect(ids(refreshDayExtras(legs, buildDays(legs, 2, [], D), [], D).days[0])).toContain('standing-calf-raise')
})

test('lifts to ask', () => {
  expect(liftsToAsk(strongClimber)).toEqual(['squat', 'bench-press', 'seated-row'])
  expect(liftsToAsk(shapeGlutes)).toEqual(['squat', 'hip-thrust', 'seated-row'])
  expect(liftsToAsk({ ...strongClimber, experience: 0, pain: ['knee'] })).toEqual(['hip-thrust', 'bench-press', 'seated-row'])
})

test('place of an exercise', () => expect([placeOf('squat'), placeOf('cable-kickback'), placeOf('dead-hang')]).toEqual(['squat', 'glute', 'grip']))

test('a day prefers exercises the other days do not use', () => {
  const days = buildDays(withFocus('upper'), 4, [], D).days
  const at = (n: number, place: string) => days[n].items.find(i => i.place === place)?.id
  expect([at(0, 'triceps'), at(3, 'triceps')]).toEqual(['tricep-pushdown', 'overhead-tricep-extension'])
})

test('refresh prefers exercises the other days do not use', () => {
  const plan = buildDays(shapeGlutes, 2, [], D)
  // Day 2's plank would move on to the side plank, but day 1 is doing it.
  plan.days[0].items[3] = { place: 'core', main: true, id: 'side-plank' }
  expect(refreshDayExtras(shapeGlutes, plan, [], D).days[1].items.at(-1)?.id).toBe('dead-bug')
})

test('a swapped-out exercise gives way to the fill list', () => {
  const calves = buildDays(withFocus('legs'), 2, ['standing-calf-raise'], D).days[0].items.find(i => i.place === 'calves')
  expect(calves).toEqual({ place: 'calves', main: false, id: 'cable-kickback', filled: true })
})
