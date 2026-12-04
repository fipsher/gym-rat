import { byId } from './catalogue'
import { ageOn, daysBetween } from './dates'
import type { Exercise, Plan, Profile } from './types'

/** Estimated first weight before rounding (design 6.3). */
export const rawFirstWeight = (p: Profile, ex: Exercise, date: string) =>
  Math.min(p.weightKg, 100) * (ex.start?.[p.sex === 'f' ? 0 : 1] ?? 0)
  * [1, 1.2, 1.4, 1.6][p.experience] * (ageOn(p.birthday, date) >= 50 ? 0.85 : 1)

export const hurts = (p: Profile, ex: Exercise) => ex.avoid.some(a => p.pain.includes(a))

export function isEligible(p: Profile, id: string, date: string): boolean {
  const ex = byId[id]
  if (hurts(p, ex)) return false
  if (p.known[id]) return true
  return ex.level <= [1, 2, 3, 3][p.experience] && !(ex.kind === 'B' && rawFirstWeight(p, ex, date) < 20)
}

export const extrasDue = (plan: Plan, date: string) => daysBetween(plan.extrasSince, date) >= 28
