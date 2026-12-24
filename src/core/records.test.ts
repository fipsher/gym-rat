import { expect, test } from 'vitest'
import { recordsFor } from './records'
import type { Entry, Session } from './types'

const session = (...entries: Entry[]): Session => ({ date: '2026-12-01', day: 'A', entries })
const lift = (value: number, reps: number, id = 'bench-press'): Entry => ({ id, sets: 1, value, reps })
const bench = lift(60, 8)

test('first session, ties, pain, warm-ups and new lighter loads never earn a highlight', () => {
  const r = recordsFor([
    session(bench, lift(60, 10)), session({ ...lift(60, 10), warmWeights: [80] }),
    session({ ...lift(75, 6), feedback: 'pain' }, lift(55, 12), { ...lift(90, 1), sets: 0 }),
  ])
  expect(r.highlights).toEqual([[], [], []])
  expect(r.bests[0].best).toMatchObject({ kg: 60, amount: 10 })
  expect(r.bests[0].loads.map(s => s.kg)).toEqual([60, 55])
})

test('mixed sets stay paired, weight takes priority and every load remembers its best', () => {
  const r = recordsFor([session(bench), session({
    ...lift(55, 6), sets: 3, weights: [65, 55, 60], amounts: [6, 12, 9], feedback: 'failed',
  }), session(lift(55, 13), lift(60, 10))])
  expect(r.highlights[1]).toMatchObject([{ kind: 'weight', current: { kg: 65, amount: 6 }, previous: { kg: 60, amount: 8 } }])
  expect(r.highlights[2]).toMatchObject([{ kind: 'reps', current: { kg: 60, amount: 10 }, previous: { kg: 60, amount: 9 } }])
  expect(r.bests[0].loads.map(s => s.amount)).toEqual([6, 10, 13])
})

test('lower assistance including zero wins, unassisted reps and holds are separate', () => {
  const sets = (kg: number, reps: number, seconds: number) => session(lift(kg, 4, 'assisted-pull-up'),
    lift(reps, 0, 'pull-up'), { ...lift(seconds, 0, 'plank'), amounts: [seconds + 5] })
  const r = recordsFor([sets(10, 5, 30), sets(0, 6, 35)])
  expect(r.highlights[1]).toMatchObject([
    { kind: 'assistance', current: { kg: 0 } }, { kind: 'reps', current: { amount: 6 } },
    { kind: 'duration', current: { amount: 40 } },
  ])
})

test('legacy carries have no inferred seconds', () => {
  const carry = lift(20, 0, 'farmer-carry')
  const r = recordsFor([session(carry), session({ ...carry, amounts: [30] }), session({ ...carry, amounts: [40] })])
  expect(r.highlights[1]).toEqual([])
  expect(r.highlights[2]).toMatchObject([{ kind: 'duration', previous: { amount: 30 }, current: { amount: 40 } }])
  expect(recordsFor([session(carry)]).bests[0].best.amount).toBeUndefined()
})

test('backdated history keeps original indices and earliest tied dates', () => {
  const later = { ...session(bench), date: '2026-12-03' }
  const r = recordsFor([later, session(lift(50, 8)), { ...session(bench), date: '2026-12-02' }])
  expect(r.highlights.map(h => h.length)).toEqual([0, 0, 1])
  expect(r.bests[0].best.date).toBe('2026-12-02')
})
