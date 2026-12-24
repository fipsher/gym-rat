import { useState } from 'react'
import { byId } from '../core/catalogue'
import { daysBetween } from '../core/dates'
import { isHelp, parseWeight } from '../core/dose'
import { weeklySets, seriesFor, WEIGH_EVERY, type Series } from '../core/progress'
import type { Data, Measurement } from '../core/types'
import { updateProfile } from '../core/workout'
import { useT } from '../i18n'
import { useData } from '../store'
import { PersonalRecords } from './Records'
import { CopyForClaude } from './Claude'
import { GarminMonth } from './Garmin'
import { Heading, useDose, useToday } from './common'
import { Errors, NumberField } from './ProfileFields'

export function Progress() {
  const { t, plural, num } = useT()
  const { data } = useData()
  const date = useToday()
  const volume = weeklySets(data, date)
  const recent = data.sessions.filter(s => daysBetween(s.date, date) < 42).length
  return <main className="page" key="progress">
    <Heading>{t.tabs.progress}</Heading>
    <CopyForClaude />
    <GarminMonth />
    {data.sessions.length === 0 ? <p className="tip">{t.progress.none}</p>
      : <div className="box rows"><p>{t.progress.lastWeeks}<b>{num(recent)} {plural('workouts', recent)}</b></p></div>}
    {!!volume.length && <details className="box rows">
      <summary>{t.exercise.weekly}</summary>
      {volume.map(([muscle, sets]) => <p key={muscle}>{t.muscle[muscle]}<b>{num(sets)}</b></p>)}
    </details>}
    <PersonalRecords sessions={data.sessions} />
    {seriesFor(data).map(s => <Line key={`${s.id}@${s.reps}`} series={s} />)}
    <Measurements />
  </main>
}

function Line({ series: { id, reps, unit, points, last: done } }: { series: Series }) {
  const { t, ex, num, plural } = useT()
  const dose = useDose()
  const name = reps ? t.progress.withReps(ex(id).name, `${num(reps)} ${plural('reps', reps)}`) : ex(id).name
  const show = (v: number) => `${num(v)} ${unit === 'kg' ? t.kg : unit === 'reps' ? t.repsShort : t.secondsShort}`
  const [first, last] = [points[0], points[points.length - 1]]
  const values = points.map(p => p.value)
  const low = Math.min(...values), range = Math.max(...values) - low || 1
  const days = daysBetween(first.date, last.date) || 1
  const at = points.map(p => [8 + (284 * daysBetween(first.date, p.date)) / days, 44 - (36 * (p.value - low)) / range])
  return <div className="box">
    <h2>{name}</h2>
    <p>{points.length > 1 ? t.progress.fromTo(show(first.value), show(last.value)) : show(last.value)}</p>
    {done.weights ? <p className="muted">{dose(id, done.sets, done.reps, last.value, done.amounts, done.weights)}</p>
      : done.amounts && (done.amounts.some(n => n !== done.amounts![0]) || id === 'farmer-carry')
      ? <p className="muted">{done.amounts.map(num).join(' / ')} {unit === 'seconds' || id === 'farmer-carry' ? t.secondsShort : t.repsShort}</p>
      : unit === 'kg' && <p className="muted">{num(done.sets)} × {num(done.reps)} {plural('reps', done.reps)}</p>}
    {isHelp(byId[id]) && <p className="muted">{t.progress.help}</p>}
    <svg className="chart" viewBox="0 0 300 52" role="img" aria-label={t.progress.chart(name, show(first.value), show(last.value))}>
      {at.length > 1 && <polyline points={at.map(p => p.join()).join(' ')} />}
      {at.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === at.length - 1 ? 5 : 2.5} />)}
    </svg>
  </div>
}

const FIELDS = ['weightKg', 'waist', 'hips', 'arm'] as const
const EMPTY = { weightKg: '', waist: '', hips: '', arm: '' }

/** Deleting the weight the profile uses goes back to the one measured before it, if any. */
function remove(d: Data, m: Measurement, date: string): Data {
  const measurements = d.measurements.filter(x => x.date !== m.date)
  const before = measurements.findLast(x => x.weightKg)?.weightKg
  const used = m.weightKg && m.weightKg === d.profile!.weightKg
  return { ...(used && before ? updateProfile(d, { ...d.profile!, weightKg: before }, date) : d), measurements }
}

function Measurements() {
  const { t, num, date: format } = useT()
  const { data, update } = useData()
  const date = useToday()
  const [typed, setTyped] = useState(EMPTY)
  const [bad, setBad] = useState(false)
  const [every, setEvery] = useState(String(data.weighEvery ?? WEIGH_EVERY))
  const remind = (v: string) => {
    setEvery(v)
    const n = Number(v)
    if (Number.isInteger(n) && n >= 1 && n <= 365) update(d => ({ ...d, weighEvery: n }))
  }
  const unit = (f: (typeof FIELDS)[number]) => (f === 'weightKg' ? t.kg : t.cm)

  const add = () => {
    const filled = FIELDS.filter(f => typed[f].trim())
    const values: Omit<Measurement, 'date'> = Object.fromEntries(filled.map(f => [f, parseWeight(typed[f], 0)]))
    const kg = values.weightKg
    if (!filled.length || filled.some(f => !values[f]) || (kg !== undefined && (kg < 35 || kg > 250))) return setBad(true)
    update(d => {
      const same = d.measurements.find(m => m.date === date)
      const measurements = [...d.measurements.filter(m => m !== same), { ...same, date, ...values }]
      return { ...(kg ? updateProfile(d, { ...d.profile!, weightKg: kg }, date) : d), measurements }
    })
    setTyped(EMPTY)
  }
  return <>
    <h2>{t.progress.measurements}</h2>
    <p className="muted">{t.progress.optional}</p>
    {FIELDS.map(f => <NumberField key={f} label={t.progress[f]} unit={unit(f)} value={typed[f]} onChange={v => { setTyped({ ...typed, [f]: v }); setBad(false) }} />)}
    <Errors list={bad ? [t.progress.invalid] : []} />
    <button type="button" className="main" onClick={add}>{t.progress.add}</button>
    <NumberField label={t.progress.remindEvery} unit={t.progress.days} value={every} onChange={remind} />
    {data.measurements.length > 0 && <ul className="box rows plain">{data.measurements.toReversed().map(m => <li key={m.date}>
      <span><b>{format(m.date, 'short')}</b><br />{FIELDS.filter(f => m[f]).map(f => `${t.progress[f]}: ${num(m[f]!)} ${unit(f)}`).join(', ')}</span>
      <button type="button" className="tick" aria-label={t.progress.remove(format(m.date, 'day'))} onClick={() => update(d => remove(d, m, date))}>×</button>
    </li>)}</ul>}
  </>
}
