import { useState } from 'react'
import { videos } from '../content/videos'
import type { ExerciseId } from '../core/catalogue'
import { textFor, useT } from '../i18n'

export function Video({ id }: { id: string }) {
  const { t, ex } = useT()
  const [open, setOpen] = useState(false)
  const [offline, setOffline] = useState(false)
  const video = videos[id as ExerciseId]
  const start = () => { setOffline(!navigator.onLine); setOpen(navigator.onLine) }
  return <div className="box">
    <h2>{t.exercise.video}</h2>
    {video && !open && <button type="button" className="quiet" onClick={start}>▶ {t.exercise.watch}</button>}
    {offline && !open && <p role="alert">{t.exercise.offline}</p>}
    {video && open && <iframe className="video" title={ex(id).name} src={`https://www.youtube-nocookie.com/embed/${video}?playsinline=1&rel=0`}
      allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    <a className="quiet" target="_blank" rel="noreferrer"
      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`how to ${textFor('en', id).name}`)}`}>{t.exercise.search}</a>
  </div>
}
