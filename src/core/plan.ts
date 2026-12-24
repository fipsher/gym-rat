import { byId } from './catalogue'
import { daysBetween } from './dates'
import { buildPlan, fillPlace, gymDayCount, refreshExtras, swapOptions } from './days'
import { anyDone, draftOn, noneTicked } from './draft'
import { easierOf, harderOf, variantOf } from './progress'
import { changeWeek } from './schedule'
import { extrasDue, isEligible } from './select'
import type { Data, Moved, Notice, Plan, PlanItem, Profile, TrainingDay, WeekDays } from './types'

export function equipmentStep(d: Data, id: string, step: number | undefined): Data {
  const steps = { ...d.steps }
  if (step) steps[id] = step
  else delete steps[id]
  return { ...d, steps }
}

export const put = (items: PlanItem[], index: number, id: string) => items.map((x, i) => (i === index ? fillPlace(x, id) : x))

/** Puts another exercise in place of `from` wherever the plan has it; `pick` chooses it per place. */
export const replaceInPlan = (plan: Plan, from: string, pick: (day: TrainingDay, index: number) => string | undefined, hurt = false): Plan => ({
  ...plan,
  days: plan.days.map(day => {
    const index = day.items.findIndex(i => i.id === from)
    const to = index < 0 ? undefined : pick(day, index)
    if (!to) return day
    const items = put(day.items, index, to)
    return { ...day, items: hurt ? items.map((x, i) => (i === index ? { ...x, was: from } : x)) : items }
  }),
})

export const has = (day: TrainingDay, id: string) => day.items.some(i => i.id === id)

/** What an exercise that became too hard or too easy changes in the plan, and what to tell about it. */
export function react(d: Data, from: string, event: 'easier' | 'offerHarder' | undefined, date: string): { plan: Plan; notices: Notice[]; moved: Moved[] } {
  const p = d.profile!
  const notices: Notice[] = []
  const moved: Moved[] = []
  let plan = d.plan!
  if (event === 'easier') plan = replaceInPlan(plan, from, (x, index) => {
    const wanted = easierOf[from]
    const fits = !has(x, wanted) && !d.swappedOut.includes(wanted) && isEligible(p, wanted, date)
    const to = fits ? wanted : swapOptions(p, x.theme, x.items, index, d.swappedOut, date)[0]
    if (to) moved.push({ day: x.theme, to })
    if (to && !notices.length) notices.push({ kind: 'easier', from, to })
    return to
  })
  if (event === 'offerHarder') {
    const to = harderOf[from]
    const free = plan.days.some(x => has(x, from) && !has(x, to)) && !plan.days.some(x => x.items.some(i => i.was === to))
    if (free && !byId[to].avoid.some(a => p.pain.includes(a))) notices.push({ kind: 'offerHarder', from, to })
  }
  return { plan, notices, moved }
}

/** Takes back what `react` moved, where it is still in place. */
export const putBack = (plan: Plan, from: string, moved: Moved[]): Plan => moved.reduce((all, { day, to }) =>
  replaceInPlan(all, to, x => (x.theme === day && !has(x, from) ? from : undefined)), plan)

const rebuild = (d: Data, date: string): Data => ({
  ...d, sessions: d.sessions.map(s => ({ ...s, entries: s.entries.map(e => (e.goal ? { ...e, goal: { ...e.goal, oldPlan: true as const } } : e)) })),
  plan: buildPlan(d.profile!, gymDayCount(d.weeks), d.swappedOut, date), notices: [], undo: null,
  draft: d.draft && anyDone(d.draft) ? d.draft : null, // nothing ticked: the change counts at once
})

// Existing installations may still have the original two-day split. Never replace a live draft.
export function upgradeSplit(d: Data, date: string): Data {
  return d.plan?.days.length === 2 && d.plan.days[0].theme !== 'fullA' && !draftOn(d, date)
    ? { ...rebuild(d, date), undo: d.undo } : d
}

export function updateProfile(d: Data, p: Profile, date: string): Data {
  const parts = ({ focus, style, experience, pain }: Profile) => JSON.stringify([focus, style, experience, [...pain].sort()])
  if (d.profile && parts(d.profile) === parts(p)) return { ...d, profile: p }
  return rebuild({ ...d, profile: p }, date)
}

/** Training days follow the calendar: another number of gym days gives a new plan at once. */
export function saveWeek(d: Data, days: WeekDays, from: string, today: string): Data {
  const next = changeWeek(d, days, from)
  return gymDayCount(next.weeks) === next.plan!.days.length ? next : rebuild(next, today)
}

export const dismissNotice = (d: Data, n: Notice): Data =>
  ({ ...d, notices: d.notices.filter(x => x.from !== n.from || x.kind !== n.kind) })

export const acceptHarder = (d: Data, n: Notice): Data => ({
  ...dismissNotice(d, n), undo: null, swappedOut: d.swappedOut.filter(id => id !== n.to),
  plan: replaceInPlan(d.plan!, n.from, x => (has(x, n.to) ? undefined : n.to)),
})

/** Every eight weeks the extras move on by themselves, between workouts; the Today page says what changed. */
export function rotateIfDue(d: Data, date: string): Data {
  if (!d.plan || !extrasDue(d.plan, date) || anyDone(draftOn(d, date))) return d
  // refreshExtras restarts extrasSince, which mainSince falls back on, so pin it first.
  const plan = { ...refreshExtras(d.profile!, d.plan, d.swappedOut, date), mainSince: d.plan.mainSince ?? d.plan.extrasSince }
  const rotated = plan.days.flatMap((day, n) => day.items.flatMap((item, i) => {
    const from = d.plan!.days[n].items[i].id
    return from && item.id && from !== item.id ? [{ kind: 'rotated' as const, from, to: item.id }] : []
  }))
  return { ...d, plan, undo: null, draft: noneTicked(d), notices: [...d.notices.filter(n => n.kind !== 'rotated'), ...rotated] }
}

export const acceptVariant = (d: Data, n: Notice): Data => ({
  ...dismissNotice(d, n), undo: null, draft: noneTicked(d), swappedOut: d.swappedOut.filter(id => id !== n.to),
  plan: replaceInPlan(d.plan!, n.from, x => (has(x, n.to) ? undefined : n.to)),
})

/** Every eight weeks, between workouts, each training day may get one main lift offered a variant. */
export function offerVariants(d: Data, date: string): Data {
  const { plan } = d
  if (!plan || daysBetween(plan.mainSince ?? plan.extrasSince, date) < 56 || anyDone(draftOn(d, date))) return d
  const offers = plan.days.flatMap(day => {
    const lift = day.items.find(i => i.main && i.id && variantOf[i.id] && isEligible(d.profile!, variantOf[i.id], date)
      && !d.swappedOut.includes(variantOf[i.id]) && !plan.days.some(x => has(x, variantOf[i.id!])))
    return lift ? [{ kind: 'variant' as const, from: lift.id!, to: variantOf[lift.id!] }] : []
  }).filter((o, i, all) => all.findIndex(x => x.from === o.from) === i) // one tip per lift, even when two days share it
  return { ...d, plan: { ...plan, mainSince: date }, undo: null, draft: noneTicked(d), notices: [...d.notices.filter(n => n.kind !== 'variant'), ...offers] }
}
