import { byId } from './catalogue'
import { LETTERS, SLOTS } from './data'
import { ageOn, daysBetween } from './dates'
import type { Exercise, Focus, Letter, Plan, Profile, Slot, Workout } from './types'

const words = (s: string) => s.split(' ')
const ab = (A: string, B: string) => ({ A: words(A), B: words(B) })

// Design 6.1. Order is preference.
const LEGS_B = 'romanian-deadlift dumbbell-romanian-deadlift cable-pull-through seated-leg-curl'
const legs = {
  default: ab('squat goblet-squat leg-press hip-thrust glute-bridge', LEGS_B),
  glutes: ab('hip-thrust glute-bridge cable-pull-through', LEGS_B),
}
const push = {
  stronger: ab('bench-press dumbbell-bench-press machine-chest-press incline-push-up tricep-pushdown',
    'seated-dumbbell-press machine-shoulder-press incline-push-up tricep-pushdown'),
  shape: ab('seated-dumbbell-press machine-shoulder-press incline-push-up tricep-pushdown',
    'dumbbell-bench-press machine-chest-press push-up incline-push-up tricep-pushdown'),
}
const pull = {
  stronger: ab('seated-row machine-row one-arm-dumbbell-row', 'lat-pulldown assisted-pull-up machine-row'),
  shape: ab('lat-pulldown assisted-pull-up seated-row', 'one-arm-dumbbell-row machine-row'),
}
const core = ab('hanging-knee-raise plank dead-bug', 'pallof-press side-plank dead-bug')
const focusLists: Record<Focus, Record<Letter, string[]>> = {
  upper: ab('assisted-pull-up lateral-raise incline-dumbbell-press', 'incline-dumbbell-press face-pull rear-delt-fly'),
  climbing: ab('dead-hang scapular-pull-up wrist-extension', 'pull-up assisted-pull-up farmer-carry wrist-curl face-pull'),
  glutes: ab('split-squat hip-abduction-machine cable-kickback', 'step-up cable-kickback reverse-lunge'),
  back: ab('seated-row face-pull machine-row', 'one-arm-dumbbell-row rear-delt-fly back-extension'),
  arms: ab('bicep-curl tricep-pushdown', 'hammer-curl overhead-tricep-extension'),
  legs: ab('leg-press standing-calf-raise bulgarian-split-squat', 'lying-leg-curl split-squat seated-leg-curl'),
  core: ab('pallof-press side-plank', 'dead-bug plank'),
  allRound: ab('lateral-raise split-squat face-pull', 'face-pull bicep-curl'),
}

/** The slot's own list, then what it may borrow from when that is exhausted. */
function slotLists(p: Profile, letter: Letter, slot: Slot): [own: string[], borrowed: string[]] {
  const coreList = core[letter].filter(id => id !== 'hanging-knee-raise' || p.focus.includes('climbing'))
  switch (slot) {
    case 'legs': return [(p.focus.includes('glutes') ? legs.glutes : legs.default)[letter], []]
    case 'push': return [push[p.style][letter], []]
    case 'pull': return [pull[p.style][letter], []]
    case 'core': return [coreList, []]
  }
  // Three focuses: A uses 1 and 2, B uses 3 and 1. Fewer: the same in both workouts.
  const offset = p.focus.length === 3 && letter === 'B' ? 2 : 0
  const focus = p.focus[(offset + (slot === 'focus1' ? 0 : 1)) % p.focus.length]
  const own = focusLists[focus][letter]
  return [own, [...focusLists.allRound[letter], ...coreList].filter(id => !own.includes(id))]
}

export const slotCandidates = (p: Profile, letter: Letter, slot: Slot): string[] => slotLists(p, letter, slot).flat()

/** Estimated first weight before rounding (design 6.3). */
export const rawFirstWeight = (p: Profile, ex: Exercise, date: string) =>
  Math.min(p.weightKg, 100) * (ex.start?.[p.sex === 'f' ? 0 : 1] ?? 0)
  * [1, 1.2, 1.4, 1.6][p.experience] * (ageOn(p.birthday, date) >= 50 ? 0.85 : 1)

const hurts = (p: Profile, ex: Exercise) => ex.avoid.some(a => p.pain.includes(a))

export function isEligible(p: Profile, id: string, date: string): boolean {
  const ex = byId[id]
  if (hurts(p, ex)) return false
  if (p.known[id]) return true
  return ex.level <= [1, 2, 3, 3][p.experience] && !(ex.kind === 'B' && rawFirstWeight(p, ex, date) < 20)
}

const suitable = (p: Profile, candidates: string[], inWorkout: (string | null)[], swappedOut: string[], date: string) => {
  const fit = candidates.filter(id => isEligible(p, id, date) && !inWorkout.includes(id))
  const wanted = fit.filter(id => !swappedOut.includes(id))
  return wanted.length ? wanted : fit
}

const EMPTY: Workout = { legs: null, push: null, pull: null, focus1: null, focus2: null, core: null }

export function buildPlan(p: Profile, swappedOut: string[], date: string): Plan {
  const plan: Plan = { A: { ...EMPTY }, B: { ...EMPTY }, extrasSince: date }
  for (const letter of LETTERS) for (const slot of SLOTS) {
    const fit = suitable(p, slotCandidates(p, letter, slot), Object.values(plan[letter]), swappedOut, date)
    const elsewhere = letter === 'B' ? Object.values(plan.A) : []
    plan[letter][slot] = fit.find(id => !elsewhere.includes(id)) ?? fit[0] ?? null
  }
  return plan
}

export const swapOptions = (p: Profile, w: Workout, letter: Letter, slot: Slot, swappedOut: string[], date: string) =>
  suitable(p, slotCandidates(p, letter, slot), Object.values(w), swappedOut, date)

export const extrasDue = (plan: Plan, date: string) => daysBetween(plan.extrasSince, date) >= 42

/** Moves focus and core slots on to their next exercise; legs, push and pull stay. */
export function refreshExtras(p: Profile, plan: Plan, swappedOut: string[], date: string): Plan {
  const next: Plan = { A: { ...plan.A }, B: { ...plan.B }, extrasSince: date }
  for (const letter of LETTERS) {
    Object.assign(next[letter], { focus1: null, focus2: null, core: null })
    for (const slot of ['focus1', 'focus2', 'core'] as const) {
      const [own, borrowed] = slotLists(p, letter, slot)
      const at = own.indexOf(plan[letter][slot] ?? '') + 1
      const order = [...own.slice(at), ...own.slice(0, at)]
      const taken = Object.values(next[letter])
      const fit = suitable(p, order, taken, swappedOut, date)
      const recent = [...Object.values(plan[letter]), ...Object.values(next[letter === 'A' ? 'B' : 'A'])]
      next[letter][slot] = fit.find(id => !recent.includes(id)) ?? fit[0]
        ?? suitable(p, borrowed, taken, swappedOut, date)[0] ?? null
    }
  }
  return next
}

/** Setup asks for these weights: the first loaded, pain-free candidate for each main slot of workout A. */
export const mainLiftsToAsk = (p: Profile): string[] =>
  (['legs', 'push', 'pull'] as const).flatMap(slot =>
    slotCandidates(p, 'A', slot).filter(id => byId[id].start && !hurts(p, byId[id])).slice(0, 1))
