import { useEffect, useState } from 'react'
import { daysBetween } from '../core/dates'
import { draftOn, editItem, setShort } from '../core/draft'
import { canPutBack, returnPainful } from '../core/pain'
import { acceptHarder, acceptVariant, dismissNotice, equipmentStep, offerVariants, rotateIfDue, upgradeSplit } from '../core/plan'
import { weighDue } from '../core/progress'
import { activitiesOn, doneOn, gymToday, nextDay } from '../core/schedule'
import { swapChoices, swapForGood, swapToday } from '../core/swap'
import type { Data } from '../core/types'
import { dayMuscles, type Item, previewWorkout, todaysWorkout } from '../core/view'
import { finish, undoFinish } from '../core/workout'
import { useT } from '../i18n'
import { useData } from '../store'
import { Heading, useDose, useSaveBackup, useToday } from './common'
import { Demo } from './Demo'
import { ExercisePage } from './ExercisePage'
import { EasierOffer, GetTraining } from './Garmin'
import { NewRecords } from './Records'
import { Swap } from './Swap'

export function Today() {
  const { t, ex, dayName, date: format } = useT()
  const { data, update } = useData()
  const date = useToday()
  const [open, setOpen] = useState<number | null>(null)
  const [swapping, setSwapping] = useState(false)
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
    <Swap name={ex(item.ex.id).name} {...swapChoices(data, item.index, date)} onBack={() => setSwapping(false)}
      onPick={(id, forGood) => { update(d => (forGood ? swapForGood : swapToday)(d, item.index, id, date)); setSwapping(false) }} />
  </main>
  if (item) return <main className="page" key={item.ex.id}>
    <ExercisePage item={item} onStep={step => update(d => equipmentStep(d, item.ex.id, step))} onEdit={patch => update(d => editItem(d, item.index, patch, date))} onSwap={() => setSwapping(true)} onBack={back} />
  </main>

  if (doneOn(data, date) && !draft && !again) {
    const next = previewWorkout(data, nextDay(data), date, date)
    return <main className="page" key="done">
      <Heading>{t.today.doneTitle}</Heading>
      <p>{t.today.doneText}</p>
      {data.undo && <button type="button" className="quiet" onClick={() => update(undoFinish)}>{t.today.undo}</button>}
      {data.sessions.at(-1)?.date === date && <NewRecords sessions={data.sessions} />}
      {data.sessions.at(-1)?.date === date && <GetTraining index={data.sessions.length - 1} summaryLine />}
      <Notices />
      <h2>{t.today.nextUp}: {dayName(next.day, next.grip)}</h2>
      <DaySummary items={next.items} />
      <Preview items={next.items} />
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
        <DaySummary items={next.items} />
        <Preview items={next.items} />
      </>}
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
    <button type="button" role="switch" aria-checked={draft?.short ?? false} className="switch" onClick={() => update(d => setShort(d, !draft?.short, date))}>
      <span><b>{t.today.short}</b><small className="muted">{t.today.shortText}</small></span><i />
    </button>
    {message && <p className="error" role="alert">{message}</p>}
    <button type="button" className="main" onClick={() => end(date)}>{t.today.finish}</button>
    {data.undo && !draft && <button type="button" className="quiet" onClick={() => update(undoFinish)}>{t.today.undoLast}</button>}
  </main>
}

export function Row({ item, onOpen, onTick }: {
  item: Pick<Item, 'ex' | 'done' | 'work' | 'sets' | 'reps' | 'value'>; onOpen(): void; /** Missing for a saved workout. */ onTick?(): void
}) {
  const { t, ex } = useT()
  const dose = useDose()
  const { name } = ex(item.ex.id)
  return <div className={`exercise ${item.done ? 'done' : ''}`}>
    <button type="button" className="open" onClick={onOpen}>
      <Demo id={item.ex.id} still />
      <span className="grow"><b>{name}</b>
        {!item.done && item.work.some(s => s.done) && <small> · {item.work.filter(s => s.done).length}/{item.sets}</small>}<span className="dose">{dose(item.ex.id, item.sets, item.reps, item.value, item.work.map(s => s.amount), item.work.map(s => s.weight ?? item.value))}</span></span>
      <span className="arrow" aria-hidden>›</span>
    </button>
    {onTick && <button type="button" className="tick" aria-label={t.today.markDone(name)} aria-pressed={item.done} onClick={onTick}>{item.done && '✓'}</button>}
  </div>
}

/** What the day trains, in two short lines. */
export function DaySummary({ items }: { items: Item[] }) {
  const { t } = useT()
  const { mostly, also } = dayMuscles(items)
  const names = (muscles: typeof mostly) => muscles.map(m => t.muscle[m]).join(', ')
  return <>
    {mostly.length > 0 && <p className="muted">{t.today.mostly(names(mostly))}</p>}
    {also.length > 0 && <p className="muted">{t.today.also(names(also))}</p>}
  </>
}

/** Read-only list of exercises, also used by the calendar. */
export function Preview({ items }: { items: (Pick<Item, 'ex' | 'sets' | 'reps' | 'value'> & { amounts?: number[]; weights?: number[]; warmWeights?: number[] })[] }) {
  const { ex, t, num } = useT()
  const dose = useDose()
  return <ul className="box rows plain">{items.map(i =>
    <li key={i.ex.id}><span>{ex(i.ex.id).name}</span><b className="right">{dose(i.ex.id, i.sets, i.reps, i.value, i.amounts, i.weights)}
      {!!i.warmWeights?.length && <small className="muted"><br />{t.exercise.warm} · {i.warmWeights.map(num).join(' / ')} {t.kg}</small>}
    </b></li>)}</ul>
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
