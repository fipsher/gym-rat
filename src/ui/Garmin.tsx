import { useState } from 'react'
import { today } from '../core/dates'
import { useT } from '../i18n'
import { useGarmin, type GarminError } from '../garmin'
import { Heading } from './common'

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
    <div className="box garmin">
      <p>{g.intro}</p>
      <p className="muted">{g.hrv}</p>
      {shown && <div className="error" role="alert"><p>{g[shown]}</p></div>}
      {!store ? form : <>
        <p className="ok">{g.connected(store.fetched ? date(today(new Date(store.fetched)), 'day') : '–')}</p>
        {pasting ? form : <button type="button" className="choice wide" onClick={() => setPasting(true)}>{g.newKey}</button>}
        <button type="button" className="choice wide" onClick={() => { if (confirm(g.confirmDisconnect)) { disconnect(); setPasting(false); setFailed(null) } }}>{g.disconnect}</button>
      </>}
    </div>
  </>
}
