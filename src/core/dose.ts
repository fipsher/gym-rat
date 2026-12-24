import { rawFirstWeight } from './select'
import type { DayName, Exercise, PlanItem, Profile, Tag, Target, WorkSet } from './types'

/** Default farmer-carry duration. Only its weight progresses. */
export const CARRY_SECONDS = 30

export const isLoaded = (ex: Exercise) => ex.kind === 'B' || ex.kind === 'D' || ex.kind === 'M'
/** The number is help in kg, so less is harder. */
export const isHelp = (ex: Exercise) => ex.id === 'assisted-pull-up'

/** What the history keeps of the sets that were done. */
export function logged(ex: Exercise, work: WorkSet[], planned: { reps: number; value: number }) {
  const amounts = work.map(s => s.amount)
  const minimum = Math.min(...amounts)
  const loads = work.map(s => s.weight ?? planned.value)
  const weights = isLoaded(ex) && loads.some(w => w !== loads[0]) ? loads : undefined
  // A mixed session is logged in full. Don't prescribe a heavier load based on one top set.
  const value = !isLoaded(ex) ? minimum : isHelp(ex) ? Math.max(...loads) : Math.min(...loads)
  return { sets: work.length, amounts, weights, reps: planned.reps ? minimum : 0, value }
}

export const setsFor = (p: Profile, item: PlanItem, ex: Exercise): number =>
  item.sets ?? (item.main || ex.tags.some(t => (p.focus as Tag[]).includes(t)) ? 3 : 2)

/** Day types that keep the rep ranges they were trained with before the full-body plans. */
export const isLegacy = (day: DayName) => ['A', 'B', 'chestShouldersArms', 'backLegs', 'legsGlutes'].includes(day)

export function repsFor(p: Profile, main: boolean, ex: Exercise, legacy = false): number {
  if (!isLoaded(ex) || ex.id === 'farmer-carry') return 0
  if (legacy) return main ? (p.style === 'stronger' ? 6 : 10) : (p.style === 'stronger' ? 10 : 12)
  if (['lateral-raise', 'rear-delt-fly', 'cable-kickback', 'hip-abduction-machine', 'face-pull'].includes(ex.id)) return 12
  if (['leg-press', 'lying-leg-curl', 'seated-leg-curl', 'hammer-curl', 'bicep-curl', 'tricep-pushdown', 'overhead-tricep-extension'].includes(ex.id)) return 10
  if (['romanian-deadlift', 'dumbbell-romanian-deadlift', 'hip-thrust', 'incline-dumbbell-press', 'split-squat', 'bulgarian-split-squat', 'lat-pulldown', 'seated-row', 'seated-dumbbell-press'].includes(ex.id)) return p.style === 'stronger' ? 8 : 10
  if (main) return p.style === 'stronger' ? 6 : 10
  return p.style === 'stronger' ? 10 : 12
}

/** Double progression: reps climb inside this range before the weight does. Its bottom is repsFor. */
export function repRange(p: Profile, main: boolean, ex: Exercise, legacy = false): { low: number; high: number } | null {
  if (!isLoaded(ex) || ex.id === 'farmer-carry' || isHelp(ex)) return null
  const low = repsFor(p, main, ex, legacy)
  if (legacy) return { low, high: low + (low === 12 ? 3 : 2) }
  const high = low === 12 ? (ex.id === 'hip-abduction-machine' ? 25 : 20)
    : low === 10 ? (main && ex.id !== 'leg-press' ? 12 : 15) : low === 8 ? 12 : 8
  return { low, high }
}

export const targetKey = (ex: Exercise, reps: number) => (isLoaded(ex) ? `${ex.id}@${reps}` : ex.id)

// Steps. A weight sits on a grid: 2.5 kg, or for dumbbells 1 kg up to 10 and then 2 kg.
const EPS = 1e-9
const size = (ex: Exercise, v: number) =>
  ex.step ?? (ex.kind === 'W' ? 1 : ex.kind === 'H' ? 5 : ex.kind === 'D' ? (v > 10 + EPS ? 2 : 1) : 2.5)
const lowest = (ex: Exercise) => (ex.kind === 'B' ? 20 : isHelp(ex) ? 0 : size(ex, 0))
const floor = (ex: Exercise, v: number) => {
  const s = size(ex, v)
  return +((Math.floor(v / s + EPS) * s).toFixed(2))
}

export const roundDown = (ex: Exercise, v: number) => Math.max(lowest(ex), floor(ex, v))
export const stepUp = (ex: Exercise, v: number) => {
  const f = floor(ex, v)
  return Math.max(lowest(ex), +(f + size(ex, f + EPS * 10)).toFixed(2))
}
export const stepDown = (ex: Exercise, v: number) => (v <= lowest(ex) ? v : roundDown(ex, v - EPS * 100))
export const roundNearest = (ex: Exercise, v: number) => {
  const down = floor(ex, v), up = stepUp(ex, v)
  return Math.max(lowest(ex), up - v <= v - down + EPS ? up : down)
}

/** What to start with at this rep count: earlier history first, then a known weight, then the estimate. */
export function firstValue(p: Profile, ex: Exercise, reps: number, targets: Record<string, Target>, date: string): number {
  const own = targets[targetKey(ex, reps)]
  if (own) return own.value
  if (ex.kind === 'W') return ex.id === 'pull-up' ? 3 : ['push-up', 'scapular-pull-up', 'hanging-knee-raise'].includes(ex.id) ? 5 : 10
  if (ex.kind === 'H') return ex.id === 'dead-hang' ? 20 : 30

  const [other] = Object.entries(targets).filter(([k]) => k.startsWith(`${ex.id}@`)).sort((a, b) => (a[1].last < b[1].last ? 1 : -1))
  const oldReps = other ? +other[0].split('@')[1] : 0
  const factor = reps > oldReps ? (1 + oldReps / 30) / (1 + reps / 30) : 1

  if (isHelp(ex)) {
    const help = !other ? p.weightKg * (p.sex === 'f' ? 0.5 : 0.35)
      : factor === 1 ? other[1].value : p.weightKg - (p.weightKg - other[1].value) * factor
    return floor(ex, help) < help - EPS ? stepUp(ex, help) : help
  }
  if (other) return factor === 1 ? other[1].value : roundDown(ex, other[1].value * factor)
  return roundDown(ex, p.known[ex.id] ? p.known[ex.id] * 0.9 : rawFirstWeight(p, ex, date))
}

export function warmUp(ex: Exercise, main: boolean, weight: number): { reps: number; weight: number }[] {
  if (!main || !isLoaded(ex) || isHelp(ex)) return []
  const sets = weight < 60 ? [[0.5, 8], [0.75, 5]] : [[0.4, 8], [0.6, 5], [0.8, 3]]
  return sets.map(([part, reps]) => ({ reps, weight: roundNearest(ex, weight * part) }))
    .filter((s, i, all) => s.weight < weight && s.weight !== all[i - 1]?.weight)
}

/** Accepts a decimal comma. Anything that is not 0–500 leaves the old value. */
export function parseWeight(text: string, old: number): number {
  const clean = text.trim().replace(',', '.')
  if (!/^\d+(\.\d*)?$/.test(clean) || +clean > 500) return old
  return Math.round(+clean * 100) / 100
}
