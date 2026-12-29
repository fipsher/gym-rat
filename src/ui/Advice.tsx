import { useState, type ReactNode } from 'react'
import { inProgress, outdated, parseAdvice, review, type Advice, type Numbers, type Row } from '../core/advice'
import type { Data, Theme } from '../core/types'
import { useT } from '../i18n'
import { useData } from '../store'
import { useDose, useToday } from './common'
import { AskGpt } from './Gpt'

interface Source {
  gptKey: string | null
  /** null while it is not ready to send. */ summary: (() => string) | null
  /** Offer the way through the Claude app: children copies the summary. */ byHand: boolean; children?: ReactNode
}
/** Gets an answer from GPT or a pasted one from Claude, shows what it would change, and changes the plan only on Apply. */
export function GetAdvice({ gptKey, summary, byHand, children }: Source) {
  const { t } = useT()
  const { data, update } = useData()
  const c = t.claude
  const [typed, setTyped] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [advice, setAdvice] = useState<{ from: 'Claude' | 'GPT'; advice: Advice } | null>(null)
  const [message, setMessage] = useState('')
  const [made, setMade] = useState<{ before: Data; after: Data } | null>(null)

  const read = (text: string) => {
    const parsed = parseAdvice(text)
    if (!parsed.ok) return setProblem(c.bad[parsed.reason])
    setTyped(null); setProblem(''); setAdvice({ from: 'Claude', advice: parsed.advice })
  }
  const forget = () => { setMessage(''); setMade(null) }
  const open = async () => {
    forget(); setProblem(''); setTyped('')
    // One tap is enough where the phone lets the app read what was copied; otherwise the field is there.
    const copied = await Promise.resolve().then(() => navigator.clipboard.readText()).catch(() => '')
    if (parseAdvice(copied).ok) read(copied)
  }

  if (advice) return <>{children}<Changes {...advice} onCancel={() => setAdvice(null)} onApplied={(before, after) => {
    setAdvice(null); setMade({ before, after }); setMessage(c.applied)
  }} /></>

  // Only while nothing else has touched the same things since.
  const undoable = made && data.plan === made.after.plan && data.targets === made.after.targets && data.draft === made.after.draft
  const undo = ({ plan, targets, draft, notices, easierNext, undo: finished }: Data) => {
    update(d => ({ ...d, plan, targets, draft, notices, easierNext, undo: finished }))
    setMade(null); setMessage(c.undone)
  }
  return <>
    {gptKey && <AskGpt apiKey={gptKey} summary={summary} onAsk={forget} onAdvice={x => { setTyped(null); setAdvice({ from: 'GPT', advice: x }) }} />}
    {children}
    {byHand && (typed === null ? <button type="button" className="choice wide" onClick={() => void open()}>{c.paste}</button> : <>
      <label>{c.answer}<textarea className="copy-text" rows={6} value={typed} onChange={e => { setTyped(e.target.value); setProblem('') }} /></label>
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="two">
        <button type="button" className="choice" onClick={() => { setTyped(null); setProblem('') }}>{t.cancel}</button>
        <button type="button" className="choice" disabled={!typed.trim()} onClick={() => read(typed)}>{c.check}</button>
      </div>
    </>)}
    {message && <p className="ok" role="status">{message}</p>}
    {undoable && <button type="button" className="quiet" onClick={() => undo(made.before)}>{c.undo}</button>}
  </>
}

function Changes({ from, advice, onCancel, onApplied }: { from: string; advice: Advice; onCancel(): void; onApplied(before: Data, after: Data): void }) {
  const { t, ex } = useT()
  const { data, update } = useData()
  const date = useToday()
  const dose = useDose()
  const [skip, setSkip] = useState<ReadonlySet<number | 'easier'>>(new Set())
  const c = t.claude
  const { rows, easier, data: next } = review(data, advice, date, skip)
  const busy = inProgress(data, date)
  const possible = easier || rows.some(r => 'after' in r)

  const flip = (key: number | 'easier') => setSkip(old => new Set(old.has(key) ? [...old].filter(x => x !== key) : [...old, key]))
  const tick = (key: number | 'easier') => <input type="checkbox" checked={!skip.has(key)} onChange={() => flip(key)} />
  const show = ({ id, sets, reps, value }: Numbers) => dose(id, sets, reps, value)
  const name = (id: string) => (ex(id) as { name: string } | undefined)?.name ?? id
  const themes: Partial<Record<string, string>> = t.theme
  const about = (r: Row) => {
    const { day, exercise, swapFor, why } = r.change
    return <span>
      <b>{swapFor && swapFor !== exercise ? c.swap(name(exercise), name(swapFor)) : name(exercise)}</b>
      <small className="muted">{themes[day as Theme] ?? day}</small>
      {'after' in r ? <span>{show(r.before)} → {show(r.after)}</span> : <span>{c.problem[r.problem]}</span>}
      {'also' in r && r.also.length > 0 && <small>{c.also(r.also.map(x => t.theme[x]).join(', '))}</small>}
      {why && <small className="muted">{why}</small>}
    </span>
  }
  const apply = () => {
    let before = data, after = data
    update(d => {
      before = d
      after = inProgress(d, date) ? d : review(d, advice, date, skip).data
      return after
    })
    if (after !== before) onApplied(before, after)
  }
  return <section aria-label={c.title(from)}>
    <h2>{c.title(from)}</h2>
    {advice.note && <p>{advice.note}</p>}
    {outdated(data, advice) && <p className="tip">{c.outdated}</p>}
    {possible && <p className="muted">{c.text}</p>}
    {!rows.length && !easier && <p>{c.nothing(from)}</p>}
    <ul className="advice">
      {easier && <li><label>{tick('easier')}<b>{c.easier}</b></label></li>}
      {rows.map((r, i) => <li key={i}>{'after' in r ? <label>{tick(i)}{about(r)}</label> : <div className="refused">{about(r)}</div>}</li>)}
    </ul>
    {busy && possible && <p className="tip">{c.busy}</p>}
    {possible && <button type="button" className="main" disabled={busy || next === data} onClick={apply}>{c.apply}</button>}
    <button type="button" className="quiet" onClick={onCancel}>{possible ? t.cancel : t.close}</button>
  </section>
}
