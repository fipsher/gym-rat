import { describe, expect, test } from 'vitest'
import { inProgress, outdated, parseAdvice, review, type Advice, type Change } from './advice'
import { correctEntry, correctSession } from './correct'
import { emptyData, parseData } from './data'
import { addDays } from './dates'
import { buildPlan } from './days'
import { strongClimber } from './fixtures'
import { pastWorkout, savePastWorkout } from './past'
import { at, D, done, editItem, fresh, item, planned, setEasier, setShort, shown, sets, swapToday, tick } from './testing'
import type { Data } from './types'
import { previewWorkout, todaysWorkout } from './view'
import { undoFinish } from './workout'

const answer = (more: object = {}) => JSON.stringify({ gymRat: 1, changes: [], ...more })
const advice = (...changes: Omit<Change, 'day'>[]): Advice => ({ gymRat: 1, changes: changes.map(c => ({ day: 'fullA', ...c })) })
/** Three workouts, so nothing is held back at the start. */
const base = (more: Partial<Data> = {}): Data => ({
  ...fresh(), targets: { 'bench-press@6': at(40, { reps: 7, good: 1 }) },
  sessions: [6, 4, 2].map((n, i) => ({ date: addDays(D, -n), day: i % 2 ? 'fullA' as const : 'fullB' as const, entries: [] })), ...more,
})
const apply = (d: Data, a: Advice) => review(d, a, D).data
const problem = (d: Data, a: Advice, at = 0) => { const r = review(d, a, D).rows[at]; return 'problem' in r ? r.problem : null }
const BENCH = 'bench-press'

describe('reading an answer', () => {
  test('from a code block inside a longer reply', () => {
    const text = `Here you go {see below}:\n\`\`\`json\n${answer({ note: 'Good {week}', after: 3 })}\n\`\`\`\nTell me {how} it went.`
    expect(parseAdvice(text)).toEqual({ ok: true, advice: { gymRat: 1, note: 'Good {week}', after: 3, changes: [] } })
  })
  test('the last of several answers, typographic quotes, and null for a missing field', () => {
    expect(parseAdvice(`${answer({ note: 'old' })}\n\`\`\`\n${answer({ note: 'new' })}\n\`\`\``)).toMatchObject({ advice: { note: 'new' } })
    expect(parseAdvice('{“gymRat”:\u00a01, “changes”: []}').ok).toBe(true)
    const parsed = parseAdvice('{"changes":[{"day":"fullA","exercise":"plank","swapFor":null,"seconds":35}],"gymRat":1}')
    expect(parsed).toMatchObject({ ok: true, advice: { changes: [{ seconds: 35 }] } })
  })
  test('with braces around it and gymRat not first', () => {
    expect(parseAdvice(`Hi {name}, {"note":"a } b","gymRat":1,"changes":[]} and use {x} later`)).toMatchObject({ ok: true, advice: { note: 'a } b' } })
  })
  test.each([
    ['', 'none'], ['Rest well this week.', 'none'], ['{"a":1}', 'none'], ['{"gymRat": 1, "changes": [', 'invalid'],
    [answer({ changes: undefined }), 'invalid'], [answer({ changes: [{ day: 'fullA', exercise: 'plank', sets: -1 }] }), 'invalid'],
    [answer({ changes: [{ day: 'fullA', exercise: 'plank', weight: '40' }] }), 'invalid'], [answer({ gymRat: 2 }), 'newerVersion'],
  ])('%s is refused: %s', (text, reason) => expect(parseAdvice(text)).toEqual({ ok: false, reason }))
})

describe('changes', () => {
  test('weight and reps become the target of this and later workouts', () => {
    const d = base()
    const { rows, data } = review(d, advice({ exercise: BENCH, weight: 42.5, reps: 6 }), D)
    expect(rows[0]).toMatchObject({ before: { value: 40, reps: 7 }, after: { value: 42.5, reps: 6 } })
    expect(item(data, BENCH)).toMatchObject({ value: 42.5, reps: 6 })
    expect(parseData(JSON.stringify(data)).ok).toBe(true)
    // A good result goes on from there.
    expect(done(tick(data, BENCH)).targets[`${BENCH}@6`]).toMatchObject({ value: 42.5, reps: 7 })
    expect(d.targets[`${BENCH}@6`].value).toBe(40)
  })
  test('a weight goes to the nearest step and reps into the range', () => {
    expect(item(apply(base(), advice({ exercise: BENCH, weight: 41.4, reps: 30 })), BENCH)).toMatchObject({ value: 42.5, reps: 8 })
    expect(item(apply(base(), advice({ exercise: BENCH, reps: 8 })), BENCH)).toMatchObject({ value: 40, reps: 8 })
  })
  test('a weight eased after a break is not eased again', () => {
    const d = base({ targets: { [`${BENCH}@6`]: at(40, { last: addDays(D, -20) }) }, sessions: [20, 19, 18].map(n => ({ date: addDays(D, -n), day: 'fullB', entries: [] })) })
    expect(item(d, BENCH).value).toBe(35)
    expect(item(apply(d, advice({ exercise: BENCH, weight: 40 })), BENCH).value).toBe(40)
  })
  test('sets change in the named day only', () => {
    const data = apply(base(), advice({ exercise: BENCH, sets: 4 }))
    expect(sets(data)[BENCH]).toBe(4)
    expect(data.plan!.days[1]).toEqual(base().plan!.days[1])
  })
  test('a swap takes the place, with numbers for the new exercise', () => {
    const data = apply(base(), advice({ exercise: BENCH, swapFor: 'machine-chest-press', weight: 30, sets: 2 }))
    expect(planned(data, 0)).toContain('machine-chest-press')
    expect(planned(data, 0)).not.toContain(BENCH)
    expect(item(data, 'machine-chest-press')).toMatchObject({ value: 30, sets: 2 })
  })
  test('what is refused changes nothing', () => {
    const d = base({ profile: { ...strongClimber, pain: ['wrist'] } })
    const refused: [string, Omit<Change, 'day'>][] = [
      ['notInPlan', { exercise: 'squat-jump' }], ['unknown', { exercise: BENCH, swapFor: 'constructor' }], ['already', { exercise: BENCH, swapFor: 'squat' }],
      ['hurts', { exercise: BENCH, swapFor: 'push-up' }], ['swappedOut', { exercise: 'squat', swapFor: 'machine-row' }],
      ['sets', { exercise: BENCH, sets: 6 }], ['unit', { exercise: BENCH, seconds: 30 }], ['tooMuch', { exercise: BENCH, weight: 60 }],
      ['same', { exercise: BENCH, weight: 40, reps: 7 }],
    ]
    const all = { ...d, swappedOut: ['machine-row'] }
    for (const [why, change] of refused) {
      expect([why, problem(all, advice(change))]).toEqual([why, why])
      expect(apply(all, advice(change))).toBe(all)
    }
    expect(problem(d, { gymRat: 1, changes: [{ day: 'chest', exercise: BENCH, sets: 2 }] })).toBe('notInPlan')
  })
  test('a second change of the same weight is refused', () => {
    const a = advice({ exercise: BENCH, weight: 45 }, { exercise: BENCH, weight: 55 })
    expect(problem(base(), a, 1)).toBe('twice')
    expect(item(apply(base(), a), BENCH).value).toBe(45)
  })
  test('with help, less is harder', () => {
    const d = base({ targets: { 'assisted-pull-up@6': at(40) } })
    expect(shown(d)).toContain('assisted-pull-up')
    expect(problem(d, advice({ exercise: 'assisted-pull-up', weight: 10 }))).toBe('tooMuch')
    expect(problem(d, advice({ exercise: 'assisted-pull-up', weight: 60 }))).toBeNull()
  })
  test('a skipped change is still described but not made', () => {
    const { rows, data } = review(base(), advice({ exercise: BENCH, sets: 4 }, { exercise: 'squat', sets: 2 }), D, new Set([0]))
    expect(rows[0]).toMatchObject({ after: { sets: 4 } })
    expect(sets(data)).toMatchObject({ [BENCH]: 3, 'squat': 2 })
  })
})

describe('the workout of today', () => {
  test('one in progress is noticed; one with nothing ticked keeps its own choices', () => {
    expect(inProgress(tick(base(), BENCH), D)).toBe(true)
    const d = swapToday(setEasier(setShort(base(), true), true), 'squat', 'leg-press')
    expect(inProgress(d, D)).toBe(false)
    const data = apply(d, advice({ exercise: BENCH, weight: 42.5 }))
    expect(data.draft).toMatchObject({ short: true, easier: true })
    expect(shown(data)).toContain('leg-press')
    expect(item(data, BENCH).value).toBe(42.5)
  })
  test('a swap for today gives way when the plan now has that exercise', () => {
    const d = swapToday(base(), 'squat', 'machine-chest-press')
    const list = shown(apply(d, advice({ exercise: BENCH, swapFor: 'machine-chest-press' })))
    expect(list.filter(x => x === 'machine-chest-press')).toHaveLength(1)
    expect(list).toContain('squat')
  })
})

describe('an easier next workout', () => {
  const easy: Advice = { gymRat: 1, easier: true, changes: [] }
  test('takes one set off until it is finished, and undo brings it back', () => {
    const d = base(), data = apply(d, easy)
    expect(sets(data)[BENCH]).toBe(sets(d)[BENCH] - 1)
    expect(parseData(JSON.stringify(data))).toMatchObject({ ok: true, data: { easierNext: true } })
    const tomorrow = addDays(D, 1)
    expect(todaysWorkout(data, tomorrow).easier).toBe(true)
    const after = done(editItem(data, BENCH, { done: true }, tomorrow), tomorrow)
    expect(after.easierNext).toBeUndefined()
    expect(todaysWorkout(after, addDays(D, 3)).easier).toBe(false)
    expect(undoFinish(after).easierNext).toBe(true)
  })
  test('only the first planned gym day shows it, and the person can turn it off', () => {
    const d = base({ weeks: [{ from: '2026-11-02', days: { gym: [4, 6], climbing: [], dance: [], sport: [] } }] })
    const data = apply(d, easy)
    expect(previewWorkout(data, 0, '2026-12-04', D).easier).toBe(true)
    expect(previewWorkout(data, 1, '2026-12-06', D).easier).toBe(false)
    expect(todaysWorkout(setEasier(data, false), addDays(D, 1)).easier).toBe(false)
  })
  test('is not offered twice', () => expect(review(apply(base(), easy), easy, D).easier).toBe(false))
})

test('an answer to an older summary is noticed', () => {
  expect(outdated(base(), { gymRat: 1, after: 2, changes: [] })).toBe(true)
  expect(outdated(base(), { gymRat: 1, after: 3, changes: [] })).toBe(false)
  expect(outdated(base(), { gymRat: 1, changes: [] })).toBe(false)
})

test('every exercise of every plan can take its own numbers back', () => {
  for (const n of [1, 2, 3, 4]) {
    const d: Data = { ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, n, [], D) }
    for (const day of d.plan!.days) for (const i of day.items)
      expect(problem(d, { gymRat: 1, changes: [{ day: day.theme, exercise: i.id!, sets: 5 }] })).toBeNull()
  }
})

describe('advice next to what the app already does', () => {
  const heavier = advice({ exercise: BENCH, weight: 45, reps: 6 })
  const target = (d: Data) => d.targets[`${BENCH}@6`]

  test('correcting the workout before it leaves the advice alone; correcting the one after it does not', () => {
    const first = done(tick(base(), BENCH))
    const advised = apply(first, advice({ exercise: BENCH, weight: 45, reps: 6 }))
    const fix = (d: Data, index: number, amount: number) =>
      correctSession(d, index, d.sessions[index].entries.map(e => correctEntry(e, Array.from({ length: e.sets }, () => ({ amount, weight: e.value, done: true })))), D)
    expect(target(fix(advised, 3, 5))).toMatchObject({ value: 45, reps: 6 })
    const both = done(tick({ ...advised, sessions: [...advised.sessions, { date: D, day: 'fullB', entries: [] }] }, BENCH))
    expect(target(both)).toMatchObject({ value: 45, reps: 7 })
    expect(target(both).advised).toBeUndefined()
    expect(target(fix(both, 5, 8))).toMatchObject({ value: 47.5, reps: 6 }) // top of the range
    expect(target(fix(both, 3, 5))).toEqual(target(both))
  })
  test('logging an earlier day leaves the advice alone, also for an exercise without a target', () => {
    const d = { ...apply({ ...fresh(), weeks: [] }, advice({ exercise: BENCH, weight: 35 })) }
    const yesterday = addDays(D, -1)
    const edited = pastWorkout(d, yesterday, D)!
    const saved = savePastWorkout(d, editItem(edited, BENCH, { done: true }, yesterday), D)
    expect(saved.sessions).toHaveLength(1)
    expect(target(saved)).toMatchObject({ value: 35 })
    const fixed = correctSession(saved, 0, saved.sessions[0].entries.map(e => correctEntry(e, [{ amount: 4, weight: 30, done: true }])), D)
    expect(fixed.sessions[0].entries[0].value).toBe(30)
    expect(target(fixed)).toEqual(target(saved))
  })
  test('logging a day after the advice counts for it', () => {
    const d = apply(base(), heavier), later = addDays(D, 1)
    const edited = pastWorkout(d, later, addDays(D, 2))!
    const saved = savePastWorkout(d, editItem(edited, BENCH, { done: true }, later), addDays(D, 2))
    expect(target(saved)).toMatchObject({ value: 45, reps: 7 })
    expect(target(saved).advised).toBeUndefined()
  })
  test('a careful start after a long break stays, at the advised weight', () => {
    const d: Data = {
      ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, 4, [], D), targets: { [`${BENCH}@6`]: at(60, { last: addDays(D, -70) }) },
      sessions: [{ date: addDays(D, -70), day: 'shouldersArms', entries: [] }],
    }
    expect(item(d, BENCH)).toMatchObject({ value: 40, sets: 2 })
    const data = apply(d, { gymRat: 1, changes: [{ day: 'chest', exercise: BENCH, weight: 45, reps: 7 }] })
    expect(item(data, BENCH)).toMatchObject({ value: 45, sets: 2, reps: 7 })
    expect(item(data, BENCH, addDays(D, 20)).value).toBe(40) // another break counts again
    const other = { ...d, targets: { [`${BENCH}@10`]: at(55, { last: addDays(D, -70) }) } }
    expect(item(other, BENCH).sets).toBe(2)
    expect(item(apply(other, { gymRat: 1, changes: [{ day: 'chest', exercise: BENCH, weight: item(other, BENCH).value + 2.5 }] }), BENCH).sets).toBe(2)
  })
  test('a weight shared by two days is named', () => {
    const d: Data = { ...fresh(), plan: { ...fresh().plan!, days: fresh().plan!.days.map(x => ({ ...x, items: fresh().plan!.days[0].items })) } }
    expect(review(d, heavier, D).rows[0]).toMatchObject({ also: ['fullB'] })
    expect(review(d, advice({ exercise: BENCH, sets: 2 }), D).rows[0]).toMatchObject({ also: [] })
  })
  test('an offer to make the same swap goes', () => {
    const d = base({ notices: [{ kind: 'variant', from: BENCH, to: 'dumbbell-bench-press' }] })
    expect(apply(d, heavier).notices).toHaveLength(1)
    expect(apply(d, advice({ exercise: BENCH, swapFor: 'dumbbell-bench-press' })).notices).toEqual([])
  })
  test('a typed weight between steps is kept when only the reps change', () => {
    const d = base({ targets: { [`${BENCH}@6`]: at(41, { reps: 7 }) } })
    expect(item(apply(d, advice({ exercise: BENCH, weight: 41, reps: 8 })), BENCH)).toMatchObject({ value: 41, reps: 8 })
  })
  test('what was typed for today stays unless the advice is about it', () => {
    const d = editItem(editItem(base(), BENCH, { value: 44 }), 'squat', { value: 30 })
    const data = apply(d, heavier)
    expect(item(data, 'squat').value).toBe(30)
    expect(item(data, BENCH).value).toBe(45)
  })
})
