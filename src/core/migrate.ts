import { byId } from './catalogue'
import { bool, common, draftItem, entries, exercise, list, oneOf, orNull, profile, record, shape } from './checks'
import { isDate, today } from './dates'
import { buildPlan, gymDayCount, placeOf } from './days'
import type { Data, Draft, DraftItem, Entry, Place, PlanItem, Profile, Tag } from './types'

const SLOTS = ['legs', 'push', 'pull', 'focus1', 'focus2', 'core'] as const
type Slot = (typeof SLOTS)[number]
type Letter = 'A' | 'B'
type DraftV1 = Omit<Draft, 'day' | 'workout' | 'items'> & { letter: Letter; workout: Record<Slot, string | null>; items: Partial<Record<Slot, DraftItem>> }
type DataV1 = Omit<Data, 'version' | 'plan' | 'sessions' | 'draft' | 'undo'> & {
  plan: unknown; sessions: { date: string; letter: Letter; entries: Entry[] }[]; draft: DraftV1 | null
}

const letter = oneOf('A', 'B')
const workout = shape(Object.fromEntries(SLOTS.map(s => [s, orNull(exercise)])))
const shapeV1 = shape({
  ...common,
  plan: orNull(shape({ A: workout, B: workout, extrasSince: isDate })),
  sessions: list(shape({ date: isDate, letter, entries })),
  draft: orNull(shape({ date: isDate, letter, short: bool, profile, workout, items: record(oneOf(...SLOTS), draftItem) })),
})

const isMain = (slot: Slot) => slot === 'legs' || slot === 'push' || slot === 'pull'
const emptyPlace: Record<Slot, Place> = { legs: 'squat', push: 'chest', pull: 'row', focus1: 'core', focus2: 'core', core: 'core' }

/** Sets by the rule of version 1. */
function setsV1(p: Profile, slot: Slot, id: string): number {
  if (p.focus.includes('allRound')) return isMain(slot) ? 3 : 2
  if (slot === 'focus1' || slot === 'focus2') return 3
  return isMain(slot) && byId[id].tags.some(t => (p.focus as Tag[]).includes(t)) ? 3 : 2
}

function migrateDraft({ letter, workout, items, ...same }: DraftV1): Draft | null {
  if (!Object.values(items).some(i => i.done)) return null
  return {
    ...same, day: letter,
    workout: SLOTS.map((slot): PlanItem => {
      const id = workout[slot]
      const shown = items[slot]?.swap ?? id
      return { place: id ? placeOf(id) : emptyPlace[slot], main: isMain(slot), id, ...(shown && { sets: setsV1(same.profile, slot, shown) }) }
    }),
    items: Object.fromEntries(SLOTS.flatMap((slot, i) => (items[slot] ? [[i, items[slot]]] : []))),
  }
}

/** Version 1 had the full-body workouts A and B. Null if the data is damaged. */
export function migrateV1(old: unknown, date = today()): Data | null {
  if (!shapeV1(old)) return null
  const { plan, sessions, draft, ...same } = old as DataV1
  if ((same.profile === null) !== (plan === null)) return null
  return {
    ...same, version: 2, undo: null, notices: [],
    plan: same.profile && buildPlan(same.profile, gymDayCount(same.weeks), same.swappedOut, date),
    sessions: sessions.map(({ letter, ...s }) => ({ ...s, day: letter })),
    draft: draft && migrateDraft(draft),
  }
}
