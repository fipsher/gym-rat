import { useEffect, useRef, useState } from 'react'
import type { Advice } from '../core/advice'
import type { GptError } from '../core/gpt'
import { askGpt, useGpt } from '../gpt'
import { useT } from '../i18n'
import { Heading } from './common'

/** Sends the summary on a tap and hands over the advice that comes back. */
export function AskGpt({ apiKey, summary, onAsk, onAdvice }: { apiKey: string; summary: (() => string) | null; onAsk(): void; onAdvice(a: Advice): void }) {
  const { t } = useT()
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState<GptError | null>(null)
  const wait = useRef<AbortController | null>(null)
  useEffect(() => () => { wait.current?.abort(); wait.current = null }, [])

  const stop = () => { wait.current?.abort(); wait.current = null; setAsking(false) }
  const ask = async (prompt: string) => {
    const mine = wait.current = new AbortController()
    onAsk(); setFailed(null); setAsking(true)
    const answer = await askGpt(apiKey, prompt, mine)
    if (wait.current !== mine) return // cancelled, or the screen is gone
    wait.current = null
    setAsking(false)
    if (typeof answer === 'string') setFailed(answer)
    else onAdvice(answer)
  }
  if (asking) return <>
    <p role="status">{t.gpt.asking}</p>
    <button type="button" className="choice wide" onClick={stop}>{t.cancel}</button>
  </>
  return <>
    <button type="button" className="main" disabled={!summary} onClick={() => void ask(summary!())}>{t.gpt.ask}</button>
    {failed && <p className="error" role="alert">{t.gpt.error[failed]}</p>}
  </>
}

export function GptSetup() {
  const { t } = useT()
  const { key, connect, disconnect } = useGpt()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<GptError | null>(null)
  const [pasting, setPasting] = useState(false)
  const g = t.gpt

  const submit = async () => {
    if (!typed.trim()) return
    setBusy(true)
    const e = await connect(typed)
    setBusy(false)
    setFailed(e)
    if (!e) { setTyped(''); setPasting(false) }
  }
  const form = <>
    <p className="muted">{g.cost}</p>
    <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">{g.link}</a>
    <label className="field"><span>{g.field}</span>
      <input type="password" value={typed} autoComplete="off" onChange={e => { setTyped(e.target.value); setFailed(null) }} />
    </label>
    <button type="button" className="main" disabled={busy} onClick={() => void submit()}>{busy ? g.connecting : g.connect}</button>
    <p className="muted">{g.note}</p>
  </>
  return <>
    <Heading>{g.title}</Heading>
    <div className="box service">
      <p>{g.intro}</p>
      {failed && <div className="error" role="alert"><p>{g.error[failed]}</p></div>}
      {!key ? form : <>
        <p role="status">{g.connected}</p>
        {pasting ? form : <button type="button" className="choice wide" onClick={() => setPasting(true)}>{g.newKey}</button>}
        <button type="button" className="choice wide" disabled={busy /* the new key would be saved after this */} onClick={() => { if (confirm(g.confirmDisconnect)) { disconnect(); setPasting(false); setFailed(null) } }}>{g.disconnect}</button>
      </>}
    </div>
  </>
}
