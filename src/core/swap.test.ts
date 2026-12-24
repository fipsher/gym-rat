import { expect, test } from 'vitest'
import { byId } from './catalogue'
import { emptyData } from './data'
import { addDays } from './dates'
import { buildPlan } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import { updateProfile } from './plan'
import { swapChoices } from './swap'
import { D, done, editItem, fresh, item, options, planned, second, shown, swapForGood, swapToday, tick } from './testing'
import type { Data } from './types'
import { todaysWorkout } from './view'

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

test('swap choices: three suggestions, other equipment first, and everything that does not hurt', () => {
  const d: Data = { ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, 2, [], D) }
  const { items } = todaysWorkout(d, D)
  for (const i of items) {
    const { suggested, all } = swapChoices(d, i.index, D)
    expect(suggested).toHaveLength(3)
    expect(suggested.some(id => items.some(x => x.ex.id === id))).toBe(false)
    expect(all.length).toBeGreaterThan(20)
    if (i.ex.kind === 'M') expect(byId[suggested[0]].kind).not.toBe('M')
  }
})
