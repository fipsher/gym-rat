import { byId } from './catalogue'
import { hurts, isEligible } from './select'
import type { DayName, Place, Plan, PlanItem, Profile, Theme, Week } from './types'

const words = <T extends string>(s: string) => s.split(' ') as T[]

// Training days design, section 5. Order is preference.
export const candidates: Record<Place, string[]> = {
  squat: words('squat goblet-squat leg-press hip-thrust glute-bridge seated-leg-curl'),
  hip: words('hip-thrust glute-bridge cable-pull-through'),
  hinge: words('romanian-deadlift dumbbell-romanian-deadlift cable-pull-through seated-leg-curl lying-leg-curl'),
  oneLeg: words('split-squat step-up reverse-lunge bulgarian-split-squat hip-abduction-machine'),
  glute: words('cable-kickback hip-abduction-machine glute-bridge'),
  legPress: words('leg-press bulgarian-split-squat split-squat hip-abduction-machine'),
  legCurl: words('lying-leg-curl seated-leg-curl'),
  calves: words('standing-calf-raise'),
  chest: words('bench-press dumbbell-bench-press machine-chest-press incline-push-up'),
  incline: words('incline-dumbbell-press push-up machine-chest-press incline-push-up'),
  chestMore: words('machine-chest-press push-up dumbbell-bench-press incline-push-up'),
  shoulders: words('seated-dumbbell-press machine-shoulder-press face-pull'),
  side: words('lateral-raise rear-delt-fly face-pull'),
  rear: words('face-pull rear-delt-fly'),
  pulldown: words('lat-pulldown assisted-pull-up machine-row one-arm-dumbbell-row'),
  pullUp: words('pull-up assisted-pull-up lat-pulldown machine-row'),
  row: words('seated-row machine-row one-arm-dumbbell-row'),
  rowMore: words('one-arm-dumbbell-row machine-row back-extension'),
  biceps: words('bicep-curl hammer-curl'),
  hammer: words('hammer-curl bicep-curl'),
  triceps: words('tricep-pushdown overhead-tricep-extension'),
  tricepsMore: words('overhead-tricep-extension tricep-pushdown'),
  grip: words('dead-hang farmer-carry wrist-curl wrist-extension'),
  gripMore: words('scapular-pull-up farmer-carry wrist-extension wrist-curl'),
  core: words('plank side-plank dead-bug pallof-press'),
  hangingCore: words('hanging-knee-raise pallof-press dead-bug plank'),
}
const fillLower = words('cable-kickback hip-abduction-machine seated-leg-curl lying-leg-curl standing-calf-raise glute-bridge dead-bug plank pallof-press')
const fillUpper = words('seated-row machine-row face-pull incline-push-up tricep-pushdown bicep-curl hammer-curl wrist-curl dead-bug pallof-press plank')
const fillBoth = [...new Set([...fillUpper, ...fillLower])]

const day = (main: string, extra: string, fill: string[]) => ({ main: words<Place>(main), extra: words<Place>(extra), fill })
const themes: Record<Theme, ReturnType<typeof day>> = {
  fullA: day('squat chest pulldown', 'hip calves triceps core', fillBoth),
  fullB: day('row hinge incline', 'legPress biceps legCurl grip', fillBoth),
  fullBody: day('squat chest row', 'oneLeg shoulders core', fillBoth),
  legsGlutes: day('squat hip hinge', 'oneLeg glute', fillLower),
  legsCore: day('squat hinge legPress', 'legCurl calves core', fillLower),
  glutes: day('hip oneLeg hinge', 'glute glute core', fillLower),
  backArms: day('pulldown row shoulders', 'biceps triceps core', fillUpper),
  backLegs: day('squat pullUp row', 'hinge biceps grip', fillBoth),
  back: day('pulldown row rowMore', 'rear biceps core', fillUpper),
  backUpper: day('pullUp row', 'rear biceps grip gripMore', fillUpper),
  chest: day('chest incline chestMore', 'triceps side hangingCore', fillUpper),
  chestShoulders: day('chest shoulders incline', 'side triceps hangingCore', fillUpper),
  chestShouldersArms: day('chest shoulders incline', 'side triceps hangingCore', fillUpper),
  shouldersArms: day('shoulders', 'side biceps triceps hammer tricepsMore', fillUpper),
  upperBody: day('chest row shoulders', 'pulldown biceps triceps', fillUpper),
}
export const THEMES = Object.keys(themes) as Theme[]
export const PLACES = Object.keys(candidates) as Place[]

const plans: Record<'glutes' | 'upper' | 'balanced', Theme[][]> = {
  glutes: ['fullBody', 'fullA fullB', 'legsCore backArms glutes', 'legsCore back glutes shouldersArms'].map(words<Theme>),
  upper: ['fullBody', 'fullA fullB', 'chestShoulders legsCore backUpper', 'chest backUpper legsCore shouldersArms'].map(words<Theme>),
  balanced: ['fullBody', 'fullA fullB', 'legsCore chestShoulders back', 'legsCore chest back shouldersArms'].map(words<Theme>),
}

export const planKind = ({ focus }: Profile): keyof typeof plans =>
  focus.includes('glutes') ? 'glutes'
    : focus.includes('legs') || focus.includes('allRound') || focus.every(f => f === 'core') ? 'balanced' : 'upper'

/** Gym days in the newest usual week. None fixed counts as 2. */
export const gymDayCount = (weeks: Week[]): number =>
  Math.min(4, weeks.reduce<Week | null>((a, b) => (a && a.from > b.from ? a : b), null)?.days.gym.length || 2)

/** Grip work needs the Climbing goal; without it the place trains something else. */
function placeFor(p: Profile, theme: Theme, place: Place): Place {
  if (theme === 'fullB' && (place === 'core' || (place === 'grip' && planKind(p) === 'balanced'))) return p.focus.includes('climbing') ? 'grip' : 'core'
  if (!p.focus.includes('climbing')) return ({ grip: 'rear', gripMore: 'side', hangingCore: 'core', pullUp: 'pulldown' } as Partial<Record<Place, Place>>)[place] ?? place
  const toGrip = ((theme === 'backArms' || theme === 'back') && place === 'core') || (theme === 'upperBody' && place === 'biceps')
  return toGrip ? 'grip' : place
}

/** Suitable exercises: the place's own, then the fill list, and only then ones that were swapped out. */
function suitable(p: Profile, own: string[], fill: string[], taken: (string | null)[], swappedOut: string[], date: string) {
  const fit = (list: string[]) => list.filter(id => isEligible(p, id, date) && !taken.includes(id))
  const wanted = (list: string[]) => fit(list).filter(id => !swappedOut.includes(id))
  return [wanted(own), wanted(fill), fit(own), fit(fill)].find(list => list.length) ?? []
}

/** Puts an exercise in a place, and marks it if it is not one of the place's own. */
export function fillPlace(item: PlanItem, id: string | undefined): PlanItem {
  const { filled: _, was: _was, ...rest } = item
  return { ...rest, id: id ?? null, ...(id && !candidates[item.place].includes(id) && { filled: true as const }) }
}

// The first four places also form a complete short workout.
function template(p: Profile, theme: Theme) {
  if (theme !== 'fullA' && theme !== 'fullB') return themes[theme]
  const first = theme === 'fullA'
  if (planKind(p) === 'glutes') {
    if (p.pain.includes('knee')) return first
      ? day('hip chest pulldown', 'legCurl glute triceps core', fillBoth)
      : day('hinge row incline', 'glute side biceps core', fillBoth)
    return first
      ? day('squat hip pulldown', 'chest glute triceps core', fillBoth)
      : day('hinge row oneLeg', 'incline biceps legCurl core', fillBoth)
  }
  if (planKind(p) === 'upper') return first
    ? day('chest squat pullUp', 'hinge side triceps hangingCore', fillBoth)
    : day('row incline legPress', 'biceps shoulders legCurl grip', fillBoth)
  return themes[theme]
}

function twoDaySets(p: Profile, place: Place, main: boolean) {
  if (place === 'row' && p.focus.includes('back')) return 4
  if (place === 'side' && p.focus.includes('upper')) return 3
  if ((place === 'biceps' || place === 'triceps') && p.focus.includes('arms')) return 3
  if (place === 'core' && p.focus.includes('core')) return 3
  if ((place === 'chest' || place === 'incline') && planKind(p) === 'glutes') return 2
  return main ? 3 : 2
}

export function buildPlan(p: Profile, gymDays: number, swappedOut: string[], date: string): Plan {
  const used: (string | null)[] = []
  const days = plans[planKind(p)][gymDays - 1].map(theme => {
    const { main, extra, fill } = template(p, theme)
    const items: PlanItem[] = []
    for (const [i, wanted] of [...main, ...extra].entries()) {
      const place = placeFor(p, theme, wanted)
      const fit = suitable(p, candidates[place], fill, items.map(x => x.id), swappedOut, date)
      const mainLift = i < main.length
      const sets = gymDays === 2 ? twoDaySets(p, place, mainLift) : undefined
      items.push(fillPlace({ place, main: mainLift, id: null, sets }, fit.find(id => !used.includes(id)) ?? fit[0]))
    }
    used.push(...items.map(x => x.id))
    return { theme, items }
  })
  return { days, extrasSince: date }
}

const fillOf = (name: DayName) => (name === 'A' || name === 'B' ? fillBoth : themes[name].fill)

export const swapOptions = (p: Profile, name: DayName, items: PlanItem[], index: number, swappedOut: string[], date: string): string[] =>
  suitable(p, candidates[items[index].place], fillOf(name), items.map(i => i.id), swappedOut, date)

/** Moves extras on to their next exercise; main lifts stay. */
export function refreshExtras(p: Profile, plan: Plan, swappedOut: string[], date: string): Plan {
  const days = plan.days.map(d => ({ ...d, items: d.items.map(i => (i.main ? i : { ...i, id: null as string | null })) }))
  for (const [n, d] of days.entries()) for (const [i, { place, main }] of d.items.entries()) if (!main) {
    const list = candidates[place]
    const at = list.indexOf(plan.days[n].items[i].id ?? '') + 1
    const fit = suitable(p, [...list.slice(at), ...list.slice(0, at)], themes[d.theme].fill, d.items.map(x => x.id), swappedOut, date)
    const recent = [...plan.days[n].items, ...days.filter(x => x !== d).flatMap(x => x.items)].map(x => x.id)
    d.items[i] = fillPlace(d.items[i], fit.find(id => !recent.includes(id)) ?? fit[0])
  }
  return { days, extrasSince: date }
}

/** Lifts whose usual weight setup asks for: level does not matter, pain does. */
export const mainLiftsToAsk = (p: Profile): string[] => {
  const places: Place[] = planKind(p) !== 'glutes' ? ['squat', 'chest', 'row']
    : p.pain.includes('knee') ? ['hip', 'pulldown', 'row'] : ['squat', 'hip', 'row']
  return places.reduce<string[]>((lifts, place) => {
    const id = candidates[place].find(x => !lifts.includes(x) && byId[x].kind !== 'W' && !hurts(p, byId[x]))
    return id ? [...lifts, id] : lifts
  }, [])
}

export const placeOf = (id: string): Place => PLACES.find(place => candidates[place].includes(id)) ?? 'core'

/** The day's name mentions grip work only for someone who climbs. */
export const gripDay = (p: Profile, items: { id: string | null }[]) => p.focus.includes('climbing') && hasGrip(items.map(i => i.id))
export const hasGrip = (ids: (string | null)[]) => ids.some(id => id && [...candidates.grip, ...candidates.gripMore].includes(id))
