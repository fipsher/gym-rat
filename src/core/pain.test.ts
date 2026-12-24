import { expect, test } from 'vitest'
import { byId, exercises } from './catalogue'
import { correctEntry, correctSession, savedItem } from './correct'
import { emptyData } from './data'
import { addDays } from './dates'
import { buildPlan } from './days'
import { shapeGlutes, strongClimber } from './fixtures'
import type { Data, DraftItem, Profile, Target } from './types'
import * as w from './workout'

const D = '2026-12-03'
const fresh = (p: Profile = strongClimber, n = 2): Data => ({ ...emptyData('en'), profile: p, plan: buildPlan(p, n, [], D) })
const second = (d: Data = fresh()): Data => ({ ...d, sessions: [{ date: addDays(D, -2), day: d.plan!.days[0].theme, entries: [] }] })
const index = (d: Data, id: string, date = D) => w.todaysWorkout(d, date).items.find(i => i.ex.id === id)!.index
const editItem = (d: Data, id: string, patch: Partial<DraftItem>, date = D) => w.editItem(d, index(d, id, date), patch, date)
const setShort = (d: Data, short: boolean) => w.setShort(d, short, D)
const swapToday = (d: Data, from: string, to: string) => w.swapToday(d, index(d, from), to, D)
const swapForGood = (d: Data, from: string, to: string) => w.swapForGood(d, index(d, from), to, D)
const at = (value: number, more: Partial<Target> = {}): Target => ({ value, good: 0, hard: 0, sessions: 5, last: D, ...more })
const tick = (d: Data, id: string) => editItem(d, id, { done: true })
const done = (d: Data, date = D) => { const r = w.finish(d, date); if ('error' in r) throw new Error(r.error); return r.data }
const item = (d: Data, id: string, date = D) => w.todaysWorkout(d, date).items.find(i => i.ex.id === id)!
const shown = (d: Data, date = D) => w.todaysWorkout(d, date).items.map(i => i.ex.id)
const planned = (d: Data, n: number) => d.plan!.days[n].items.map(i => i.id)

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
  const back = w.returnPainful(end, end.notices[0])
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
  const undone = w.undoFinish(end)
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

test('correcting a painful result keeps the plan change and works out the lighter target again', () => {
  const end = done(pain({ ...once(), targets: { 'bench-press@6': at(50) } }, 'bench-press', { done: true }))
  expect(end.targets['bench-press@6'].value).toBe(45)
  const [entry] = end.sessions[0].entries
  const corrected = (weight: number) => correctSession(end, 0, [correctEntry(entry, savedItem(end, entry).work.map(s => ({ ...s, weight })))], D)
  expect([corrected(55), corrected(30)].map(d => d.targets['bench-press@6'].value)).toEqual([45, 25])
  expect([corrected(30).plan, corrected(30).swappedOut, corrected(30).notices]).toEqual([end.plan, end.swappedOut, end.notices])
})
