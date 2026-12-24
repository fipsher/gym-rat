import { expect, test } from 'vitest'
import { addDays } from './dates'
import { setShort as setShortOn } from './draft'
import { loggedOn, pastWorkout, savePastWorkout } from './past'
import { nextDay } from './schedule'
import { swapChoices, swapToday as swapTodayAt } from './swap'
import { D, done, editItem, fresh, index, shown, tick } from './testing'
import { todaysWorkout } from './view'
import { attachRecording, undoFinish } from './workout'

test('a late finish uses the original draft and can be undone', () => {
  const yesterday = addDays(D, -1)
  const d = editItem(fresh(), 'bench-press', { value: 40, done: true }, yesterday)
  const past = pastWorkout(d, yesterday, D)!
  const saved = savePastWorkout(d, past, D)
  expect(saved).toEqual(done(d, yesterday))
  expect(undoFinish(saved)).toEqual(d)
  expect(savePastWorkout(saved, past, D)).toBe(saved)
  expect(pastWorkout(d, D, D)).toBeNull()
  expect(pastWorkout(d, addDays(D, 1), D)).toBeNull()
})

test('inserting a past session keeps later results, recordings and a live draft', () => {
  const yesterday = addDays(D, -1)
  const later = attachRecording(done(tick(fresh(), 'bench-press')), 0, { id: 1, minutes: 45 })
  const d = tick(later, 'seated-row')
  const past = pastWorkout(d, yesterday, D)!
  expect(past.targets).toEqual({})
  const saved = savePastWorkout(d, editItem(past, 'bench-press', { done: true }, yesterday), D)
  expect(saved.sessions.map(s => s.date)).toEqual([yesterday, D])
  expect(saved.sessions[1]).toEqual(later.sessions[0])
  expect(saved.targets).toEqual(d.targets)
  expect(saved.draft).toEqual(d.draft)
  expect(nextDay(saved)).toBe(nextDay(d))
})

test('a past workout can be saved with a swap, which leaves the plan and swapped-out list alone', () => {
  const yesterday = addDays(D, -1)
  const d = fresh()
  const past = pastWorkout(d, yesterday, D)!
  const swapped = swapTodayAt(past, index(past, 'squat', yesterday), 'leg-press', yesterday)
  const saved = savePastWorkout(d, editItem(swapped, 'leg-press', { done: true, value: 80 }, yesterday), D)
  expect(saved.sessions).toMatchObject([{ date: yesterday, day: 'fullA', entries: [{ id: 'leg-press', value: 80 }] }])
  expect(Object.keys(saved.targets).map(k => k.split('@')[0])).toEqual(['leg-press'])
  expect([saved.plan, saved.swappedOut]).toEqual([d.plan, []])
})

test('swap choices for a past workout leave out what that day already has', () => {
  const yesterday = addDays(D, -1)
  const d = done(tick(swapTodayAt(fresh(), index(fresh(), 'squat'), 'leg-press', D), 'leg-press'))
  const saved = { ...d, sessions: d.sessions.map(s => ({ ...s, date: yesterday })) }
  const past = pastWorkout(saved, yesterday, D)!
  const logged = loggedOn(saved, yesterday)
  expect(logged).toEqual(['leg-press'])
  const { suggested, all } = swapChoices(past, index(past, 'squat', yesterday), yesterday, logged)
  expect(suggested).toHaveLength(3)
  expect([...suggested, ...all]).not.toContain('leg-press')
  expect(loggedOn(saved, D)).toEqual([])
})

test('a swap in an unfinished short workout stays in the past editor', () => {
  const yesterday = addDays(D, -1)
  const fifth = todaysWorkout(fresh(), yesterday).items[4]
  const d = setShortOn(editItem(fresh(), fifth.ex.id, { done: true }, yesterday), true, yesterday)
  const past = pastWorkout(d, yesterday, D)!
  const [id] = swapChoices(past, fifth.index, yesterday).suggested
  expect(shown(swapTodayAt(past, fifth.index, id, yesterday), yesterday)[4]).toBe(id)
})
