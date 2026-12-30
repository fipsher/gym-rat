import { describe, expect, test } from 'vitest'
import { review } from './advice'
import { byId } from './catalogue'
import { parseData } from './data'
import { addDays } from './dates'
import { editItem as editAt, setLight, setShort } from './draft'
import { addExtra, extraChoices, removeExtra } from './extra'
import { shapeGlutes, strongClimber } from './fixtures'
import { loggedOn, pastWorkout, savePastWorkout } from './past'
import { updateProfile } from './plan'
import { swapToday as swapAt } from './swap'
import { D, done, editItem, fresh, index, item, planned, shown, swapToday, tick } from './testing'
import { todaysWorkout } from './view'
import { undoFinish } from './workout'

const add = (d: ReturnType<typeof fresh>, ...ids: string[]) => ids.reduce((all, id) => addExtra(all, id, D), d)

describe('an exercise added to the workout in progress', () => {
  test('comes last, is saved with the workout and stays out of the plan', () => {
    const d = add(tick(fresh(), 'bench-press'), 'hip-thrust', 'leg-press')
    expect(shown(d)).toEqual([...shown(fresh()), 'hip-thrust', 'leg-press'])
    expect(item(d, 'bench-press').done).toBe(true)
    const end = done(tick(editItem(d, 'leg-press', { value: 100 }), 'leg-press'))
    expect(end.sessions[0].entries.map(e => e.id)).toEqual(['bench-press', 'leg-press'])
    expect(end.plan).toEqual(d.plan)
    expect(Object.values(end.targets).map(t => t.value)).toContain(100)
    expect(shown(undoFinish(end))).toEqual(shown(d))
  })
  test('is not added twice', () => {
    expect(shown(add(fresh(), 'leg-press', 'leg-press', 'squat'))).toEqual([...shown(fresh()), 'leg-press'])
  })
  test('survives a reload', () => {
    const d = add(fresh(), 'leg-press')
    expect(parseData(JSON.stringify(d))).toEqual({ ok: true, data: d })
    const broken = { ...d, draft: { ...d.draft!, workout: d.draft!.workout.map(i => ({ ...i, extra: 'yes' })) } }
    expect(parseData(JSON.stringify(broken)).ok).toBe(false)
  })
  test('one from another day keeps the sets and rep range it has there', () => {
    const d = fresh()
    const row = d.plan!.days[1].items.find(i => i.id === 'seated-row')!
    expect(row.main).toBe(true)
    expect(add(d, 'seated-row').draft!.workout.at(-1)).toEqual({ place: row.place, main: true, id: 'seated-row', sets: row.sets, extra: true })
  })
  test('stays in a short workout, which still keeps four of its own', () => {
    expect(shown(setShort(add(fresh(), 'leg-press'), true, D))).toEqual([...shown(fresh()).slice(0, 4), 'leg-press'])
  })
  test('in an easy workout it does not set a next weight', () => {
    const end = done(tick(add(setLight(fresh(), true, D), 'leg-press'), 'leg-press'))
    expect(end.sessions[0]).toMatchObject({ light: true, entries: [{ id: 'leg-press' }] })
    expect(end.targets).toEqual({})
  })
  test('with Pain it is lighter next time', () => {
    const d = editItem(add(fresh(), 'leg-press'), 'leg-press', { value: 100, done: true, feedback: 'pain' })
    expect(Object.entries(done(d).targets).find(([k]) => k.startsWith('leg-press@'))![1].value).toBeLessThan(100)
  })
  test('does not make the workout look adjusted for painful areas', () => {
    const d = fresh({ ...strongClimber, pain: ['fingers'] })
    const before = todaysWorkout(d, D).adjusted
    for (const id of extraChoices(d, D)) expect(todaysWorkout(add(d, id), D).adjusted).toBe(before)
  })
})

test('choices leave out what is in the workout, what hurts and what is logged', () => {
  const d = swapToday(fresh({ ...strongClimber, pain: ['knee'] }), shown(fresh({ ...strongClimber, pain: ['knee'] }))[0], 'lateral-raise')
  const choices = extraChoices(d, D, ['plank'])
  for (const id of [...shown(d), 'plank', 'squat']) expect(choices).not.toContain(id)
  expect(extraChoices(add(d, choices[0]), D)).not.toContain(choices[0])
})

test('removing an added exercise keeps the ticks of the ones after it; a planned one cannot be removed', () => {
  const d = tick(tick(add(fresh(), 'hip-thrust', 'leg-press'), 'leg-press'), 'bench-press')
  const next = removeExtra(d, index(d, 'hip-thrust'), D)
  expect(shown(next)).toEqual([...shown(fresh()), 'leg-press'])
  expect([item(next, 'leg-press').done, item(next, 'bench-press').done]).toEqual([true, true])
  expect(shown(removeExtra(d, 0, D))).toEqual(shown(d))
})

describe('a plan change before the first tick', () => {
  test('keeps added exercises, unless the new workout has them', () => {
    const swapped = swapAt(add(fresh(), 'leg-press', 'hip-thrust'), shown(fresh()).length, 'rear-delt-fly', D)
    const after = updateProfile(swapped, shapeGlutes, D)
    expect(planned(after, 0)).toContain('hip-thrust')
    expect(shown(after).filter(id => id === 'hip-thrust')).toHaveLength(1)
    expect(shown(after).at(-1)).toBe('rear-delt-fly')
  })
  test('drops one that loads an area marked as painful since', () => {
    const d = add(fresh(), 'leg-press', 'bicep-curl', 'hammer-curl', 'cable-kickback')
    const after = updateProfile(d, { ...strongClimber, pain: ['knee'] }, D)
    expect(byId['leg-press'].avoid).toContain('knee')
    expect(after.draft!.workout.map(i => i.id)).not.toContain('leg-press')
    expect(shown(after)).toContain('cable-kickback')
  })
  test('advice keeps them too', () => {
    const d = add(fresh(), 'leg-press')
    const { data } = review(d, { gymRat: 1, changes: [{ day: 'fullA', exercise: 'bench-press', weight: 42.5 }] }, D)
    expect(data.plan === d.plan && data.targets === d.targets).toBe(false)
    expect(shown(data)).toEqual(shown(d))
  })
})

describe('an exercise added to a saved workout', () => {
  const saveMore = (d: ReturnType<typeof fresh>, id: string, date: string) => {
    const past = pastWorkout(d, date, D)!
    const at = past.draft!.workout.length
    return savePastWorkout(d, editAt(addExtra(past, id, date), at, { done: true }, date), D)
  }
  test('today or earlier, it joins the entries and leaves the next weights alone', () => {
    for (const date of [D, addDays(D, -1)]) {
      const d = done(editAt(fresh(), 0, { done: true }, date), date)
      const saved = saveMore(d, 'leg-press', date)
      expect(loggedOn(saved, date)).toEqual(['bench-press', 'leg-press'])
      expect([saved.targets, saved.plan]).toEqual([d.targets, d.plan])
      expect(extraChoices(pastWorkout(saved, date, D)!, date, loggedOn(saved, date))).not.toContain('leg-press')
    }
  })
  test('an easy workout stays easy', () => {
    const d = done(tick(setLight(fresh(), true, D), 'bench-press'))
    expect(saveMore(d, 'leg-press', D).sessions).toMatchObject([{ light: true, entries: [{ id: 'bench-press' }, { id: 'leg-press' }] }])
  })
  test('it works when the day has left the plan and when all of it was done', () => {
    const date = addDays(D, -1)
    const entries = [{ id: 'squat', sets: 2, reps: 6, value: 40 }]
    const old = { ...fresh(), sessions: [{ date, day: 'A' as const, entries }] }
    expect(shown(pastWorkout(old, date, D)!, date)).toEqual([])
    expect(loggedOn(saveMore(old, 'leg-press', date), date)).toEqual(['squat', 'leg-press'])
    const all = done(shown(fresh()).reduce(tick, fresh()))
    expect(loggedOn(saveMore(all, 'leg-press', D), D).at(-1)).toBe('leg-press')
  })
  test('today without a saved workout, and later days, have no such editor', () => {
    expect(pastWorkout(tick(fresh(), 'bench-press'), D, D)).toBeNull()
    expect(pastWorkout(done(tick(fresh(), 'bench-press')), addDays(D, 1), D)).toBeNull()
  })
})
