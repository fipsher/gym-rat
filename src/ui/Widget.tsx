import { useEffect, useState } from 'react'
import { byId } from '../core/catalogue'
import { isLoaded } from '../core/dose'
import type { Data } from '../core/types'
import { importResult, parseResult, reported, WIDGET_KEY, WIDGET_SCRIPT, widgetPlan, type ResultItem, type WidgetResult } from '../core/widget'
import { useGarmin } from '../garmin'
import { useT } from '../i18n'
import { useData } from '../store'
import { Heading, useDose, useToday } from './common'

const inUse = () => { try { return localStorage.getItem(WIDGET_KEY) !== null } catch { return false } }

/** What the widget gets, in the language of the app. */
function usePlanText() {
  const { t, ex, dayName } = useT()
  const { data } = useData()
  const date = useToday()
  return () => JSON.stringify(widgetPlan(data, date, {
    title: v => dayName(v.day, v.grip),
    exercise: e => {
      const muscles = t.musclesLine(e.primary.map(m => t.muscle[m]).join(', '), e.secondary.map(m => t.muscle[m]).join(', '))
      return { name: ex(e.id).name, tips: ex(e.id).tips, muscles: muscles[0].toUpperCase() + muscles.slice(1) }
    },
  }))
}

/** Sends the plan to Scriptable and brings finished workouts back. */
function Exchange() {
  const { t } = useT()
  const { data, update } = useData()
  const plan = usePlanText()
  const w = t.widget
  const [typed, setTyped] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<WidgetResult | null>(null)
  const [made, setMade] = useState<{ before: Data; after: Data } | null>(null)

  const clear = () => { setProblem(''); setMessage(''); setTyped(null) }
  const send = async () => {
    clear()
    // The clipboard takes a plan of any length; a link does not.
    try { await navigator.clipboard.writeText(plan()) } catch { return setProblem(w.refused) }
    try { localStorage.setItem(WIDGET_KEY, '1') } catch { /* full or blocked: only the buttons on Today stay away */ }
    setMessage(w.sent)
    Object.assign(document.createElement('a'), { href: `scriptable:///run/${encodeURIComponent(WIDGET_SCRIPT)}?do=plan` }).click()
  }
  const read = (text: string) => {
    const parsed = parseResult(text)
    if (!parsed.ok) return setProblem(w.bad[parsed.reason])
    clear(); setMade(null); setResult(parsed.result)
  }
  const open = async () => {
    clear(); setMade(null); setTyped('')
    const copied = await Promise.resolve().then(() => navigator.clipboard.readText()).catch(() => '')
    if (parseResult(copied).ok) read(copied)
  }
  if (result) return <Preview result={result} onCancel={() => setResult(null)} onSaved={(before, after, later) => { setResult(null); setMade({ before, after }); setMessage(later ? w.savedLater : w.saved) }} />
  return <>
    <div className="two">
      <button type="button" className="choice" onClick={() => void open()}>{w.paste}</button>
      <button type="button" className="choice" onClick={() => void send()}>{w.update}</button>
    </div>
    {typed !== null && <>
      <label>{w.field}<textarea className="copy-text" rows={4} value={typed} onChange={e => { setTyped(e.target.value); setProblem('') }} /></label>
      <div className="two">
        <button type="button" className="choice" onClick={clear}>{t.cancel}</button>
        <button type="button" className="choice" disabled={!typed.trim()} onClick={() => read(typed)}>{w.check}</button>
      </div>
    </>}
    {problem && <p className="error" role="alert">{problem}</p>}
    {message && <p className="ok" role="status">{message}</p>}
    {made?.after === data && <button type="button" className="quiet" onClick={() => { update(d => (d === made.after ? made.before : d)); setMade(null); setMessage(w.undone) }}>{w.undo}</button>}
  </>
}

function Preview({ result, onCancel, onSaved }: { result: WidgetResult; onCancel(): void; onSaved(before: Data, after: Data, later: boolean): void }) {
  const { t, ex, dayName, date: format } = useT()
  const { data, update } = useData()
  const date = useToday()
  const dose = useDose()
  const w = t.widget
  const outcome = importResult(data, result, date)
  const show = ({ id, sets }: ResultItem) => {
    const done = sets.filter(s => s.done)
    if (!done.length) return w.stopped
    const amounts = done.map(s => s.amount), loaded = isLoaded(byId[id])
    const weights = loaded ? done.map(s => s.weight!) : undefined
    return dose(id, done.length, loaded && id !== 'farmer-carry' ? amounts[0] : 0, weights ? weights[0] : amounts[0], amounts, weights)
  }
  const save = () => {
    if (!('data' in outcome)) return
    update(d => (d === data ? outcome.data : d))
    onSaved(data, outcome.data, outcome.historyOnly)
  }
  return <section aria-label={w.from}>
    <h2>{w.from}</h2>
    <p>{dayName(result.day, false)}, {format(result.date, 'day')}</p>
    <ul className="advice">{reported(result).map(i => <li key={i.id}>
      <span><b>{ex(i.id).name}</b><span>{show(i)}</span>{i.feedback && <small className="muted">{t.feedback[i.feedback]}</small>}</span>
    </li>)}</ul>
    {result.easier && <p className="muted">{w.easier}</p>}
    {'problem' in outcome ? <p className="error" role="alert">{w.problem[outcome.problem]}</p> : <>
      {outcome.historyOnly && <p className="muted">{w.later}</p>}
      {outcome.replaces && <p className="tip">{w.replaces}</p>}
      <button type="button" className="main" onClick={save}>{w.saveWorkout}</button>
    </>}
    <button type="button" className="quiet" onClick={onCancel}>{t.cancel}</button>
  </section>
}

/** On Today, for someone who uses the widget. */
export function WidgetButtons() {
  const { t } = useT()
  const [on] = useState(inUse)
  return on ? <div className="box"><h2>{t.widget.title}</h2><Exchange /></div> : null
}

export function WidgetSetup() {
  const { t } = useT()
  const { store } = useGarmin()
  const w = t.widget
  const [script, setScript] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  // Loaded before the tap: iPhones refuse a copy that first waits for a file.
  useEffect(() => { void import('./widgetScript').then(m => setScript(m.widgetScript)) }, [])
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setMessage({ ok: true, text: done }) } catch { setMessage({ ok: false, text: w.refused }) }
  }
  return <>
    <Heading>{w.title}</Heading>
    <div className="box service">
      <p>{w.intro}</p>
      <ol className="warm-list">{w.steps.map(s => <li key={s}>{s}</li>)}</ol>
      <a href="https://apps.apple.com/app/id1405459188" target="_blank" rel="noreferrer">{w.store}</a>
      <div className="stack">
        <button type="button" className="choice" disabled={!script} onClick={() => void copy(script, w.scriptCopied)}>{w.script}</button>
        {store && <button type="button" className="choice" onClick={() => void copy(store.key, w.keyCopied)}>{w.key}</button>}
      </div>
      {message && (message.ok ? <p className="ok" role="status">{message.text}</p> : <p className="error" role="alert">{message.text}</p>)}
    </div>
    <div className="box">
      <p className="muted">{w.updateText}</p>
      <Exchange />
    </div>
  </>
}
