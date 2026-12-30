import { byId } from './catalogue'
import { isHelp, isLoaded } from './dose'
import type { Session } from './types'

export interface Performance {
  date: string
  kg?: number
  /** Reps or seconds. Older carries only recorded the load. */
  amount?: number
}

interface Highlight {
  id: string
  kind: 'weight' | 'assistance' | 'reps' | 'duration'
  current: Performance
  previous: Performance
}

type Loads = Map<number | undefined, Performance>
interface Bests { best: Performance; loads: Loads }

function improves(current: Performance, previous?: Performance) {
  return !previous || (current.amount ?? 0) > (previous.amount ?? 0)
}

/** Collapse repeated entries and sets at the same load before comparing sessions. */
function candidates({ date, entries }: Session) {
  const result = new Map<string, Loads>()
  for (const { id, sets, reps, value, amounts, weights, feedback } of entries) {
    if (feedback === 'pain' || sets <= 0) continue
    const ex = byId[id]
    const loaded = isLoaded(ex)
    const legacy = !loaded ? value : id === 'farmer-carry' ? undefined : reps
    for (const [i, amount] of (amounts ?? [legacy]).entries()) {
      const kg = loaded ? weights?.[i] ?? value : undefined
      if (kg !== undefined && (kg < 0 || (kg === 0 && !isHelp(ex)))) continue
      if (amount !== undefined && amount <= 0) continue
      const loads = result.get(id) ?? new Map<number | undefined, Performance>()
      const current = { date, kg, amount }
      if (improves(current, loads.get(kg))) loads.set(kg, current)
      result.set(id, loads)
    }
  }
  return result
}

export function recordsFor(sessions: Session[]) {
  const history = new Map<string, Bests>()
  const highlights: Highlight[][] = sessions.map(() => [])
  const ordered = sessions.map((s, index) => ({ s, index }))
    .sort((a, b) => a.s.date.localeCompare(b.s.date) || a.index - b.index)

  for (const { s, index } of ordered) {
    if (s.light) continue
    for (const [id, sets] of candidates(s)) {
      const ex = byId[id]
      const help = isHelp(ex)
      const timed = ex.kind === 'H' || id === 'farmer-carry'
      const prior = history.get(id)
      const loads = prior?.loads ?? new Map<number | undefined, Performance>()
      let best = prior?.best
      let extra: Highlight | undefined
      // Hardest load first, so only the first rep/time improvement needs highlighting.
      const ranked = [...sets.values()].sort((a, b) => ((b.kg ?? 0) - (a.kg ?? 0)) * (help ? -1 : 1))
      for (const current of ranked) {
        const previous = loads.get(current.kg)
        if (!improves(current, previous)) continue
        loads.set(current.kg, current)
        if (!best || current.kg === best.kg || (help ? current.kg! < best.kg! : current.kg! > best.kg!)) best = current
        if (previous?.amount !== undefined && !extra)
          extra = { id, kind: timed ? 'duration' : 'reps', current, previous }
      }
      if (!best) continue
      history.set(id, { best, loads })
      if (prior && best.kg !== prior.best.kg)
        highlights[index].push({ id, kind: help ? 'assistance' : 'weight', current: best, previous: prior.best })
      else if (extra) highlights[index].push(extra)
    }
  }

  const bests = [...history].map(([id, { best, loads }]) => ({
    id, best, loads: [...loads.values()].filter(s => s.kg !== undefined && s.amount !== undefined)
      .sort((a, b) => (b.kg! - a.kg!) * (isHelp(byId[id]) ? -1 : 1)),
  })).sort((a, b) => b.best.date.localeCompare(a.best.date))
  return { bests, highlights }
}
