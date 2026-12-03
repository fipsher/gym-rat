import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { leaveField } from './common'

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
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    waiting.postMessage({ type: 'SKIP_WAITING' })
  }
  return <div className="tip update" role="status">
    <p>{t.update.ready}</p>
    <button type="button" className="choice wide" onClick={update}>{t.update.now}</button>
  </div>
}
