import { ageOn } from './dates'
import type { Profile } from './types'

/** Null under 18: no numbers for minors. */
export function foodNumbers(p: Profile, date: string): { proteinLow: number; proteinHigh: number; calories: number } | null {
  const age = ageOn(p.birthday, date)
  if (age < 18) return null
  const m2 = (p.heightCm / 100) ** 2
  const kg = p.weightKg / m2 >= 30 ? 25 * m2 : p.weightKg
  const grams = (perKg: number) => Math.round(perKg * kg + 1e-9) // 144.5 must not fall to 144.4999
  const resting = 10 * p.weightKg + 6.25 * p.heightCm - 5 * age + (p.sex === 'm' ? 5 : -161) // Mifflin-St Jeor
  return { proteinLow: grams(1.6), proteinHigh: grams(2), calories: Math.round((resting * 1.5) / 50) * 50 }
}
