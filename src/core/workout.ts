import { byId, exercises } from './catalogue'
import { daysBetween, isDate } from './dates'
import { buildPlan, candidates, fillPlace, gripDay, gymDayCount, refreshExtras, swapOptions } from './days'
import { CARRY_SECONDS, isLoaded, isHelp, logged, roundDown, stepUp, firstValue, repRange, repsFor, setsFor, targetKey, warmUp } from './dose'
import { afterBreak, afterPain, resultOf, easierOf, harderOf, variantOf } from './progress'
import { changeWeek, lighterTags, nextDay } from './schedule'
import type { Recording } from './garmin'
import { extrasDue, hurts, isEligible } from './select'
import type { Data, DayName, Draft, DraftItem, Entry, Exercise, Feedback, Goal, Moved, Muscle, Notice, Place, Plan, PlanItem, Profile, Tag, TrainingDay, WorkSet, WeekDays } from './types'

export interface Item {
  /** In the day's list of places. */ index: number
  ex: Exercise; sets: number
  /** Reps for today, inside low..high; low is the key's rep count. */ reps: number; low: number; high: number
  planned: number; value: number; changed: boolean; done: boolean; feedback?: Feedback
  work: WorkSet[]; warmWeights: number[]; prescribed: number
  warmUp: { reps: number; weight: number }[]
  /** Days since the last workout that ease it. */ off: number
  /** Fewer than 3 sessions on this target, or restarted after a long break. */
  learning: boolean
}
export interface View {
  day: DayName; items: Item[]; missing: Place[]; lighter: Tag[]
  /** Something hurts and a place got an exercise from the fill list. */ adjusted: boolean
  /** Grip work for a climber, which the day's name then mentions. */ grip: boolean
}

/**
 * Longest gap between workouts since this exercise was last done, so a break also eases the second workout back.
 * 12 weeks without the exercise itself, after an injury for example, counts as the longest break.
 */
function daysOff(d: Data, ex: Exercise, reps: number, date: string): number {
  const last = d.targets[targetKey(ex, reps)]?.last
    ?? Object.entries(d.targets).filter(([k]) => k.startsWith(`${ex.id}@`)).map(([, t]) => t.last).sort().at(-1)
  if (!last || last >= date) return 0 // a later date means the phone's clock was changed
  const days = [last, ...d.sessions.map(s => s.date).filter(x => x > last && x <= date), date].sort()
  return Math.max(daysBetween(last, date) >= 84 ? 56 : 0, ...days.slice(1).map((x, i) => daysBetween(days[i], x)))
}

/** What a workout on this date asks for: the last target, eased after a break. `low` and `high` are the rep range. */
export function askedFor(d: Data, ex: Exercise, low: number, high: number, date: string, off = daysOff(d, ex, low, date)) {
  const rest = afterBreak(ex, firstValue(d.profile!, ex, low, d.targets, date), off)
  const reps = high > low && !rest.restart ? Math.min(high, Math.max(low, d.targets[targetKey(ex, low)]?.reps ?? low)) : low
  const floor = roundDown(ex, rest.value)
  const planned = !ex.step ? rest.value : isHelp(ex) && floor < rest.value ? stepUp(ex, floor) : floor
  return { planned, reps, restart: rest.restart, off }
}

function newDraft(d: Data, day: number, date: string): Draft {
  const { theme, items } = d.plan!.days[day]
  return { date, day: theme, short: false, profile: d.profile!, workout: items, items: {} }
}

const started = (i?: DraftItem) => !!(i?.done || i?.feedback === 'pain' || i?.hurt?.length || i?.warmWeights?.length || i?.work?.some(s => s.done))
export const anyDone = (draft?: Draft | null) => Object.values(draft?.items ?? {}).some(started)

/** The workout in progress. One begun on another day counts only if something in it is ticked or marked with Pain. */
export const draftOn = (d: Data, date: string): Draft | null =>
  d.draft && (d.draft.date === date || anyDone(d.draft)) ? d.draft : null

const current = (d: Data, date: string) => draftOn(d, date) ?? newDraft(d, nextDay(d), date)

/** The workout with today's swaps. */
const shownItems = (draft: Draft): PlanItem[] => draft.workout.map((w, i) => ({ ...w, id: draft.items[i]?.swap ?? w.id }))

/** Breaks are measured on breakDate, lighter days on date. */
function view(d: Data, draft: Draft, date: string, breakDate = date): View {
  const { profile: p, day, workout } = draft
  const lighter = lighterTags(d, date)
  const items: Item[] = []
  const shown = shownItems(draft)
  let before = 0
  // Count visits since the last long pause, including when returning to an existing installation.
  const ramp = p.experience === 0 ? 4 : 2
  const recent = d.sessions.slice(-ramp)
  const starting = (day === 'fullA' || day === 'fullB') && (recent.length < ramp ||
    recent.some((s, i) => daysBetween(s.date, recent[i + 1]?.date ?? breakDate) >= 28))
  const legacy = day === 'A' || day === 'B' || day === 'chestShouldersArms' || day === 'backLegs' || day === 'legsGlutes'
  for (const [index, place] of shown.entries()) {
    const edit = draft.items[index]
    if (!place.id || (++before > 4 && draft.short && !started(edit))) continue
    const step = d.steps?.[place.id]
    const ex = step ? { ...byId[place.id], step } : byId[place.id]
    const low = repsFor(p, place.main, ex, legacy)
    const range = repRange(p, place.main, ex, legacy)
    const { planned, reps, restart, off } = askedFor({ ...d, profile: p }, ex, low, range?.high ?? low, date, daysOff(d, ex, low, breakDate))
    const value = edit?.value ?? planned
    // Easier does not stack with the lighter day: one set off at most.
    const cut = ex.tags.some(t => lighter.includes(t)) || draft.easier ? 1 : 0
    const normal = setsFor(p, place, ex)
    const prescribed = Math.max(1, (starting || restart ? Math.min(2, normal) : normal) - cut)
    const work: WorkSet[] = edit?.work ?? Array.from({ length: prescribed }, () => ({
      amount: Math.max(1, Math.round(reps || (isLoaded(ex) ? CARRY_SECONDS : value))), done: edit?.done ?? false,
    }))
    items.push({
      index, ex, off, reps, low, high: range?.high ?? low, value, planned, changed: value !== planned,
      sets: work.length, prescribed, work, warmWeights: edit?.warmWeights ?? [],
      done: edit?.done ?? false, feedback: edit?.feedback, warmUp: edit?.warmPlan ?? warmUp(ex, place.main, work[0].weight ?? value),
      learning: restart || (d.targets[targetKey(ex, low)]?.sessions ?? 0) < 3,
    })
  }
  return {
    day, items,
    missing: workout.filter(i => !i.id).map(i => i.place),
    adjusted: p.pain.length > 0 && (workout.some(i => i.filled || hurts(p, byId[candidates[i.place][0]]))
      || ((day === 'fullA' || day === 'fullB') && p.pain.includes('knee'))),
    grip: gripDay(p, shown),
    lighter: lighter.filter(t => items.some(i => i.ex.tags.includes(t))),
  }
}

/** Past midnight the numbers stay as they were shown; a workout left for longer is worked out again. */
export function todaysWorkout(d: Data, date: string): View {
  return viewOn(d, current(d, date), date)
}
const viewOn = (d: Data, draft: Draft, date: string) => view(d, draft, daysBetween(draft.date, date) === 1 ? draft.date : date)
/** A later day assumes that training goes on until then, so it shows only a break there has already been. */
export const previewWorkout = (d: Data, day: number, date: string, today: string) => view(d, newDraft(d, day, date), date, today)

/** What a list of exercises trains most: a set counts 1 for main muscles and half for the others. */
export function dayMuscles(items: Pick<Item, 'ex' | 'sets'>[]): { mostly: Muscle[]; also: Muscle[] } {
  const score = new Map<Muscle, number>()
  const add = (muscles: readonly Muscle[], n: number) => muscles.forEach(m => score.set(m, (score.get(m) ?? 0) + n))
  for (const { ex, sets } of items) { add(ex.primary, sets); add(ex.secondary, sets / 2) }
  const order = [...score].sort((a, b) => b[1] - a[1]).map(([m]) => m)
  return { mostly: order.slice(0, 3), also: order.slice(3, 5) }
}

/** Applies a change to the workout in progress, beginning it if needed. */
const edit = (d: Data, date: string, fn: (draft: Draft) => Draft): Data => ({ ...d, undo: null, draft: fn(current(d, date)) })

export const editItem = (d: Data, index: number, patch: Partial<DraftItem>, date: string): Data =>
  edit(d, date, draft => {
    const item = { done: false, ...draft.items[index], ...patch }
    if (item.work) {
      if (patch.done !== undefined) item.work = item.work.map(s => ({ ...s, done: item.done }))
      item.done = item.work.every(s => s.done)
    }
    return { ...draft, items: { ...draft.items, [index]: item } }
  })

export function equipmentStep(d: Data, id: string, step: number | undefined): Data {
  const steps = { ...d.steps }
  if (step) steps[id] = step
  else delete steps[id]
  return { ...d, steps }
}

export const setShort = (d: Data, short: boolean, date: string): Data => edit(d, date, draft => ({ ...draft, short }))

export const setEasier = (d: Data, on: boolean, date: string): Data =>
  edit(d, date, ({ easier: _, ...draft }) => (on ? { ...draft, easier: true } : draft))

/** Not through edit(): a recording is not a workout change, so Undo stays. */
export function attachRecording(d: Data, session: number, rec: Recording | null): Data {
  if (!d.sessions[session]) return d
  const { garmin: _, ...s } = d.sessions[session]
  return { ...d, sessions: d.sessions.map((x, i) => (i === session ? (rec ? { ...s, garmin: rec } : s) : x)) }
}

/** Suitable replacements that are in neither today's list nor the plan behind it, so nothing can appear twice. */
export function optionsFor(d: Data, index: number, date: string): string[] {
  const draft = current(d, date)
  const planned = d.plan!.days.find(x => x.theme === draft.day)?.items ?? []
  const behind = [draft.workout, planned].flatMap(items => items.filter((_, i) => i !== index))
  const find = (swappedOut: string[]) => swapOptions(d.profile!, draft.day, [...shownItems(draft), ...behind], index, swappedOut, date)
  const own = candidates[draft.workout[index].place]
  const wanted = find(d.swappedOut)
  // None of the place's own left: offer the swapped-out ones again, before the fill list.
  return wanted.some(id => own.includes(id)) ? wanted : [...find([]).filter(id => own.includes(id)), ...wanted]
}

/**
 * Three picks, other equipment first (the machine may be broken), and every exercise that does not hurt.
 * `logged` are exercises already saved for that day, which cannot be added again.
 */
export function swapChoices(d: Data, index: number, date: string, logged: string[] = []): { suggested: string[]; all: string[] } {
  const draft = current(d, date)
  const shown = shownItems(draft)
  const now = byId[shown[index].id!]
  const taken = [...shown.map(x => x.id), ...logged]
  const free = (id: string) => !taken.includes(id) && !hurts(d.profile!, byId[id])
  const works = (part: 'primary' | 'secondary') => exercises.filter(e => e[part].some(m => now?.primary.includes(m))).map(e => e.id)
  const ranked = [...new Set([...optionsFor(d, index, date), ...works('primary')])].filter(free)
    .sort((a, b) => Number(byId[a].kind === now?.kind) - Number(byId[b].kind === now?.kind))
  const more = works('secondary').filter(id => free(id) && !ranked.includes(id))
  return { suggested: [...ranked, ...more].slice(0, 3), all: exercises.map(e => e.id).filter(free) }
}

/** A swap clears the item, but not the fact that `leaving` hurt. Choosing an exercise again takes its mark back. */
const hurtBefore = (item: DraftItem | undefined, leaving: string | null, to: string): Pick<DraftItem, 'hurt'> => {
  const hurt = [...new Set([...(item?.hurt ?? []), ...(item?.feedback === 'pain' && leaving ? [leaving] : [])])].filter(id => id !== to)
  return hurt.length ? { hurt } : {}
}

export const swapToday = (d: Data, index: number, id: string, date: string): Data =>
  edit(d, date, draft => ({
    ...draft, items: { ...draft.items, [index]: {
      done: false, ...(id === draft.workout[index].id ? {} : { swap: id }), ...hurtBefore(draft.items[index], shownItems(draft)[index].id, id),
    } },
  }))

const put = (items: PlanItem[], index: number, id: string) => items.map((x, i) => (i === index ? fillPlace(x, id) : x))

/** Changes the workout in progress and, if its day is still in the plan, that day. */
export function swapForGood(d: Data, index: number, id: string, date: string): Data {
  const now = current(d, date)
  const { day, workout } = now
  const { place, id: old } = workout[index]
  const hurt = hurtBefore(now.items[index], shownItems(now)[index].id, id)
  return {
    ...edit(d, date, draft => ({ ...draft, workout: put(draft.workout, index, id), items: { ...draft.items, [index]: { done: false, ...hurt } } })),
    plan: { ...d.plan!, days: d.plan!.days.map(x => (x.theme === day && x.items[index]?.place === place && x.items[index].id === old ? { ...x, items: put(x.items, index, id) } : x)) },
    swappedOut: [...d.swappedOut.filter(x => x !== id && x !== old), ...(old && old !== id ? [old] : [])],
  }
}

/** Puts another exercise in place of `from` wherever the plan has it; `pick` chooses it per place. */
const replaceInPlan = (plan: Plan, from: string, pick: (day: TrainingDay, index: number) => string | undefined, hurt = false): Plan => ({
  ...plan,
  days: plan.days.map(day => {
    const index = day.items.findIndex(i => i.id === from)
    const to = index < 0 ? undefined : pick(day, index)
    if (!to) return day
    const items = put(day.items, index, to)
    return { ...day, items: hurt ? items.map((x, i) => (i === index ? { ...x, was: from } : x)) : items }
  }),
})
const has = (day: TrainingDay, id: string) => day.items.some(i => i.id === id)

/** Exercises marked with Pain in this workout, ticked or not, with the numbers they were planned at. */
function painful(d: Data, date: string): { item: Item; swappedAway: boolean }[] {
  const draft = { ...current(d, date), short: false }
  const marked = viewOn(d, draft, date).items.filter(i => i.feedback === 'pain').map(item => ({ item, swappedAway: false }))
  const left = Object.entries(draft.items).flatMap(([index, x]) => (x?.hurt ?? []).flatMap(id =>
    viewOn(d, { ...draft, items: { [index]: { done: false, swap: id } } }, date).items.filter(i => i.index === +index)
      .map(item => ({ item, swappedAway: true }))))
  return [...marked, ...left.filter(x => !marked.some(m => m.item.ex.id === x.item.ex.id))]
}

/**
 * A painful exercise makes way for the suitable one that loads the fewest of the same areas, and is lighter if it returns.
 * It stays, only lighter, if nothing else fits or the person swapped it just for the day.
 */
function easePain(d: Data, date: string): Pick<Data, 'plan' | 'targets' | 'swappedOut' | 'notices'> {
  const marks = painful(d, date)
  const ids = marks.map(m => m.item.ex.id)
  const targets = { ...d.targets }
  const swappedOut = [...d.swappedOut]
  const notices = d.notices.filter(n => !ids.includes(n.from) && !ids.includes(n.to))
  let plan = d.plan!
  for (const { item: { ex, low, planned, value, work }, swappedAway } of marks) {
    const from = ex.id
    const key = targetKey(ex, low)
    // The same exercise may have a target at another rep count, for another place.
    for (const [k, { reps: _, ...t }] of Object.entries(targets)) if (k !== key && k.startsWith(`${from}@`))
      targets[k] = { ...t, value: afterPain(ex, t.value), good: 0, hard: 0 }
    targets[key] = {
      value: afterPain(ex, planned, work.map(s => (isLoaded(ex) ? s.weight ?? value : s.amount))),
      good: 0, hard: 0, sessions: targets[key]?.sessions ?? 0, last: date,
    }
    if (!plan.days.some(x => has(x, from))) continue
    const out = [...swappedOut, ...ids]
    const shared = (id: string) => byId[id].avoid.filter(a => ex.avoid.includes(a)).length
    let to: string | undefined
    if (!swappedAway) plan = replaceInPlan(plan, from, (x, index) => {
      // It must load fewer of these areas; if none of the place's own does, look in the fill list.
      const find = (skip: string[]) => swapOptions(d.profile!, x.theme, x.items, index, skip, date)
        .filter(id => !skip.includes(id) && (!shared(id) || shared(id) < ex.avoid.length)).sort((a, b) => shared(a) - shared(b))
      const own = find(out)
      const fit = own.length ? own : find([...out, ...candidates[x.items[index].place]])
      const pick = to && fit.includes(to) ? to : fit[0]
      to ??= pick
      return pick
    }, true)
    if (to && !swappedOut.includes(from)) swappedOut.push(from)
    notices.push({ kind: 'pain', from, to: to ?? from })
  }
  return { plan, targets, swappedOut, notices }
}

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

export function finish(d: Data, date: string): { data: Data } | { error: 'nothingTicked' } {
  const { day, items } = todaysWorkout(d, date)
  const ticked = items.flatMap(i => {
    const completed = i.work.filter(s => s.done)
    if (!completed.length) return []
    const { weights, ...log } = logged(i.ex, completed, i)
    const goal: Goal = {
      value: i.planned, least: i.reps || (isLoaded(i.ex) ? CARRY_SECONDS : i.value), high: i.high, ...(i.off >= 14 && { off: i.off }), ...(i.ex.step && { step: i.ex.step }),
      ...((log.sets < i.prescribed || !i.done) && { missed: true }), ...(i.learning && { learning: true }),
      target: d.targets[targetKey(i.ex, i.low)] ?? null,
    }
    const entry: Entry = {
      id: i.ex.id, ...log, ...(weights && { weights }), ...(i.warmWeights.length && { warmWeights: i.warmWeights }),
      ...((i.high > i.low || log.reps !== i.low) && { low: i.low }), ...(i.feedback && { feedback: i.feedback }), goal,
    }
    return [{ ex: i.ex, low: i.low, entry, goal }]
  })
  const eased = easePain(d, date)
  if (!ticked.length) {
    // Stopped before the first set: nothing to log, but the pain still counts. Undo would drop an older session.
    return painful(d, date).length ? { data: { ...d, ...eased, draft: null, undo: null } } : { error: 'nothingTicked' }
  }

  const p = d.profile!
  const { targets, swappedOut } = eased
  const notices: Notice[] = []
  let plan = eased.plan!
  for (const i of ticked) {
    const result = resultOf(i.ex, i.entry, i.goal, date, p.birthday)
    if (!result) continue
    const { target, event } = result
    targets[targetKey(i.ex, i.low)] = target

    const after = react({ ...d, plan, swappedOut }, i.ex.id, event, date)
    plan = after.plan
    notices.push(...after.notices)
    if (after.moved.length) i.goal.moved = after.moved
  }

  const { undo: _, ...before } = d
  return {
    data: {
      ...d, plan, targets, swappedOut, draft: null, undo: before,
      notices: [...eased.notices.filter(n => !notices.some(x => x.from === n.from)), ...notices],
      sessions: [...d.sessions, {
        date, day,
        entries: ticked.map(i => i.entry),
      }],
    },
  }
}

/** Isolated editor. Only a draft from this exact date belongs to the past workout. */
export function pastWorkout(d: Data, date: string, today: string): Data | null {
  if (!isDate(date) || date >= today) return null
  const prior = {
    ...d, undo: null, sessions: d.sessions.filter(s => s.date < date),
    targets: Object.fromEntries(Object.entries(d.targets).filter(([, target]) => target.last < date)),
  }
  const saved = d.sessions.findLast(s => s.date === date)
  // The editor has no short switch, so a short workout shows every place: a swap could hide one for good.
  if (!saved && d.draft?.date === date) return { ...prior, draft: { ...d.draft, short: false } }
  const turn = saved ? d.plan!.days.findIndex(day => day.theme === saved.day) : nextDay(prior)
  if (turn < 0) return null
  const draft = newDraft(prior, turn, date)
  if (saved) draft.workout = draft.workout.filter(i => !saved.entries.some(e => e.id === i.id))
  return draft.workout.some(i => i.id) ? { ...prior, draft } : null
}

// Replaying older results against newer training targets would change today's prescription.
export const historyOnly = (d: Data, date: string) =>
  d.sessions.some(s => s.date >= date) || (!!d.draft && d.draft.date !== date)

/** What the saved workout of that day already has. */
export const loggedOn = (d: Data, date: string): string[] =>
  d.sessions.findLast(s => s.date === date)?.entries.map(e => e.id) ?? []

export function savePastWorkout(d: Data, edited: Data, today: string): Data {
  const date = edited.draft?.date
  if (!date || date >= today || !isDate(date)) return d
  const result = finish(edited, date)
  if ('error' in result || result.data.sessions.length === edited.sessions.length) return d
  const session = result.data.sessions.at(-1)!
  const saved = d.sessions.findLast(s => s.date === date)
  // These results leave the targets alone, and so must a later correction of them.
  const entries = session.entries.map(({ goal: _, ...e }) => e)
  if (saved) {
    if (saved.day !== session.day || session.entries.some(e => saved.entries.some(x => x.id === e.id))) return d
    const sessions = d.sessions.map(s => s === saved ? { ...s, entries: [...s.entries, ...entries] } : s)
    return { ...d, sessions, undo: null }
  }
  const draft = d.draft?.date === date ? null : d.draft
  if (historyOnly(d, date)) {
    const sessions = [...d.sessions, { ...session, entries }].sort((a, b) => a.date.localeCompare(b.date))
    return { ...d, sessions, draft, undo: null }
  }
  const { undo: _, ...before } = d
  return { ...result.data, targets: { ...d.targets, ...result.data.targets }, undo: before }
}

/** Takes back only what finishing changed, so calendar or measurement edits made since then stay. */
export function undoFinish(d: Data): Data {
  if (!d.undo) return d
  const { plan, targets, draft, notices, swappedOut } = d.undo
  // Only finish adds sessions; dropping the newest keeps recordings attached to older ones since.
  return { ...d, plan: plan && { ...plan, extrasSince: d.plan!.extrasSince, mainSince: d.plan!.mainSince }, targets, sessions: d.sessions.slice(0, -1), draft, notices, swappedOut: d.swappedOut.filter(id => swappedOut.includes(id)), undo: null }
}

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

/** Whether the plan still has a stand-in for this painful exercise. */
export const canPutBack = (d: Data, n: Notice): boolean => d.plan!.days.some(x => x.items.some(i => i.was === n.from))

/** The person decides: a painful exercise returns to its places, with the lighter target it already has. */
export const returnPainful = (d: Data, n: Notice): Data => ({
  ...dismissNotice(d, n), undo: null, draft: noneTicked(d), swappedOut: d.swappedOut.filter(id => id !== n.from),
  plan: { ...d.plan!, days: d.plan!.days.map(x => (has(x, n.from) ? x : { ...x, items: x.items.map(i => (i.was === n.from ? fillPlace(i, n.from) : i)) })) },
})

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

/** The stored draft only if something is ticked; otherwise a plan change drops it so Today shows the new plan. */
const noneTicked = (d: Data) => d.draft && anyDone(d.draft) ? d.draft : null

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
