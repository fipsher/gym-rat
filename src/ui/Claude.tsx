import { useEffect, useState } from 'react'
import { MOST_SETS } from '../core/advice'
import { exercises } from '../core/catalogue'
import { addDays, ageOn, daysBetween } from '../core/dates'
import { draftOn } from '../core/draft'
import type { GarminActivity } from '../core/garmin'
import { isHelp, isLoaded } from '../core/dose'
import { activitiesOn, dayOn } from '../core/schedule'
import { hurts } from '../core/select'
import type { TrainingDay } from '../core/types'
import { plannedAt, previewWorkout, todaysWorkout } from '../core/view'
import { useGarmin, type GarminError } from '../garmin'
import { useGpt } from '../gpt'
import { useT } from '../i18n'
import { useData } from '../store'
import { GetAdvice } from './Advice'
import { useDose, useToday } from './common'
import { CARDS, useSummary, value } from './Garmin'

const days = (n: number) => Array.from({ length: n }, (_, i) => i)

/** The summary for Claude or GPT. Never the Garmin key or the birthday. */
function useClaudeText(found: GarminActivity[] | GarminError | null) {
  const { t, ex, num, date: format, dayName } = useT()
  const { data } = useData()
  const { store, error } = useGarmin()
  const now = useToday()
  const dose = useDose()
  const summary = useSummary()
  const c = t.claude, g = t.garmin

  /** A day as "changes" must name it, with the numbers each exercise takes. */
  const planOf = ({ theme, items }: TrainingDay) => [
    `- "${theme}": ${t.theme[theme]}`,
    ...items.flatMap(i => {
      if (!i.id) return []
      const { ex: e, sets, reps, value: load, low, high } = plannedAt(data, theme, { ...i, id: i.id }, now)
      const range = high > low ? `reps ${low}–${high}` : ''
      const takes = [`sets 1–${MOST_SETS}`, ...(isLoaded(e) ? [`weight${isHelp(e) ? ` (${t.exercise.help})` : ''}`, range] : [e.kind === 'W' ? 'reps' : 'seconds'])]
      return `  - "${i.id}": ${ex(i.id).name}, ${dose(i.id, sets, reps, load)}; ${c.takes} ${takes.filter(Boolean).join(', ')}`
    }),
  ].join('\n')

  return () => {
    const p = data.profile!
    const list = (lines: string[]) => (lines.length ? lines.join('\n') : c.none)
    const short = (d: string) => format(d, 'short')

    const workouts = data.sessions.filter(s => s.date <= now && daysBetween(s.date, now) < 28)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(s => [
        `- ${short(s.date)}, ${t.theme[s.day]}${s.light ? `. ${c.light}` : ''}${s.garmin ? ` (${summary(s.garmin)})` : ''}`,
        ...s.entries.map(e => `  - ${ex(e.id).name}: ${dose(e.id, e.sets, e.reps, e.value, e.amounts, e.weights)}${e.feedback ? `. ${t.feedback[e.feedback]}` : ''}`),
      ].join('\n'))

    const numbers = days(14).map(i => {
      const date = addDays(now, -i), day = store?.days[date]
      const have = CARDS.flatMap(({ key, title, unit }) => {
        const v = value(day, key)
        if (v === undefined) return []
        const usual = key === 'hrv' && day?.hrvLow !== undefined && day.hrvHigh !== undefined ? ` (${c.usual(num(day.hrvLow), num(day.hrvHigh))})` : ''
        return `${g[title]} ${num(Math.round(v * 10) / 10)}${unit ? ` ${g.unit[unit]}` : ''}${usual}`
      })
      return `- ${short(date)}: ${have.join('; ') || g.noData}`
    })

    const attached = new Set(data.sessions.map(s => s.garmin?.id))
    const others = Array.isArray(found)
      ? list(found.filter(a => !attached.has(a.id)).map(a =>
        `- ${short(a.start.slice(0, 10))}, ${a.name}${a.type ? ` (${a.type})` : ''}: ${summary(a)}${a.load === undefined ? '' : `, ${c.load(num(a.load))}`}`))
      : c.notLoaded

    const week = days(7).flatMap(i => {
      const date = addDays(now, i), planned = activitiesOn(data, date)
      return planned.length ? `- ${format(date, 'day')}: ${planned.map(a => t.activity[a]).join(', ')}` : []
    })

    // As Calendar shows it: planned activities the day after make that day's workout lighter, not today's.
    const on = draftOn(data, now) ? undefined : days(60).map(i => addDays(now, i)).find(d => dayOn(data, d, now) !== null)
    const next = on ? previewWorkout(data, dayOn(data, on, now)!, on, now) : todaysWorkout(data, now)
    return [
      c.ask(data.sessions.length),
      [
        `${t.tabs.today}: ${format(now, 'day')}`,
        c.me,
        c.about(num(ageOn(p.birthday, now)), p.sex === 'f' ? t.setup.female : t.setup.male, `${num(p.weightKg)} ${t.kg}`),
        `${t.setup.focus}: ${p.focus.map(f => t.focus[f]).join(', ')}. ${t.setup.style}: ${t.style[p.style]}.`,
        `${t.setup.expQuestion} ${t.experience[p.experience]}.`,
        `${t.setup.painQuestion} ${p.pain.map(x => t.pain[x]).join(', ') || c.none}.`,
      ].join('\n'),
      `${c.workouts}\n${list(workouts)}`,
      ...(store ? [[c.garmin, ...(error ? [g[error]] : []), ...numbers].join('\n'), `${c.others}\n${others}`] : []),
      `${c.week}\n${list(week)}`,
      [
        `${c.next}, ${format(on ?? now, 'day')}: ${dayName(next.day, next.grip)}`,
        ...next.items.map(i => `- ${ex(i.ex.id).name}: ${dose(i.ex.id, i.sets, i.reps, i.value, i.work.map(s => s.amount), i.work.map(s => s.weight ?? i.value))}`),
        ...(next.lighter.some(x => x !== 'legs') ? [t.today.lighter.pull] : []),
        ...(next.lighter.includes('legs') ? [t.today.lighter.legs] : []),
        ...(next.easier ? [c.easierNext] : []),
        ...(draftOn(data, now)?.light ? [c.light] : []),
      ].join('\n'),
      `${c.plan}\n${data.plan!.days.map(planOf).join('\n')}`,
      `${c.swaps}: ${exercises.filter(e => !hurts(p, e) && !data.swappedOut.includes(e.id)).map(e => e.id).join(', ')}`,
    ].join('\n\n')
  }
}

/** By hand through Claude for someone with Garmin connected, straight from the app for someone with a GPT key. Otherwise nothing appears. */
export function Coach() {
  const { t } = useT()
  const { store, activities, fetchRange } = useGarmin()
  const now = useToday()
  const connected = !!store
  const { key } = useGpt()
  const [found, setFound] = useState<GarminActivity[] | GarminError | null>(null)
  /** text: the phone refused to copy, so it is shown to select by hand. */
  const [result, setResult] = useState<{ text?: string } | null>(null)
  const text = useClaudeText(found)
  const c = t.claude

  // Fetched before the tap: iPhones refuse a copy that first waits for the network.
  useEffect(() => {
    if (connected) void Promise.all([activities(now, 13), fetchRange(addDays(now, -13), now)]).then(([list]) => setFound(list))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the provider makes new functions on every render
  }, [connected, now])

  if (!connected && !key) return null
  const copy = async () => {
    const all = text()
    try { await navigator.clipboard.writeText(all); setResult({}) } catch { setResult({ text: all }) }
  }
  return <div className="box copy-claude">
    <GetAdvice gptKey={key} summary={connected && !found ? null : text} byHand={connected}>
      {connected && <>
        <button type="button" className="choice wide" disabled={!found} onClick={() => void copy()}>{found ? c.copy : c.loading}</button>
        {result && (result.text === undefined ? <p role="status">{c.copied}</p>
          : <label>{c.refused}<textarea className="copy-text" readOnly rows={8} value={result.text} onClick={e => e.currentTarget.select() /* not onFocus: Safari clears that selection when the tap ends */} /></label>)}
      </>}
    </GetAdvice>
    {key && <p className="muted">{t.gpt.sends}</p>}
    {connected && <p className="muted">{c.note}</p>}
  </div>
}
