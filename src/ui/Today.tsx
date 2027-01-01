import { useEffect, useState } from 'react'
import { daysBetween } from '../core/dates'
import { current, draftOn, editItem, setLight, setShort, started } from '../core/draft'
import { addExtra, extraChoices, removeExtra } from '../core/extra'
import { canPutBack, returnPainful } from '../core/pain'
import { pastWorkout, savePastWorkout } from '../core/past'
import { acceptHarder, acceptVariant, dismissNotice, equipmentStep, offerVariants, rotateIfDue, upgradeSplit } from '../core/plan'
import { weighDue } from '../core/progress'
import { activitiesOn, doneOn, gymToday, nextDay } from '../core/schedule'
import { swapChoices, swapForGood, swapToday } from '../core/swap'
import type { Data } from '../core/types'
import { previewWorkout, todaysWorkout } from '../core/view'
import { finish, undoFinish } from '../core/workout'
import { useT } from '../i18n'
import { useData } from '../store'
import { AddExercise } from './AddExercise'
import { Heading, LightSwitch, Switch, useSaveBackup, useToday } from './common'
import { ExercisePage } from './ExercisePage'
import { DaySummary, Row, UpcomingList } from './Exercises'
import { EasierOffer, GetTraining } from './Garmin'
import { PastEditor } from './PastEditor'
import { NewRecords } from './Records'
import { Swap } from './Swap'
import { WidgetButtons } from './Widget'

export function Today() {
  const { t, ex, dayName, date: format } = useT()
  const { data, update } = useData()
  const date = useToday()
  const [open, setOpen] = useState<number | null>(null)
  const [swapping, setSwapping] = useState(false)
  const [adding, setAdding] = useState(false)
  /** More exercises for the workout saved today. */
  const [editor, setEditor] = useState<{ base: Data; initial: Data } | null>(null)
  const [lastEdit, setLastEdit] = useState<{ before: Data; after: Data } | null>(null)
  const [again, setAgain] = useState(false)
  const [message, setMessage] = useState('')

  // One place for what changes by itself between workouts; the reference check avoids a save loop.
  const settle = (d: Data) => offerVariants(rotateIfDue(upgradeSplit(d, date), date), date)
  useEffect(() => { if (settle(data) !== data) update(settle) })

  const draft = draftOn(data, date)
  const { day, items, missing, lighter, adjusted, grip } = todaysWorkout(data, date)
  const { days } = data.plan!
  const turn = days.findIndex(d => d.theme === day) + 1 // 0: no longer in the plan
  const item = items.find(i => i.index === open)
  const page = item ? (swapping ? 'swap' : 'exercise') : 'list'
  const back = () => { setOpen(null); setSwapping(false) }

  if (item && swapping) return <main className="page" key={page}>
    <Swap once={item.extra} name={ex(item.ex.id).name} {...swapChoices(data, item.index, date)} onBack={() => setSwapping(false)}
      onPick={(id, forGood) => { update(d => (forGood ? swapForGood : swapToday)(d, item.index, id, date)); setSwapping(false) }} />
  </main>
  if (item) return <main className="page" key={item.ex.id}>
    <ExercisePage item={item} onStep={step => update(d => equipmentStep(d, item.ex.id, step))} onEdit={patch => update(d => editItem(d, item.index, patch, date))} onSwap={() => setSwapping(true)} onBack={back}
      onRemove={item.extra && (() => {
        if (started(draft?.items[item.index]) && !confirm(t.extra.confirmRemove)) return
        update(d => removeExtra(d, item.index, date)); back()
      })} />
  </main>
  if (adding) return <main className="page" key="add">
    <AddExercise choices={extraChoices(data, date)} onBack={() => setAdding(false)}
      onPick={id => { update(d => addExtra(d, id, date)); setOpen(current(data, date).workout.length); setAdding(false) }} />
  </main>
  if (editor?.base === data) return <PastEditor initial={editor.initial} date={editor.initial.draft!.date} onCancel={() => setEditor(null)} onSave={edited => {
    const after = savePastWorkout(data, edited, date)
    update(d => d === data ? after : d)
    setLastEdit({ before: data, after }); setEditor(null)
  }} />

  if (doneOn(data, date) && !draft && !again) {
    const next = previewWorkout(data, nextDay(data), date, date)
    const last = data.sessions.findLast(s => s.date === date)!
    const more = pastWorkout(data, date, date)
    const kept = last.light && last.entries.every(e => e.feedback !== 'pain')
    return <main className="page" key="done">
      <Heading>{t.today.doneTitle}</Heading>
      <p>{kept ? t.today.lightDone : t.today.doneText}</p>
      {data.undo && <button type="button" className="quiet" onClick={() => update(undoFinish)}>{t.today.undo}</button>}
      {lastEdit?.after === data && <button type="button" className="quiet" onClick={() => update(d => d === lastEdit.after ? lastEdit.before : d)}>{t.calendar.undo}</button>}
      {more && <button type="button" className="choice wide" onClick={() => setEditor({ base: data, initial: more })}>{t.calendar.addMore}</button>}
      {data.sessions.at(-1)?.date === date && <NewRecords sessions={data.sessions} />}
      {data.sessions.at(-1)?.date === date && <GetTraining index={data.sessions.length - 1} summaryLine />}
      {data.sessions.at(-1)?.date === date && <LightSwitch index={data.sessions.length - 1} />}
      <WidgetButtons />
      <Notices />
      <h2>{t.today.nextUp}: {dayName(next.day, next.grip)}</h2>
      {next.easier && <p className="tip">{t.claude.easierNext}</p>}
      <DaySummary items={next.items} />
      <UpcomingList items={next.items} />
      <button type="button" className="quiet" onClick={() => setAgain(true)}>{t.today.startNext}</button>
    </main>
  }

  if (!gymToday(data, date) && !draft && !again) {
    const acts = activitiesOn(data, date)
    const climbing = acts.includes('climbing'), dance = acts.includes('dance')
    const next = previewWorkout(data, nextDay(data), date, date)
    return <main className="page" key="off">
      <Heading>{climbing ? t.today.climbTitle : dance ? t.activity.dance : t.today.restTitle}</Heading>
      {dance && <p className="tip dance">{t.today.dance}</p>}
      {climbing && <div className="box">
        <p>{t.today.climbText}</p>
        <ol className="warm-list">{t.today.climbWarmUp.map(s => <li key={s}>{s}</li>)}</ol>
      </div>}
      <Notices />
      {!climbing && !dance && <>
        <p>{t.today.restText}</p>
        <h2>{t.today.nextUp}: {dayName(next.day, next.grip)}</h2>
        {next.easier && <p className="tip">{t.claude.easierNext}</p>}
        <DaySummary items={next.items} />
        <UpcomingList items={next.items} />
      </>}
      <WidgetButtons />
      <button type="button" className="quiet" onClick={() => setAgain(true)}>{t.today.startNext}</button>
    </main>
  }

  const end = (on: string) => {
    const result = finish(data, on)
    if ('error' in result) return setMessage(t.today.nothingTicked)
    setMessage(''); setAgain(false)
    update(() => result.data)
  }
  return <main className="page" key="list">
    <Heading>{dayName(day, grip)}</Heading>
    {turn > 0 && days.length > 1 && <p className="muted">{t.today.dayOf(turn, days.length)}</p>}
    <DaySummary items={items} />
    <p className="muted">{t.today.progress(items.filter(i => i.done).length, items.length)}</p>
    {draft && draft.date < date && <div className="tip">
      <p>{t.today.unfinished(format(draft.date, 'day'))}</p>
      <div className="two">
        <button type="button" className="choice" onClick={() => end(draft.date)}>{t.today.saveUnfinished}</button>
        <button type="button" className="choice" onClick={() => confirm(t.today.confirmRestart) && update(d => ({ ...d, draft: null }))}>{t.today.restart}</button>
      </div>
    </div>}
    <Notices />
    <EasierOffer />
    {lighter.some(x => x !== 'legs') && <p className="tip">{t.today.lighter.pull}</p>}
    {lighter.includes('legs') && <p className="tip">{t.today.lighter.legs}</p>}
    {adjusted && <p className="tip">{t.today.adjusted}</p>}
    {missing.length > 0 && <p className="tip">{t.today.missing([...new Set(missing.map(p => t.place[p]))].join(', '))}</p>}
    <p className="cardio">{t.today.cardio}</p>
    {items.map(i => <Row key={i.index} item={i} onOpen={() => setOpen(i.index)} onTick={() => update(d => editItem(d, i.index, { done: !i.done }, date))} />)}
    <button type="button" className="choice wide" onClick={() => setAdding(true)}>{t.extra.add}</button>
    <Switch on={!!draft?.short} title={t.today.short} text={t.today.shortText} onClick={() => update(d => setShort(d, !draft?.short, date))} />
    <Switch on={!!draft?.light} title={t.today.light} text={t.today.lightText} onClick={() => update(d => setLight(d, !draft?.light, date))} />
    {message && <p className="error" role="alert">{message}</p>}
    <button type="button" className="main" onClick={() => end(date)}>{t.today.finish}</button>
    {data.undo && !draft && <button type="button" className="quiet" onClick={() => update(undoFinish)}>{t.today.undoLast}</button>}
    <WidgetButtons />
  </main>
}

/** Nothing to back up before the first workout; after that, once a month. */
const backupDue = (d: Data, date: string) => {
  const since = [d.lastBackup, d.reminded, d.sessions[0]?.date].filter(x => x != null).sort().at(-1)
  return !!since && d.sessions.length > 0 && daysBetween(since, date) >= 30
}

function Notices() {
  const { t, ex } = useT()
  const { data, update } = useData()
  const date = useToday()
  const saveBackup = useSaveBackup()
  const rotated = data.notices.filter(n => n.kind === 'rotated')
  const ask = (key: string, text: string, yes: [string, () => void], no?: [string, () => void], small?: string) => <div className="tip" key={key}>
    <p>{text}</p>
    {small && <p className="muted">{small}</p>}
    <div className="two"><button type="button" className="choice" onClick={yes[1]}>{yes[0]}</button>{no && <button type="button" className="choice" onClick={no[1]}>{no[0]}</button>}</div>
  </div>
  return <>
    {rotated.length > 0 && <div className="tip" key="rotated">
      {rotated.map(n => <p key={`${n.from}-${n.to}`}>{t.today.rotated(ex(n.from).name, ex(n.to).name)}</p>)}
      <div className="two"><button type="button" className="choice" onClick={() => update(d => ({ ...d, notices: d.notices.filter(n => n.kind !== 'rotated') }))}>{t.today.ok}</button></div>
    </div>}
    {data.notices.filter(n => n.kind !== 'rotated' && (n.kind !== 'pain' || n.from === n.to || canPutBack(data, n))).map(n => {
      const [from, to] = [ex(n.from).name, ex(n.to).name]
      const dismiss = () => update(d => dismissNotice(d, n))
      if (n.kind === 'pain') return n.from === n.to ? ask(`pain-${n.from}`, t.today.painLighter(from), [t.today.ok, dismiss], undefined, t.setup.painNotice)
        : ask(`pain-${n.from}`, t.today.painSwapped(from, to), [t.today.ok, dismiss], [t.today.putBack, () => update(d => returnPainful(d, n))], t.setup.painNotice)
      return n.kind === 'easier' ? ask(n.from, t.today.easier(from, to), [t.today.ok, dismiss])
        : n.kind === 'variant' ? ask(`variant-${n.from}`, t.today.variant(from, to), [t.today.switchTo, () => update(d => acceptVariant(d, n))], [t.today.keep, dismiss])
        : ask(n.from, t.today.offerHarder(from, to), [t.today.tryIt, () => update(d => acceptHarder(d, n))], [t.today.notNow, dismiss])
    })}
    {backupDue(data, date) && ask('backup', t.today.backup,
      [t.today.backupNow, () => void saveBackup()], [t.today.later, () => update(d => ({ ...d, reminded: date }))])}
    {weighDue(data, date) && ask('weigh', t.today.weigh, [t.today.ok, () => update(d => ({ ...d, weighReminded: date }))])}
  </>
}
