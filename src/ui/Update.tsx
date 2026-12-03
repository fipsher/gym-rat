import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { useData } from '../store'
import { leaveField } from './common'

/** Switches to a downloaded version and reloads. */
function start(worker: ServiceWorker) {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  worker.postMessage({ type: 'SKIP_WAITING' })
}

/** Offers a new version once it is downloaded. Without a tap it waits for a full restart, as before. */
export function Update() {
  const { t } = useT()
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)

  useEffect(() => {
    const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined
    if (!sw) return
    let reg: ServiceWorkerRegistration | undefined
    const look = () => setWaiting((sw.controller && reg?.waiting) || null) // no controller: first install, not an update
    const follow = () => reg?.installing?.addEventListener('statechange', look)
    const check = () => { if (document.visibilityState === 'visible') reg?.update().catch(() => {}) } // offline: next time
    let gone = false
    void sw.ready.then(r => {
      if (gone) return
      reg = r
      r.addEventListener('updatefound', follow)
      follow(); look(); check()
    })
    document.addEventListener('visibilitychange', check)
    return () => { gone = true; reg?.removeEventListener('updatefound', follow); document.removeEventListener('visibilitychange', check) }
  }, [])

  if (!waiting) return null
  const update = () => {
    leaveField()
    start(waiting)
  }
  return <div className="tip update" role="status">
    <p>{t.update.ready}</p>
    <button type="button" className="choice wide" onClick={update}>{t.update.now}</button>
  </div>
}

/** Always in Me: gets the newest version if there is one, then reloads. */
export function Refresh() {
  const { t } = useT()
  const { saveFailed } = useData()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const here = useRef(false)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  const refresh = async () => {
    setState('busy')
    try {
      const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined
      const reg = await sw?.getRegistration()
      await reg?.update()
      const worker = reg?.installing
      if (worker) await new Promise<void>((done, fail) => {
        const look = () => { if (worker.state === 'redundant') fail(new Error('download failed')); else if (worker.state !== 'installing') done() }
        worker.addEventListener('statechange', look)
        look()
      })
      if (!here.current) return // a reload now could lose text typed on another page
      if (sw?.controller && reg?.waiting) start(reg.waiting)
      else location.reload()
    } catch {
      setState('failed')
    }
  }
  return <div className="box">
    <h2>{t.update.title}</h2>
    <p className="muted">{t.update.text}</p>
    <button type="button" className="choice wide" disabled={saveFailed || state === 'busy'} onClick={() => void refresh()}>{state === 'busy' ? t.update.checking : t.update.refresh}</button>
    <div role="status">{state === 'failed' && <p>{t.update.failed}</p>}</div>
  </div>
}
