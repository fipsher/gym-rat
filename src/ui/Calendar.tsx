import { useState } from 'react'
import { byId } from '../core/catalogue'
import { correctEntry, correctSession, savedItem } from '../core/correct'
import { ACTIVITIES } from '../core/data'
import { addDays, weekday } from '../core/dates'
import { gripDay } from '../core/days'
import { draftOn } from '../core/draft'
import { pastWorkout, savePastWorkout } from '../core/past'
import { saveWeek } from '../core/plan'
import { activitiesOn, dayOn, dayStatus, lighterTags, moveGym, nextMonday, skipGym, toggleActivity } from '../core/schedule'
import type { Data, Entry, Session } from '../core/types'
import { previewWorkout, todaysWorkout } from '../core/view'
import { useT } from '../i18n'
import { useData } from '../store'
import { Choice, Heading, LightSwitch, leaveOnPress, useToday } from './common'
import { DaySummary, Preview, Row, UpcomingList } from './Exercises'
import { PastEditor } from './PastEditor'
import { SetTable } from './SetTable'
import { WeekGrid } from './WeekGrid'

const firstOf = (date: string) => `${date.slice(0, 7)}-01`
const nextMonth = (first: string) => firstOf(addDays(first, 31))

export function Calendar() {
  const { t, dayName, date: format, weekdays } = useT()
  const { data, update } = useData()
  const today = useToday()
  const [sel, setSel] = useState(today)
  const [month, setMonth] = useState(firstOf(today))
  const [moving, setMoving] = useState(false)
  const [editingWeek, setEditingWeek] = useState(false)
  const [showList, setShowList] = useState(false)
  const [message, setMessage] = useState('')
  const [editor, setEditor] = useState<{ base: Data; initial: Data } | null>(null)
  const [lastEdit, setLastEdit] = useState<{ date: string; before: Data; after: Data } | null>(null)
  const [fixing, setFixing] = useState<{ base: Data; index: number } | null>(null)
  const day = (d: string) => format(d, 'day')
  const select = (d: string) => { setSel(d); setShowList(false) }

  if (editingWeek) return <WeekEditor onBack={() => setEditingWeek(false)} onSaved={(from, newDays) => {
    setEditingWeek(false); select(from); setMonth(firstOf(from)); setMessage([t.calendar.weekSaved(day(from)), newDays].join(' '))
  }} />

  const turn = dayOn(data, sel, today)
  const upcoming = turn === null ? null : sel === today && draftOn(data, sel) ? todaysWorkout(data, sel) : previewWorkout(data, turn, sel, today)
  const name = upcoming ? dayName(upcoming.day, upcoming.grip) : ''
  const lighter = upcoming ? lighterTags(data, sel) : []
  // Grip work that was left unticked still belongs to the day's name.
  const doneName = (s: Session) => dayName(s.day, gripDay(data.profile!, [...s.entries, ...data.plan!.days.filter(x => x.theme === s.day).flatMap(x => x.items)]))
  const status = dayStatus(data, sel, today)
  const plans = activitiesOn(data, sel)
  const done = data.sessions.filter(s => s.date === sel)

  const past = pastWorkout(data, sel, today)
  if (editor && editor.base === data && past) return <PastEditor initial={editor.initial} date={sel}
    onCancel={() => setEditor(null)} onSave={edited => {
      const after = savePastWorkout(data, edited, today)
      update(d => d === data ? after : d)
      setLastEdit({ date: sel, before: data, after })
      setEditor(null)
    }} />

  if (fixing?.base === data) return <Corrector index={fixing.index} onCancel={() => setFixing(null)} onSave={entries => {
    const after = correctSession(data, fixing.index, entries, today)
    if (after !== data) {
      update(d => d === data ? after : d)
      setLastEdit({ date: sel, before: data, after })
    }
    setFixing(null)
  }} />

  const pick = (d: string) => {
    setMessage('')
    if (!moving) return select(d)
    if (d === sel) return setMoving(false)
    const result = moveGym(data, sel, d, today)
    if ('error' in result) return setMessage(result.error === 'past' ? t.calendar.refusedPast : t.calendar.refusedGym)
    update(() => result.data)
    setMoving(false); select(d); setMessage(t.calendar.moved(day(d)))
  }
  const skip = () => {
    const after = skipGym(data, sel)
    update(() => after)
    const next = Array.from({ length: 60 }, (_, i) => addDays(sel, i + 1)).find(d => dayOn(after, d, today) !== null)
    setMessage(next ? t.calendar.skipped(name, day(next)) : t.calendar.skippedNoDay(name))
  }
  const addGym = () => {
    const after = toggleActivity(data, sel, 'gym')
    update(() => after)
    const added = previewWorkout(after, dayOn(after, sel, today)!, sel, today)
    setMessage(t.calendar.added(dayName(added.day, added.grip)))
  }

  const editPast = (label: string) => past &&
    <button type="button" className="choice wide" onClick={() => setEditor({ base: data, initial: past })}>{label}</button>

  const days: string[] = []
  for (let d = month; d < nextMonth(month); d = addDays(d, 1)) days.push(d)

  return <main className="page" key="calendar">
    <div role="status">{message && <p className="ok">{message}</p>}</div>
    <div className="bar month-bar">
      <button type="button" aria-label={t.calendar.prev} onClick={() => setMonth(firstOf(addDays(month, -1)))}>‹</button>
      <Heading>{format(month, 'month')}</Heading>
      <button type="button" aria-label={t.calendar.next} onClick={() => setMonth(nextMonth(month))}>›</button>
    </div>
    <button type="button" className="back" onClick={() => { setMonth(firstOf(today)); if (!moving) select(today) }}>{t.calendar.today}</button>
    <div className="box">
      <div className="month weekdays" aria-hidden>{weekdays.map(w => <span key={w}>{w}</span>)}</div>
      <div className="month">
        {Array.from({ length: weekday(month) }, (_, i) => <span className="blank" key={i} />)}
        {days.map(d => {
          const s = dayStatus(data, d, today)
          const planned = activitiesOn(data, d)
          const shown = ACTIVITIES.filter(a => planned.includes(a) || (a === 'gym' && s === 'done'))
          const names = shown.map(a => t.activity[a] + (a === 'gym' && s !== 'planned' ? `, ${s === 'done' ? t.calendar.done : t.calendar.missed}` : ''))
          return <button key={d} type="button" aria-label={[day(d), names.join('; ')].filter(Boolean).join(': ')}
            aria-pressed={d === sel} aria-current={d === today ? 'date' : undefined} onClick={() => pick(d)}>
            {+d.slice(8)}<span className="dots">{shown.map(a => <i key={a} className={a === 'gym' && s === 'missed' ? 'dot-missed' : `dot-${a}`} />)}</span>
          </button>
        })}
      </div>
    </div>

    {moving ? <div className="tip">
      <p><b>{t.calendar.moving(name)}</b></p>
      <button type="button" className="quiet" onClick={() => { setMoving(false); setMessage('') }}>{t.cancel}</button>
    </div> : <div className="box">
      <h2>{day(sel)}</h2>
      <div className="rows">
        {!plans.length && !done.length && <p className="muted">{t.calendar.nothing}</p>}
        {ACTIVITIES.filter(a => a !== 'gym' && plans.includes(a)).map(a => <p key={a}><b>{t.activity[a]}</b></p>)}
        {done.map((s, i) => <p key={i}><b>{t.activity.gym}: {doneName(s)}</b><span className="muted">✓ {t.calendar.done}</span></p>)}
        {!done.length && plans.includes('gym') && <p><b>{t.activity.gym}{name && `: ${name}`}</b>{status === 'missed' && <span className="muted">{t.calendar.missed}</span>}</p>}
      </div>
      {upcoming && <DaySummary items={upcoming.items} />}
      {lighter.includes('pull') && <p className="muted">{t.today.lighter.pull}</p>}
      {lighter.includes('legs') && <p className="muted">{t.today.lighter.legs}</p>}
      {upcoming?.easier && <p className="muted">{t.claude.easierNext}</p>}
      {lastEdit?.after === data && lastEdit.date === sel &&
        <button type="button" className="quiet" onClick={() => update(d => d === lastEdit.after ? lastEdit.before : d)}>{t.calendar.undo}</button>}
      {!done.length && editPast(t.calendar.logPast)}
      {done.map((s, i) => <div key={i}>
        <Preview items={s.entries.map(e => ({ ...e, ex: byId[e.id] }))} />
        {s.entries.some(e => e.sets) && <button type="button" className="quiet" onClick={() => setFixing({ base: data, index: data.sessions.indexOf(s) })}>{t.calendar.correct}</button>}
        <LightSwitch index={data.sessions.indexOf(s)} />
      </div>)}
      {done.length > 0 && editPast(t.calendar.addMore)}
      {upcoming && <>
        <button type="button" className="quiet" aria-expanded={showList} onClick={() => setShowList(!showList)}>{showList ? t.calendar.hideExercises : t.calendar.showExercises}</button>
        {showList && <UpcomingList items={upcoming.items} />}
        <div className="two">
          <button type="button" className="choice" onClick={() => { setMoving(true); setMessage('') }}>{t.calendar.move}</button>
          <button type="button" className="choice" onClick={skip}>{t.calendar.skip}</button>
        </div>
      </>}
      {sel >= today && status === 'none' && <button type="button" className="choice wide" onClick={addGym}>{t.calendar.addGym}</button>}
      <p className="muted toggles">{t.calendar.tapToggle}</p>
      <div className="three">{ACTIVITIES.filter(a => a !== 'gym').map(a =>
        <button key={a} type="button" className={`chip day-${a}`} aria-pressed={plans.includes(a)} onClick={() => { setMessage(''); update(d => toggleActivity(d, sel, a)) }}>{t.activity[a]}</button>)}</div>
    </div>}
    <p className="muted">{t.calendar.missedNote}</p>
    {!moving && <button type="button" className="quiet" onClick={() => { setMessage(''); setEditingWeek(true) }}>{t.calendar.changeWeek}</button>}
  </main>
}

/** Fixes the numbers of a saved workout; which exercises and sets were done stays. */
function Corrector({ index, onCancel, onSave }: { index: number; onCancel(): void; onSave(entries: Entry[]): void }) {
  const { t, date: format } = useT()
  const { data } = useData()
  const session = data.sessions[index]
  const [entries, setEntries] = useState(session.entries)
  const [open, setOpen] = useState<number | null>(null)
  return <main className="page" key="correct" onPointerDownCapture={leaveOnPress}>
    <button type="button" className="back" onClick={onCancel}><span aria-hidden>‹ </span>{t.cancel}</button>
    <Heading>{format(session.date, 'record')}</Heading>
    <h2>{t.calendar.correct}</h2>
    <p>{t.calendar.correctText}</p>
    {entries.map((entry, i) => {
      if (!entry.sets) return null
      const item = savedItem(data, entry)
      return <div key={i}>
        <Row item={item} onOpen={() => setOpen(open === i ? null : i)} />
        {open === i && <SetTable saved item={item} onEdit={({ work }) => work &&
          setEntries(all => all.map((x, j) => j === i ? correctEntry(x, work) : x))} />}
      </div>
    })}
    <button type="button" className="main" onClick={() => onSave(entries)}>{t.save}</button>
  </main>
}

function WeekEditor({ onBack, onSaved }: { onBack(): void; onSaved(from: string, newDays?: string): void }) {
  const { t, planNames, plural } = useT()
  const { data, update } = useData()
  const today = useToday()
  const [days, setDays] = useState(data.weeks.at(-1)?.days ?? { gym: [], climbing: [], dance: [], sport: [] })
  const [monday, setMonday] = useState(false)
  const from = monday ? nextMonday(today) : addDays(today, 1)
  const plan = saveWeek(data, days, from, today).plan!
  const names = planNames(data.profile!, plan)
  const count = plan.days.length
  const save = () => {
    update(d => saveWeek(d, days, from, today))
    onSaved(from, count === data.plan!.days.length ? undefined : t.calendar.nowDays(`${count} ${plural('trainingDays', count)}`, names))
  }
  return <main className="page" key="week">
    <button type="button" className="back" onClick={onBack}>‹ {t.back}</button>
    <Heading>{t.calendar.changeWeek}</Heading>
    <WeekGrid days={days} onChange={setDays} />
    <h2>{t.calendar.startFrom}</h2>
    <div className="two">
      <Choice on={!monday} onClick={() => setMonday(false)}>{t.calendar.tomorrow}</Choice>
      <Choice on={monday} onClick={() => setMonday(true)}>{t.calendar.nextMonday}</Choice>
    </div>
    <dl className="box rows"><div><dt>{t.setup.trainingDays}</dt><dd>{names}</dd></div></dl>
    <p className="muted">{t.calendar.replaceWarning}</p>
    <button type="button" className="main" onClick={save}>{t.calendar.saveWeek}</button>
  </main>
}
