import { ACTIVITIES } from './data'
import { addDays, weekday } from './dates'
import type { Activity, Data, Tag, WeekDays } from './types'

const weekOn = (d: Data, date: string) => d.weeks.filter(w => w.from <= date).sort((a, b) => (a.from < b.from ? 1 : -1))[0]

export function activitiesOn(d: Data, date: string): Activity[] {
  if (d.days[date]) return d.days[date]
  const week = weekOn(d, date)
  return week ? ACTIVITIES.filter(a => week.days[a].includes(weekday(date))) : []
}

/** A planned gym day, or any day when no gym days are fixed and this day was not changed by hand. */
export const gymToday = (d: Data, date: string) =>
  activitiesOn(d, date).includes('gym') || (!d.days[date] && !weekOn(d, date)?.days.gym.length)

const hasGym = (d: Data, date: string) => activitiesOn(d, date).includes('gym')
export const doneOn = (d: Data, date: string) => d.sessions.some(s => s.date === date)

/** Index in the plan. After a rebuild without the last theme: the first day that repeats no main lift. */
export function nextDay(d: Data): number {
  const last = d.sessions.at(-1)
  if (!last) return 0
  const { days } = d.plan!
  const at = days.findIndex(x => x.theme === last.day)
  if (at >= 0) return (at + 1) % days.length
  return Math.max(0, days.findIndex(x => !x.items.some(i => i.main && last.entries.some(e => e.id === i.id))))
}

/** The training day an upcoming gym day will get, if every gym day before it is done. */
export function dayOn(d: Data, date: string, today: string): number | null {
  const open = (x: string) => hasGym(d, x) && !(x === today && doneOn(d, x))
  if (date < today || !open(date)) return null
  let day = nextDay(d)
  for (let x = today; x < date; x = addDays(x, 1)) if (open(x)) day = (day + 1) % d.plan!.days.length
  return day
}

/** No gym day is left before this date, so its workout is the next one. */
export function isNext(d: Data, date: string, today: string): boolean {
  for (let x = today; x < date; x = addDays(x, 1)) if (dayOn(d, x, today) !== null) return false
  return true
}

export function dayStatus(d: Data, date: string, today: string): 'done' | 'missed' | 'planned' | 'none' {
  if (doneOn(d, date)) return 'done'
  if (!hasGym(d, date)) return 'none'
  return date < today ? 'missed' : 'planned'
}

export function toggleActivity(d: Data, date: string, a: Activity): Data {
  const now = activitiesOn(d, date)
  return { ...d, days: { ...d.days, [date]: now.includes(a) ? now.filter(x => x !== a) : [...now, a] } }
}

export const skipGym = (d: Data, date: string): Data => (hasGym(d, date) ? toggleActivity(d, date, 'gym') : d)

export function moveGym(d: Data, from: string, to: string, today: string): { data: Data } | { error: 'past' | 'hasGym' } {
  if (to < today) return { error: 'past' }
  if (hasGym(d, to) || doneOn(d, to)) return { error: 'hasGym' }
  return { data: toggleActivity(skipGym(d, from), to, 'gym') }
}

/** One-off changes from that date on are replaced; history and targets stay. */
export const changeWeek = (d: Data, days: WeekDays, from: string): Data => ({
  ...d,
  weeks: [...d.weeks.filter(w => w.from < from), { from, days }],
  days: Object.fromEntries(Object.entries(d.days).filter(([date]) => date < from)),
})

export const nextMonday = (today: string) => addDays(today, 7 - weekday(today))

export function lighterTags(d: Data, date: string): Tag[] {
  const tomorrow = activitiesOn(d, addDays(date, 1))
  return [...(tomorrow.includes('climbing') ? ['pull', 'grip'] as const : []), ...(tomorrow.includes('dance') ? ['legs'] as const : [])]
}

export function weekHints({ gym, climbing }: WeekDays): ('consecutiveGym' | 'gymBeforeClimbing')[] {
  const dayAfter = (days: number[]) => gym.some(g => days.includes((g + 1) % 7))
  return [...(dayAfter(gym) ? ['consecutiveGym'] as const : []), ...(dayAfter(climbing) ? ['gymBeforeClimbing'] as const : [])]
}
