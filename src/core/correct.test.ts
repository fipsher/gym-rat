import { expect, test } from 'vitest'
import { correctEntry, correctSession, savedItem } from './correct'
import { emptyData, parseData } from './data'
import { addDays } from './dates'
import { buildPlan } from './days'
import { editItem } from './draft'
import { strongClimber } from './fixtures'
import { pastWorkout, savePastWorkout } from './past'
import { updateProfile } from './plan'
import { seriesFor } from './progress'
import type { Data, DraftItem, Feedback, Target, WorkSet } from './types'
import { todaysWorkout } from './view'
import { attachRecording, finish } from './workout'

const D = '2026-12-03'
const BEFORE = addDays(D, -2)
const KEY = 'bench-press@6'
const fresh = (more: Partial<Data> = {}): Data => ({ ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, 2, [], D), ...more })
const find = (d: Data, id: string, date: string) => todaysWorkout(d, date).items.find(i => i.ex.id === id)!
const edit = (d: Data, id: string, patch: Partial<DraftItem>, date: string) => editItem(d, find(d, id, date).index, patch, date)
const done = (d: Data, date: string) => { const r = finish(d, date); if ('error' in r) throw new Error(r.error); return r.data }
const sets = (...all: [amount: number, weight?: number][]): WorkSet[] =>
  all.map(([amount, weight]) => ({ amount, ...(weight !== undefined && { weight }), done: true }))
/** A workout with one exercise. */
const log = (id: string, work: WorkSet[], feedback?: Feedback, d = fresh()) => done(edit(d, id, { work, feedback }, BEFORE), BEFORE)
const correct = (d: Data, id: string, work: WorkSet[], n = 0) =>
  correctSession(d, n, d.sessions[n].entries.map(e => e.id === id ? correctEntry(e, work) : e), D)

test('a mistyped weight is corrected in history, chart and next weight, as if it had been typed right', () => {
  const wrong = log('bench-press', sets([6, 400], [6, 400]))
  expect(wrong.targets[KEY].value).toBe(400)
  const right = correct(wrong, 'bench-press', sets([6, 40], [6, 40]))
  const typed = log('bench-press', sets([6, 40], [6, 40]))
  expect(right).toEqual({ ...typed, undo: null })
  expect(seriesFor(right)[0].points).toEqual([{ date: BEFORE, value: 40 }])
  const again = { ...right, plan: { ...right.plan!, days: [right.plan!.days[0]] } } // the same training day comes round
  expect(find(again, 'bench-press', D)).toMatchObject({ value: 40, reps: 7 })
  expect(parseData(JSON.stringify(right))).toEqual({ ok: true, data: right })
})

test('feedback given at the time still counts', () => {
  for (const f of ['easy', 'hard', 'failed'] as const) {
    const right = correct(log('bench-press', sets([6, 400], [6, 400]), f), 'bench-press', sets([6, 40], [6, 40]))
    expect(right.targets).toEqual(log('bench-press', sets([6, 40], [6, 40]), f).targets)
  }
})

test('corrected reps stay on the same Progress line, and too few of them earn nothing', () => {
  const right = correct(log('bench-press', sets([8, 40], [8, 40])), 'bench-press', sets([8, 40], [4, 40]))
  expect(right.sessions[0].entries[0]).toMatchObject({ reps: 4, low: 6, value: 40, amounts: [8, 4] })
  expect(seriesFor(right)).toHaveLength(1)
  expect(seriesFor(right)[0].reps).toBe(6)
  expect(right.targets).toEqual({}) // as when 8 and 4 had been typed
})

test('one wrong set that kept the workout from counting', () => {
  const wrong = log('bench-press', sets([6, 40], [6, 400]))
  expect(wrong.targets).toEqual({})
  const right = correct(wrong, 'bench-press', sets([6, 40], [6, 40]))
  expect(right.sessions[0].entries[0].weights).toBeUndefined()
  expect(right.targets).toEqual(log('bench-press', sets([6, 40], [6, 40])).targets)
})

test('after a correction pain still makes the plan lighter, and a workout with a set left out still changes nothing', () => {
  const pain = log('bench-press', sets([6, 400], [6, 400]), 'pain')
  expect(correct(pain, 'bench-press', sets([6, 40], [6, 40])).targets['bench-press@6'].value).toBe(32.5)
  const oneSet = log('bench-press', sets([6, 400]))
  expect(correct(oneSet, 'bench-press', sets([6, 40])).targets).toEqual({})
})

test('a later result decides the next weight, unless it did not count', () => {
  const later = (work: WorkSet[]) => {
    const wrong = log('bench-press', sets([6, 400], [6, 400]))
    // The same training day comes round again.
    const d = { ...wrong, plan: { ...wrong.plan!, days: [wrong.plan!.days[0]] } }
    return done(edit(d, 'bench-press', { work }, addDays(D, -1)), addDays(D, -1))
  }
  const counted = later(sets([7, 42.5], [7, 42.5]))
  expect(counted.targets[KEY].last).toBe(addDays(D, -1))
  const kept = correct(counted, 'bench-press', sets([6, 40], [6, 40]))
  expect(kept.targets).toEqual(counted.targets)
  expect(seriesFor(kept)[0].points.map(p => p.value)).toEqual([40, 42.5])
  const cutShort = later(sets([3, 42.5]))
  expect(cutShort.targets[KEY]).toMatchObject({ value: 400, last: BEFORE })
  expect(correct(cutShort, 'bench-press', sets([6, 40], [6, 40])).targets[KEY].value).toBe(40)
})

test('other exercises, their targets and a recording stay as they were', () => {
  const d = attachRecording(done(edit(edit(fresh(), 'bench-press', { done: true }, BEFORE), 'lateral-raise', { done: true }, BEFORE), BEFORE), 0, { id: 1, minutes: 45 })
  const right = correct(d, 'bench-press', sets([6, 30], [6, 30]))
  expect(right.sessions[0].entries[1]).toBe(d.sessions[0].entries[1])
  expect(right.sessions[0].garmin).toEqual({ id: 1, minutes: 45 })
  expect(right.targets['lateral-raise@12']).toEqual(d.targets['lateral-raise@12'])
})

test('what is ticked in the workout in progress keeps its numbers', () => {
  const wrong = log('bench-press', sets([6, 60], [6, 60]))
  const d = { ...wrong, plan: { ...wrong.plan!, days: [wrong.plan!.days[0]] } }
  const ticked = edit(d, 'bench-press', { done: true }, D)
  const right = correct(ticked, 'bench-press', sets([6, 40], [6, 40]))
  expect(right.targets[KEY].value).toBe(40)
  expect(find(right, 'bench-press', D)).toMatchObject({ done: true, work: [{ weight: 60 }, { weight: 60 }] })
  expect(find(right, 'bench-press', D).work.map(s => s.amount)).toEqual(find(ticked, 'bench-press', D).work.map(s => s.amount))
})

test('entries of older versions, without a list per set, can be corrected', () => {
  const target: Target = { value: 600, good: 1, hard: 0, sessions: 4, last: BEFORE }
  const d = fresh({ targets: { 'squat@6': target }, sessions: [{ date: BEFORE, day: 'A', entries: [{ id: 'squat', sets: 2, reps: 6, value: 600 }, { id: 'plank', sets: 2, reps: 0, value: 30 }] }] })
  expect(savedItem(d, d.sessions[0].entries[0]).work).toEqual(sets([6, 600], [6, 600]))
  const right = correct(d, 'squat', sets([6, 60], [6, 60]))
  expect(right.sessions[0].entries).toEqual([{ id: 'squat', sets: 2, reps: 6, value: 60, amounts: [6, 6] }, d.sessions[0].entries[1]])
  expect(right.targets['squat@6']).toMatchObject({ value: 60, sessions: 4 })
  expect(parseData(JSON.stringify(right)).ok).toBe(true)
  expect(correct(d, 'plank', sets([40], [35])).sessions[0].entries[1]).toEqual({ id: 'plank', sets: 2, reps: 0, value: 35, amounts: [40, 35] })
})

test('saving without a change does nothing', () => {
  const d = log('bench-press', sets([6, 40], [6, 40]))
  expect(correct(d, 'bench-press', sets([6, 40], [6, 40]))).toBe(d)
  expect(correctSession(d, 5, [], D)).toBe(d)
})

// Whatever was typed first, a correction must end where typing the right numbers would have.
const at = (value: number, more: Partial<Target> = {}): Target => ({ value, good: 0, hard: 0, sessions: 5, last: addDays(BEFORE, -3), ...more })
const oneDay = (more: Partial<Data> = {}): Data => { const d = fresh(more); return { ...d, plan: { ...d.plan!, days: [d.plan!.days[0]] } } }
const PUSH = 'hanging-knee-raise'
test.each<[string, string, Partial<Data>, WorkSet[], WorkSet[], Feedback?]>([
  ['a short bodyweight set', PUSH, { targets: { [PUSH]: at(10) } }, sets([10], [10]), sets([10], [3])],
  ['a second good workout', PUSH, { targets: { [PUSH]: at(10, { good: 1 }) } }, sets([10], [10]), sets([10], [11])],
  ['a second hard workout', 'bench-press', { targets: { [KEY]: at(40, { hard: 1 }) } }, sets([6, 40], [6, 40]), sets([6, 40], [7, 40]), 'hard'],
  ['a set left out', 'bench-press', { targets: { [KEY]: at(40) } }, sets([1, 60]), sets([6, 60])],
  ['the first workout after a break', 'bench-press', { targets: { [KEY]: at(40, { reps: 8, last: addDays(BEFORE, -60) }) } }, sets([6, 27.5], [1, 27.5]), sets([6, 27.5], [6, 27.5])],
  ['a wrong number that counted when the right one does not', 'bench-press', { targets: { [KEY]: at(40, { reps: 8 }) } }, sets([8, 400], [8, 400]), sets([7, 40], [7, 40])],
  ['a plan moved to an easier exercise by mistake', 'push-up', { targets: { 'push-up': at(9) } }, sets([1], [1]), sets([9], [9]), 'failed'],
  ['a plan that should have moved to an easier exercise', 'push-up', { targets: { 'push-up': at(9) } }, sets([50], [50]), sets([5], [5]), 'failed'],
  ['an offer that was missed', 'incline-push-up', { targets: { 'incline-push-up': at(15) } }, sets([15], [1]), sets([15], [15]), 'easy'],
  ['an offer of a harder exercise', 'incline-push-up', { targets: { 'incline-push-up': at(10) } }, sets([100], [100]), sets([10], [10]), 'easy'],
])('same result as typing it right: %s', (_, id, more, wrong, right, feedback) => {
  let start = fresh(more)
  if (!start.plan!.days[0].items.some(i => i.id === id)) start = { ...start, plan: { ...start.plan!, days: [{ ...start.plan!.days[0], items: [{ place: 'chestMore', main: false, id }] }, start.plan!.days[1]] } }
  const typed = log(id, right, feedback, start)
  expect(correct(log(id, wrong, feedback, start), id, right)).toEqual({ ...typed, undo: null })
})

test('two workouts on one day: only the one that set the next weight can change it', () => {
  const first = (weight: number) => log('bench-press', sets([6, weight], [6, weight]), 'easy', oneDay())
  const second = done(edit(first(40), 'bench-press', { work: sets([5, 30]) }, BEFORE), BEFORE)
  expect(second.targets[KEY].value).toBe(42.5)
  expect(correct(second, 'bench-press', sets([6, 30]), 1).targets).toEqual(second.targets)
  const wrongFirst = done(edit(first(400), 'bench-press', { work: sets([3, 40]) }, BEFORE), BEFORE)
  expect(correct(wrongFirst, 'bench-press', sets([6, 40], [6, 40])).targets).toEqual(first(40).targets)
})

test('two workouts corrected one after the other', () => {
  const next = addDays(D, -1)
  const wrong = done(edit(log('bench-press', sets([6, 400], [6, 400]), undefined, oneDay()), 'bench-press', { work: sets([1, 40], [8, 40]) }, next), next)
  const one = correct(wrong, 'bench-press', sets([6, 40], [6, 40]))
  expect(one.targets[KEY]).toMatchObject({ value: 40, last: BEFORE })
  expect(correct(one, 'bench-press', sets([8, 40], [8, 40]), 1).targets[KEY]).toMatchObject({ value: 42.5, last: next })
})

test('a workout logged as history only never changes the next weight', () => {
  const today = { ...fresh({ targets: { [KEY]: at(40) } }), sessions: [{ date: addDays(D, -1), day: 'fullB' as const, entries: [] }] }
  const past = pastWorkout(today, BEFORE, D)!
  const saved = savePastWorkout(today, edit(past, 'bench-press', { work: sets([6, 50], [1, 50]) }, BEFORE), D)
  expect(saved.sessions[0].entries[0].goal).toBeUndefined()
  expect(correct(saved, 'bench-press', sets([6, 50], [6, 50])).targets).toEqual(today.targets)
})

test('correcting an older workout halfway through today ends as if it had been typed right', () => {
  for (const [wrong, right] of [[6, 7], [7, 6]] as const) {
    const start = (reps: number) => log('bench-press', sets([reps, 40], [reps, 40]), undefined, oneDay())
    const today = edit(start(wrong), 'bench-press', { work: [...sets([7, 40]), { amount: wrong + 1, done: false }] }, D)
    const fixed = correct(today, 'bench-press', sets([right, 40], [right, 40]))
    expect(parseData(JSON.stringify(fixed)).ok).toBe(true)
    expect(find(fixed, 'bench-press', D).work.map(s => s.amount)).toEqual([7, right + 1])
    const finished = (d: Data) => done(edit(d, 'bench-press', { work: sets([7, 40], [7, 40]) }, D), D).targets
    expect(finished(fixed)).toEqual(finished(start(right)))
  }
})

test('older saves: a short bodyweight set or a fix of reps alone does not lower the next workout', () => {
  const d = fresh({ targets: { 'push-up': at(11, { last: BEFORE }), [KEY]: at(40, { last: BEFORE, reps: 8 }) }, sessions: [{ date: BEFORE, day: 'fullA', entries: [
    { id: 'push-up', sets: 2, reps: 0, value: 10, amounts: [10, 10] }, { id: 'bench-press', sets: 2, reps: 7, low: 6, value: 40, amounts: [7, 7] }] }] })
  expect(correct(d, 'push-up', sets([10], [3])).targets).toEqual(d.targets)
  expect(correct(d, 'bench-press', sets([7, 40], [6, 40])).targets).toEqual(d.targets)
})

test('a changed weight step or profile does not leave the wrong weight behind', () => {
  const wrong = log('bench-press', sets([6, 400], [6, 400]), 'easy')
  const d = updateProfile({ ...wrong, steps: { 'bench-press': 5 } }, { ...strongClimber, birthday: '1960-01-01' }, D)
  expect(correct(d, 'bench-press', sets([6, 40], [6, 40])).targets[KEY].value).toBe(42.5) // the step it was done with
})

test('a wrong weight cannot come back through a later correction, also with a new weight step', () => {
  const next = addDays(D, -1)
  const wrong = done(edit(log('bench-press', sets([6, 400], [6, 400]), 'easy', oneDay()), 'bench-press', { work: sets([8, 40], [8, 40]) }, next), next)
  const one = correct({ ...wrong, steps: { 'bench-press': 5 } }, 'bench-press', sets([6, 40], [6, 40]))
  expect(one.targets).toEqual(wrong.targets)
  expect(correct(one, 'bench-press', sets([8, 40], [3, 40]), 1).targets[KEY]).toMatchObject({ value: 42.5, last: BEFORE })
  expect(correct(one, 'bench-press', sets([6, 50], [6, 50]), 1).targets[KEY]).toMatchObject({ value: 50, last: next })
})

test('an offer caused by the typo goes, also when a later workout counted', () => {
  const next = addDays(D, -1)
  const base = oneDay({ targets: { 'incline-push-up': at(10) } })
  const start = { ...base, plan: { ...base.plan!, days: [{ ...base.plan!.days[0], items: [{ place: 'chest' as const, main: false, id: 'incline-push-up' }] }] } }
  const d = done(edit(log('incline-push-up', sets([100], [100]), 'easy', start), 'incline-push-up', { value: 10, work: sets([10], [10]) }, next), next)
  expect(d.notices).toHaveLength(1)
  const right = correct(d, 'incline-push-up', sets([10], [10]))
  expect(right.notices).toEqual([])
  expect(right.targets).toEqual(d.targets)
})

test('sets not done yet today follow the correction', () => {
  const d = edit(log('bench-press', sets([6, 400], [6, 400]), undefined, oneDay()), 'bench-press', { work: [...sets([6, 40]), { amount: 6, done: false }] }, D)
  const right = find(correct(d, 'bench-press', sets([6, 40], [6, 40])), 'bench-press', D)
  expect(right).toMatchObject({ value: 40, done: false, work: [{ weight: 40, done: true }, { done: false }] })
  expect(right.work[1].weight).toBeUndefined()
  const push = edit(log(PUSH, sets([100], [100]), undefined, oneDay({ targets: { [PUSH]: at(10) } })), PUSH, { work: [...sets([10]), { amount: 100, done: false }] }, D)
  expect(find(correct(push, PUSH, sets([10], [10])), PUSH, D).work.map(s => s.amount)).toEqual([10, 10])
})

test('a workout from an older save, corrected before one that did not count', () => {
  const next = addDays(D, -1)
  const wrong = log('bench-press', sets([6, 400], [6, 400]), undefined, oneDay())
  const old = { ...wrong, sessions: wrong.sessions.map(s => ({ ...s, entries: s.entries.map(({ goal: _, ...e }) => e) })) }
  const d = done(edit(old, 'bench-press', { work: sets([3, 40]) }, next), next)
  const one = correct(d, 'bench-press', sets([6, 40], [6, 40]))
  expect(one.targets[KEY].value).toBe(40)
  expect(correct(one, 'bench-press', sets([4, 40]), 1).targets[KEY].value).toBe(40)
})

test('swaps caused by a typo go back on every day, also after OK, and nothing else moves', () => {
  const place = { place: 'chestMore' as const, main: false }
  const base = fresh({ targets: { 'push-up': at(9) } })
  const days = [
    { ...base.plan!.days[0], items: [{ ...place, id: 'push-up' }] },
    { ...base.plan!.days[1], items: [{ ...place, id: 'incline-push-up' }, { ...place, id: 'push-up' }] }]
  const d = log('push-up', sets([5], [5]), 'failed', { ...base, plan: { ...base.plan!, days } })
  expect(d.plan!.days.map(x => x.items.map(i => i.id))).not.toEqual([['push-up'], ['incline-push-up', 'push-up']])
  const right = correct({ ...d, notices: [] }, 'push-up', sets([9], [9]))
  expect(right.plan!.days).toEqual(days)
  expect(parseData(JSON.stringify(d)).ok && parseData(JSON.stringify(right)).ok).toBe(true)
})

test('a set ticked and unticked again today asks for the corrected reps', () => {
  const d = edit(log(PUSH, sets([100], [100]), undefined, oneDay({ targets: { [PUSH]: at(10) } })), PUSH, { work: sets([100], [100]).map(s => ({ ...s, done: false })) }, D)
  expect(find(correct(d, PUSH, sets([10], [10])), PUSH, D).work.map(s => s.amount)).toEqual([10, 10])
})

test('a later bodyweight workout done right counts once the typo before it is gone', () => {
  const next = addDays(D, -1)
  const start = oneDay({ targets: { [PUSH]: at(10) } })
  const then = (d: Data) => edit(d, PUSH, { work: sets([10], [10]) }, next)
  const wrong = log(PUSH, sets([100], [100]), undefined, start), typed = log(PUSH, sets([10], [10]), undefined, start)
  const right = done(then(typed), next).targets
  expect(right[PUSH].value).toBe(11)
  expect(correct(done(then(wrong), next), PUSH, sets([10], [10])).targets).toEqual(right)
  expect(done(correct(then(wrong), PUSH, sets([10], [10])), next).targets).toEqual(right)
})

test('sets ticked and unticked today, when the correction moves the plan or the weight', () => {
  const pull = fresh({ profile: { ...strongClimber, weightKg: 75 }, targets: { 'pull-up': at(3) } })
  const start = { ...pull, plan: { ...pull.plan!, days: [{ ...pull.plan!.days[0], items: [{ place: 'pullUp' as const, main: false, id: 'pull-up' }] }] } }
  const d = edit(log('pull-up', sets([5], [5]), 'failed', start), 'pull-up', { work: sets([5], [5]).map(s => ({ ...s, done: false })) }, D)
  const right = correct(d, 'pull-up', sets([3], [3]))
  expect(right.plan!.days[0].items[0].id).not.toBe('pull-up')
  expect(parseData(JSON.stringify(right)).ok).toBe(true)
  const bench = edit(log('bench-press', sets([6, 400], [6, 400]), undefined, oneDay()), 'bench-press', { work: sets([7, 400], [7, 400]).map(s => ({ ...s, done: false })) }, D)
  const item = find(correct(bench, 'bench-press', sets([6, 40], [6, 40])), 'bench-press', D)
  expect(item.work.map(s => s.weight ?? item.value)).toEqual([40, 40])
})

test('an exercise that hurts by now does not come back into the plan', () => {
  const base = fresh({ targets: { 'push-up': at(9) } })
  const d = log('push-up', sets([5], [5]), 'failed', { ...base, plan: { ...base.plan!, days: [{ ...base.plan!.days[0], items: [{ place: 'chestMore', main: false, id: 'push-up' }] }] } })
  const right = correct({ ...d, profile: { ...strongClimber, pain: ['shoulder'] } }, 'push-up', sets([9], [9]))
  expect(right.plan).toEqual(d.plan)
})

test('a later workout that met the right goal counts, also for reps and after a break', () => {
  const next = addDays(D, -1)
  const start = oneDay({ targets: { [KEY]: at(40) } })
  const then = (d: Data, id: string, work: WorkSet[], date: string) => done(edit(d, id, { work }, date), date)
  const bench = (first: number) => then(log('bench-press', sets([first, 40], [first, 40]), undefined, start), 'bench-press', sets([7, 40], [7, 40]), next)
  expect(correct(bench(7), 'bench-press', sets([6, 40], [6, 40])).targets).toEqual(bench(6).targets)
  const LATE = addDays(BEFORE, 19)
  const raise = (first: number) => then(log(PUSH, sets([first], [first]), undefined, oneDay({ targets: { [PUSH]: at(10) } })), PUSH, sets([9], [9]), LATE)
  expect(correctSession(raise(100), 0, [correctEntry(raise(100).sessions[0].entries[0], sets([10], [10]))], addDays(LATE, 1)).targets).toEqual(raise(10).targets)
})

test('an older save, corrected before a later workout that counted', () => {
  const next = addDays(D, -1)
  const wrong = log('bench-press', sets([6, 400], [6, 400]), undefined, oneDay())
  const old = { ...wrong, sessions: wrong.sessions.map(s => ({ ...s, entries: s.entries.map(({ goal: _, ...e }) => e) })) }
  const one = correct(done(edit(old, 'bench-press', { work: sets([8, 40], [8, 40]) }, next), next), 'bench-press', sets([6, 40], [6, 40]))
  expect(correct(one, 'bench-press', sets([8, 40], [3, 40]), 1).targets[KEY].value).toBe(40)
})

const push = (id: string, value: number, sessions = 5) => {
  const base = oneDay({ targets: { [id]: at(value, { sessions }) } })
  return { ...base, plan: { ...base.plan!, days: [{ ...base.plan!.days[0], items: [{ place: 'chestMore' as const, main: false, id }] }] } }
}
/** One workout a day from BEFORE on, each with its own sets. */
const run = (d: Data, id: string, ...all: [WorkSet[], Feedback?][]) => all.reduce((x, [work, feedback], n) => {
  const date = addDays(BEFORE, n)
  return done(edit(x, id, { work, feedback }, date), date)
}, d)

test('a fractional target of an older version does not make the save unreadable', () => {
  const d = log(PUSH, sets([100], [100]), undefined, oneDay({ targets: { [PUSH]: at(10.5) } }))
  const draft = edit(d, PUSH, { work: [...sets([100]), { amount: 100, done: false }] }, D)
  expect(parseData(JSON.stringify(correct(draft, PUSH, sets([11], [1])))).ok).toBe(true)
})

test('what later workouts said about the exercise stays, and what they earn is added', () => {
  const id = 'incline-push-up'
  const all = sets([15], [15])
  const twice = run(push(id, 15), id, [all, 'easy'], [all, 'easy'], [all, 'hard'])
  expect(twice.notices).toHaveLength(1)
  expect(correct(twice, id, sets([10], [10])).notices).toEqual(twice.notices)
  const right = run(push(id, 14), id, [sets([14], [14])], [all, 'easy'])
  expect(right.notices).toHaveLength(1)
  const fixed = correct(run(push(id, 14), id, [sets([100], [100])], [all, 'easy']), id, sets([14], [14]))
  expect([fixed.notices, fixed.targets]).toEqual([right.notices, right.targets])
})

test('two corrections in a row do not make a known exercise new again', () => {
  const start = oneDay({ targets: { [KEY]: at(40, { sessions: 2 }) } })
  const two = (a: number, b: number) => run(start, 'bench-press', [sets([6, 40], [a, 40])], [sets([7, 40], [b, 40])])
  const fixed = correct(correct(two(1, 1), 'bench-press', sets([6, 40], [6, 40])), 'bench-press', sets([7, 40], [7, 40]), 1)
  expect(fixed.targets).toEqual(two(6, 7).targets)
  expect(fixed.targets[KEY].sessions).toBe(4)
})

test('unticking a set and correcting twice leave no old number in today’s workout', () => {
  const d = log(PUSH, sets([10], [1]), undefined, oneDay({ targets: { [PUSH]: at(10, { good: 1 }) } }))
  const today = edit(d, PUSH, { work: [...sets([10]), { amount: 10, done: false }] }, D)
  const fixed = correct(today, PUSH, sets([10], [10]))
  expect(find(fixed, PUSH, D)).toMatchObject({ value: 11, work: [{ amount: 10 }, { amount: 11 }] })
  expect(correct(fixed, PUSH, sets([10], [1])).draft!.items).toEqual(today.draft!.items)
})

test('a swap caused by a typo goes back whatever the level, but not in a plan made since', () => {
  const d = run(push('pull-up', 9), 'pull-up', [sets([3], [3]), 'failed'])
  expect(d.plan!.days[0].items[0].id).not.toBe('pull-up')
  expect(correct(d, 'pull-up', sets([9], [9])).plan!.days[0].items[0].id).toBe('pull-up')
  const rebuilt = updateProfile(d, { ...strongClimber, experience: 0 }, BEFORE)
  expect(parseData(JSON.stringify(rebuilt)).ok).toBe(true)
  expect(correct(rebuilt, 'pull-up', sets([9], [9])).plan).toEqual(rebuilt.plan)
  const typo = updateProfile(run(push('pull-up', 3), 'pull-up', [sets([30], [30]), 'failed']), { ...strongClimber, experience: 3 }, BEFORE)
  expect(correct(typo, 'pull-up', sets([3], [3])).plan).toEqual(typo.plan)
})

test('older saves: one lighter set does not lower the next weight', () => {
  const d = fresh({ targets: { [KEY]: at(60, { last: BEFORE, reps: 8 }) }, sessions: [{ date: BEFORE, day: 'fullA', entries: [
    { id: 'bench-press', sets: 3, reps: 7, low: 6, value: 60, amounts: [7, 7, 7] }] }] })
  expect(correct(d, 'bench-press', sets([7, 60], [7, 60], [7, 40])).targets[KEY].value).toBe(60)
})

test('a correction that was itself wrong can be corrected with a workout in progress', () => {
  for (const work of [[...sets([10]), { amount: 100, done: false }], [...sets([100]), { amount: 100, done: false }].map(s => ({ ...s, done: false }))]) {
    const today = edit(log(PUSH, sets([100], [100]), undefined, oneDay({ targets: { [PUSH]: at(10) } })), PUSH, { work }, D)
    const fixed = correct(correct(today, PUSH, sets([50], [50])), PUSH, sets([10], [10]))
    expect(find(fixed, PUSH, D).work.map(s => s.amount)).toEqual([10, 10])
    expect(find(fixed, PUSH, D).value).toBe(10)
  }
})

test('an offer earned by an earlier workout stays', () => {
  const id = 'incline-push-up'
  const d = run(push(id, 15), id, [sets([15], [15]), 'easy'], [sets([100], [100]), 'easy'])
  expect(correct(d, id, sets([10], [10]), 1).notices).toEqual(run(push(id, 15), id, [sets([15], [15]), 'easy'], [sets([10], [10]), 'easy']).notices)
})

test('a half-done workout today counts by the lower goal, also when less was reached before', () => {
  const start = oneDay({ targets: { [KEY]: at(40) } })
  const half = edit(log('bench-press', sets([7, 40], [7, 40]), undefined, start), 'bench-press', { work: [...sets([7, 40]), { amount: 8, done: false }] }, D)
  const fixed = correct(half, 'bench-press', sets([6, 40], [6, 40]))
  const after = done(edit(fixed, 'bench-press', { work: sets([7, 40], [7, 40]) }, D), D)
  expect(after.targets[KEY]).toMatchObject({ value: 40, reps: 8, last: D })
})

test('warm-up sets not done yet follow the corrected weight', () => {
  const at400 = log('bench-press', sets([6, 400], [6, 400]), undefined, oneDay())
  const warm = find(at400, 'bench-press', D).warmUp
  const today = edit(at400, 'bench-press', { warmWeights: [warm[0].weight], warmPlan: warm }, D)
  expect(find(correct(today, 'bench-press', sets([6, 40], [6, 40])), 'bench-press', D).warmUp.map(w => w.weight)).toEqual([160, 30])
})

test('a wrong correction can be put right although a later workout counted because of it', () => {
  const d = run(oneDay({ targets: { [PUSH]: at(10) } }), PUSH, [sets([15], [15])], [sets([12], [12])])
  const wrong = correct(d, PUSH, sets([5], [5]))
  expect(wrong.targets[PUSH].value).toBe(12)
  const back = correct(wrong, PUSH, sets([15], [15]))
  expect(back.targets).toEqual(d.targets)
  expect(parseData(JSON.stringify(back)).ok).toBe(true)
})

test('another number of sets asked for shows in a half-done workout', () => {
  const first = log('bench-press', sets([6, 27.5], [1, 27.5]), undefined, fresh({ targets: { [KEY]: at(40, { last: addDays(BEFORE, -65) }) } }))
  const other = done(editItem(first, 0, { done: true }, addDays(BEFORE, 1)), addDays(BEFORE, 1))
  const today = edit(other, 'bench-press', { work: find(other, 'bench-press', D).work.map((s, i) => ({ ...s, done: i === 0 })) }, D)
  const item = find(correct(today, 'bench-press', sets([6, 27.5], [6, 27.5])), 'bench-press', D)
  expect(item.prescribed).toBe(3)
  expect(item.work.map(s => s.done)).toEqual([true, false, false])
})

test('correcting an entry without a goal keeps what later workouts earned', () => {
  const start = run(oneDay({ targets: { [KEY]: at(40, { reps: 7 }) } }), 'bench-press', [sets([7, 40], [7, 40])], [sets([8, 40], [8, 40])])
  const { goal: _, ...old } = start.sessions[0].entries[0]
  const d = { ...start, sessions: [{ ...start.sessions[0], entries: [old] }, start.sessions[1]] }
  expect(correct(d, 'bench-press', sets([7, 40], [6, 40])).targets).toEqual(d.targets)
})

test('an offer that exists only because of a wrong correction goes with it', () => {
  const id = 'incline-push-up'
  const d = run(push(id, 10), id, [sets([20], [20])], [sets([16], [16]), 'easy'])
  const wrong = correct(d, id, sets([12], [12]))
  expect(wrong.notices).toHaveLength(1)
  expect(correct(wrong, id, sets([20], [20])).notices).toEqual(d.notices)
})

test('a later workout keeps the break it was eased for, whatever was logged in between since', () => {
  const start = oneDay({ targets: { [PUSH]: at(10) } })
  const LATE = addDays(BEFORE, 20)
  const world = (first: number) => {
    const d = done(edit(log(PUSH, sets([first], [first]), undefined, start), PUSH, { work: sets([10], [10]) }, LATE), LATE)
    return { ...d, sessions: [d.sessions[0], { date: addDays(BEFORE, 10), day: 'fullB' as const, entries: [] }, d.sessions[1]] }
  }
  const fixed = correctSession(world(100), 0, [correctEntry(world(100).sessions[0].entries[0], sets([10], [10]))], addDays(LATE, 1))
  expect(fixed.targets).toEqual(world(10).targets)
  expect(fixed.targets[PUSH].last).toBe(LATE)
})

test('older saves: a typo corrected one set at a time', () => {
  for (const [id, key, wrong, half, right] of [
    ['bench-press', KEY, sets([6, 400], [6, 400]), sets([6, 40], [6, 400]), sets([6, 40], [6, 40])],
    ['push-up', 'push-up', sets([100], [100]), sets([10], [100]), sets([10], [10])],
  ] as const) {
    const value = wrong[0].weight ?? wrong[0].amount
    const entry = { id, sets: 2, reps: id === 'push-up' ? 0 : 6, value, amounts: wrong.map(s => s.amount) }
    const d = fresh({ targets: { [key]: at(value, { last: BEFORE }) }, sessions: [{ date: BEFORE, day: 'fullA', entries: [entry] }] })
    expect(correct(correct(d, id, [...half]), id, [...right]).targets[key].value).toBe(value / 10)
  }
})
