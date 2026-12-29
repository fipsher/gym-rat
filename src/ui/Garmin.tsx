import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { addDays, today, weekday } from '../core/dates'
import { anyDone, current, draftOn, setEasier } from '../core/draft'
import { pickRecording, poorRecovery, type GarminActivity, type GarminDay, type Recording } from '../core/garmin'
import { doneOn } from '../core/schedule'
import { attachRecording } from '../core/workout'
import { useT } from '../i18n'
import { useGarmin, type GarminError } from '../garmin'
import { useData } from '../store'
import { Heading, useToday } from './common'

const firstOf = (date: string) => `${date.slice(0, 7)}-01`
const daysIn = (first: string) => +addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1).slice(8)
/** Months already asked for since the page loaded: going back and forth never asks twice. */
const fetched = new Set<string>()

// SVG geometry: days share one x scale (6..294), bars and lines sit above the baseline at y 58.
const left = 6, span = 288, base = 58, top = 2, dotsY = 65

type Measure = 'sleepMin' | 'hrv' | 'battery' | 'restingHr'
export const CARDS: { key: Measure; title: 'sleep' | 'hrvCard' | 'battery' | 'resting'; unit?: 'h' | 'ms' | 'bpm'; bar?: number }[] = [
  { key: 'sleepMin', title: 'sleep', unit: 'h', bar: 10 },
  { key: 'hrv', title: 'hrvCard', unit: 'ms' },
  { key: 'battery', title: 'battery', bar: 100 },
  { key: 'restingHr', title: 'resting', unit: 'bpm' },
]
export const value = (d: GarminDay | undefined, k: Measure) => d?.[k] === undefined ? undefined : k === 'sleepMin' ? d[k]! / 60 : d[k]!

/** "58 min, 118 bpm, 320 kcal" */
export function useSummary() {
  const { t, num } = useT()
  const u = t.garmin.unit
  return (r: Recording) => [`${num(r.minutes)} ${u.min}`, r.hr !== undefined && `${num(r.hr)} ${u.bpm}`, r.kcal !== undefined && `${num(r.kcal)} ${u.kcal}`].filter(Boolean).join(', ')
}

/** Finds the Garmin recording of the workout at `index` in sessions; the button stays off while Garmin answers. */
export function GetTraining({ index, summaryLine }: { index: number; summaryLine?: boolean }) {
  const { t, num } = useT()
  const { store, activities } = useGarmin()
  const { data, update } = useData()
  const summary = useSummary()
  const g = t.garmin
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | GarminError | GarminActivity[] | null>(null)
  const session = data.sessions[index]
  if (!store || !session) return null
  const attach = (rec: Recording | null) => update(d => attachRecording(d, index, rec))
  const take = (a: GarminActivity) => {
    const rec: Recording = { id: a.id, minutes: a.minutes, ...(a.hr !== undefined && { hr: a.hr }), ...(a.kcal !== undefined && { kcal: a.kcal }) }
    attach(rec)
    setNote(g.added(summary(rec)))
  }
  const get = async () => {
    setBusy(true)
    setNote(null)
    const found = await activities(session.date)
    setBusy(false)
    if (typeof found === 'string') return setNote(found)
    const used = data.sessions.flatMap((s, i) => (i !== index && s.garmin ? [s.garmin.id] : []))
    const pick = pickRecording(found, session.date, used)
    if ('auto' in pick) take(pick.auto)
    else setNote('choose' in pick ? pick.choose : g.nothing)
  }
  const message = typeof note === 'string' && note !== 'keyRefused' && note !== 'unreachable' ? note : null
  return <div className="gm-get">
    {session.garmin ? <>
      {summaryLine && !message && <p>{summary(session.garmin)}</p>}
      <button type="button" className="choice" onClick={() => { attach(null); setNote(null) }}>{g.remove}</button>
    </> : <button type="button" className="choice" disabled={busy} onClick={() => void get()}>{g.get}</button>}
    {message && <p role="status">{message}</p>}
    {note === 'keyRefused' || note === 'unreachable' ? <div className="error" role="alert"><p>{g[note]}</p></div> : null}
    {Array.isArray(note) && !session.garmin && <>
      <p>{g.which}</p>
      {note.map(a => <button type="button" className="choice" key={a.id} onClick={() => take(a)}>{g.option(a.name, a.start.slice(11, 16), num(a.minutes))}</button>)}
      <button type="button" className="choice" onClick={() => setNote(null)}>{g.noneOfThese}</button>
    </>}
  </div>
}

export function GarminMonth() {
  const { t, num, date: format, weekdays } = useT()
  const { store, error, fetchRange } = useGarmin()
  const { data } = useData()
  const now = useToday()
  const g = t.garmin
  const [month, setMonth] = useState(firstOf(now))
  const [sel, setSel] = useState(now)
  const swipeFrom = useRef<number | null>(null)
  const swiped = useRef(false) // the click that ends a swipe must not also pick a chip
  const n = daysIn(month)
  const last = addDays(month, n - 1)
  const shown = last < now ? last : now // no marks after today
  const lastDay = +shown.slice(8) * (shown < month ? 0 : 1)
  const dateOf = (d: number) => addDays(month, d - 1)
  const x = (d: number) => left + (d - 0.5) * (span / n)

  useEffect(() => {
    if (!store) return void fetched.clear() // a reconnect may ask for months again
    if (fetched.has(month)) return
    fetched.add(month)
    void fetchRange(month, shown)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per month and connection
  }, [month, !!store])

  const summary = useSummary()
  if (!store) return null
  const go = (first: string) => { setMonth(first); setSel(addDays(first, daysIn(first) - 1) < now ? addDays(first, daysIn(first) - 1) : now) }
  const select = (date: string) => {
    const d = date > now ? now : date
    setSel(d)
    if (firstOf(d) !== month) setMonth(firstOf(d))
  }
  const choose = (d: number) => setSel(dateOf(Math.max(1, Math.min(lastDay, d))))
  const pick = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!r.width) return
    choose(Math.ceil(((e.clientX - r.left) / r.width * 300 - left) / (span / n)))
  }
  const keys = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    choose(+sel.slice(8) + (e.key === 'ArrowLeft' ? -1 : 1))
  }
  const gym = new Set(data.sessions.map(s => s.date))
  const band = Array.from({ length: n }, (_, i) => store.days[dateOf(i + 1)]).findLast(d => d?.hrvLow !== undefined && d.hrvHigh !== undefined)
  const monday = addDays(sel, -weekday(sel))
  const selDay = +sel.slice(8)
  const workouts = data.sessions.map((s, i) => ({ s, i })).filter(({ s }) => s.date === sel)
  const show = (v: number | undefined, unit?: 'h' | 'ms' | 'bpm') =>
    v === undefined ? g.noData : [num(Math.round(v * 10) / 10), unit && g.unit[unit]].filter(Boolean).join(' ')

  const card = ({ key, title, unit, bar }: (typeof CARDS)[number]) => {
    const vals = Array.from({ length: n }, (_, i) => i + 1 <= lastDay ? value(store.days[dateOf(i + 1)], key) : undefined)
    const have = vals.filter((v): v is number => v !== undefined)
    const avg = have.length ? have.reduce((a, b) => a + b, 0) / have.length : null
    const withBand = key === 'hrv' ? band : undefined
    const all = [...have, ...(withBand ? [withBand.hrvLow!, withBand.hrvHigh!] : [])]
    const lo = bar ? 0 : Math.min(...all), hi = bar ?? Math.max(...all)
    const pad = bar ? 0 : (hi - lo) * 0.1 || 1
    const y = (v: number) => base - ((base - top) * (Math.min(v, hi + pad) - (lo - pad))) / (hi + pad - (lo - pad))
    const w = span / n
    let line = ''
    const lone: number[] = [] // days with no neighbour: a line can't show them, so they get a dot
    vals.forEach((v, i) => {
      if (v === undefined) return
      if (vals[i - 1] === undefined && vals[i + 1] === undefined) lone.push(i)
      else line += vals[i - 1] === undefined ? `M${x(i + 1)} ${y(v)}` : `L${x(i + 1)} ${y(v)}`
    })
    const name = g[title]
    return <div className="box" key={key}>
      <div className="gm-head"><h2>{name}</h2>{avg !== null && <span className="muted">{g.average(show(avg, unit))}</span>}</div>
      {withBand && <p className="muted">{g.usual}</p>}
      <svg className="gm-chart" viewBox="0 0 300 82" tabIndex={0} role="img" aria-label={g.chart(name, format(month, 'month'))} onClick={pick} onKeyDown={keys}>
        <rect className="gm-sel" x={x(selDay) - w / 2} y={top} width={w} height={base - top} />
        {withBand && <rect className="gm-band" x={left} y={y(withBand.hrvHigh!)} width={span} height={y(withBand.hrvLow!) - y(withBand.hrvHigh!)} />}
        <line className="gm-base" x1={left} x2={left + span} y1={base} y2={base} />
        {bar ? vals.map((v, i) => {
          if (v === undefined) return null
          const r = Math.min(3, (w - 2) / 2, base - y(v)), l = x(i + 1) - (w - 2) / 2, t = y(v)
          return <path key={i} d={`M${l} ${base}V${t + r}q0-${r} ${r}-${r}h${w - 2 - 2 * r}q${r} 0 ${r} ${r}V${base}z`} />
        }) : <>
          {line && <path className="line" d={line} />}
          {lone.map(i => <circle key={i} className="gm-lone" cx={x(i + 1)} cy={y(vals[i]!)} r={3} />)}
          {vals[selDay - 1] !== undefined && <circle className="gm-pick" cx={x(selDay)} cy={y(vals[selDay - 1]!)} r={4.5} />}
        </>}
        {Array.from({ length: n }, (_, i) => gym.has(dateOf(i + 1)) && <circle key={i} className="gm-gym" cx={x(i + 1)} cy={dotsY} r={2} />)}
        {[1, 10, 20, 30].filter(d => d <= n).map(d => <text key={d} x={x(d)} y={79} textAnchor="middle">{d}</text>)}
      </svg>
    </div>
  }

  return <>
    {error && <div className="error" role="alert"><p>{g[error]}</p></div>}
    <div className="bar month-bar">
      <button type="button" aria-label={t.calendar.prev} onClick={() => go(firstOf(addDays(month, -1)))}>‹</button>
      <Heading>{format(month, 'month')}</Heading>
      <button type="button" aria-label={t.calendar.next} disabled={last >= now} onClick={() => go(firstOf(addDays(month, n)))}>›</button>
    </div>
    <div className="box">
      <div className="gm-title">
        <button type="button" aria-label={g.prevDay} onClick={() => select(addDays(sel, -1))}>‹</button>
        <h2>{format(sel, 'day')}</h2>
        <button type="button" aria-label={g.nextDay} disabled={sel >= now} onClick={() => select(addDays(sel, 1))}>›</button>
      </div>
      {sel !== now && <button type="button" className="choice gm-today" onClick={() => select(now)}>{g.today}</button>}
      <div className="gm-week" role="group" aria-label={g.week}
        onPointerDown={e => { swipeFrom.current = e.clientX; swiped.current = false }}
        onPointerCancel={() => { swipeFrom.current = null }}
        onPointerUp={e => {
          const from = swipeFrom.current
          swipeFrom.current = null
          if (from === null || Math.abs(e.clientX - from) <= 40) return
          swiped.current = true
          select(addDays(sel, e.clientX < from ? 7 : -7))
        }}>
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(monday, i)
          return <button type="button" key={d} className={d === now ? 'gm-now' : undefined} aria-pressed={d === sel} disabled={d > now} aria-label={`${format(d, 'day')}${gym.has(d) ? `, ${g.gymDay}` : ''}`} onClick={() => { if (!swiped.current) select(d); swiped.current = false }}>
            <span>{weekdays[i]}</span><b>{+d.slice(8)}</b>{gym.has(d) && <i className="gm-dot" aria-hidden="true" />}
          </button>
        })}
      </div>
      {CARDS.map(c => <p className="gm-row" key={c.key}><span>{g[c.title]}</span><b>{show(value(store.days[sel], c.key), c.unit)}</b></p>)}
      {workouts.map(({ s, i }) => <div key={i}>
        <p className="gm-row">
          <span>{t.activity.gym}: {t.theme[s.day]}</span>
          <b>{s.garmin ? summary(s.garmin) : g.notRecorded}</b>
        </p>
        <GetTraining index={i} />
      </div>)}
    </div>
    {CARDS.map(card)}
  </>
}

export function GarminSetup() {
  const { t, date } = useT()
  const { store, error, connect, disconnect } = useGarmin()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<GarminError | null>(null)
  const [pasting, setPasting] = useState(false)
  const g = t.garmin

  const submit = async () => {
    if (!key.trim()) return
    setBusy(true)
    const e = await connect(key)
    setBusy(false)
    setFailed(e)
    if (!e) { setKey(''); setPasting(false) }
  }
  const shown = failed ?? error
  const form = <>
    <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">{g.link}</a>
    <label className="field"><span>{g.field}</span>
      <input value={key} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={e => { setKey(e.target.value); setFailed(null) }} />
    </label>
    <button type="button" className="main" disabled={busy} onClick={() => void submit()}>{busy ? g.connecting : g.connect}</button>
    <p className="muted">{g.note}</p>
  </>

  return <>
    <Heading>{g.title}</Heading>
    <div className="box service">
      <p>{g.intro}</p>
      <p className="muted">{g.hrv}</p>
      {shown && <div className="error" role="alert"><p>{g[shown]}</p></div>}
      {!store ? form : <>
        <p>{g.connected(store.fetched ? date(today(new Date(store.fetched)), 'day') : '–')}</p>
        {pasting ? form : <button type="button" className="choice wide" onClick={() => setPasting(true)}>{g.newKey}</button>}
        <button type="button" className="choice wide" onClick={() => { if (confirm(g.confirmDisconnect)) { disconnect(); setPasting(false); setFailed(null) } }}>{g.disconnect}</button>
      </>}
    </div>
  </>
}

/** After poor recovery: offers one set fewer, or (once taken) the way back. Ordinary page content, not an alert. */
export function EasierOffer() {
  const { t } = useT()
  const { store, answer } = useGarmin()
  const { data, update } = useData()
  const date = useToday()
  const draft = draftOn(data, date)
  if (anyDone(draft)) return null
  const g = t.garmin
  if (current(data, date).easier) return <div className="tip">
    <p>{g.easierToday}</p>
    <button type="button" className="choice" onClick={() => update(d => setEasier(d, false, date))}>{g.backToPlanned}</button>
  </div>
  if (doneOn(data, date)) return null
  const poor = store && store.answered !== date ? poorRecovery(store.days[date]) : null
  if (!poor?.length) return null
  return <div className="tip">
    <p>{g.reasons(poor.map(p => g.poor[p]))} {g.easierOffer}</p>
    <div className="two">
      <button type="button" className="choice" onClick={() => { update(d => setEasier(d, true, date)); answer(date) }}>{g.makeEasier}</button>
      <button type="button" className="choice" onClick={() => answer(date)}>{g.keepPlanned}</button>
    </div>
  </div>
}
