import { useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import type { Exercise } from '../core/types'
import type { Item } from '../core/view'
import { useT } from '../i18n'
import { Heading, useDose } from './common'
import { Demo } from './Demo'
import { MuscleMap } from './MuscleMap'
import { useTarget } from './SetTable'
import { Video } from './Video'

/** Name, muscles and animation: the top of every exercise page. */
export function ExerciseIntro({ ex }: { ex: Exercise }) {
  const { t, ex: text } = useT()
  const muscles = t.musclesLine(ex.primary.map(m => t.muscle[m]).join(', '), ex.secondary.map(m => t.muscle[m]).join(', '))
  return <>
    <Heading>{text(ex.id).name}</Heading>
    <p className="muted">{muscles[0].toUpperCase() + muscles.slice(1)}</p>
    <Demo id={ex.id} />
  </>
}

/** How to do it and why, the video and the muscle map. */
export function ExerciseGuide({ ex }: { ex: Exercise }) {
  const { t, ex: text } = useT()
  const { tips, why } = text(ex.id)
  return <>
    <div className="box"><h2>{t.exercise.howTo}</h2><ul className="list">{tips.map(x => <li key={x}>{x}</li>)}</ul></div>
    <div className="box"><h2>{t.exercise.why}</h2><p>{why}</p></div>
    <Video id={ex.id} />
    <MuscleMap ex={ex} />
  </>
}

/**
 * Full-screen, read-only page of an exercise in a coming workout. It lies over the list, which keeps its place,
 * and outside it, so the styles of a surrounding box do not reach it.
 */
export function ExerciseDetails({ item, onBack }: { item: Item; onBack(): void }) {
  const { t, ex: text, num } = useT()
  const dose = useDose()
  const { target, note } = useTarget(item)
  const { ex, work, warmUp } = item
  // The app behind the page takes no focus, so a key press cannot reach a covered button.
  useLayoutEffect(() => {
    const app = document.getElementById('root')
    app?.setAttribute('inert', '')
    return () => app?.removeAttribute('inert')
  }, [])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [onBack])
  return createPortal(<div className="details-screen" role="dialog" aria-modal="true" aria-label={text(ex.id).name}>
    <div className="bar"><button type="button" className="back" onClick={onBack}>‹ {t.exercise.toList}</button></div>
    <ExerciseIntro ex={ex} />
    <div className="box">
      <h2>{dose(ex.id, item.sets, item.reps, item.value, work.map(s => s.amount), work.map(s => s.weight ?? item.value))}</h2>
      <p className="muted">{target}</p>
      {note && <p className="muted">{note}</p>}
      {warmUp.length > 0 && <p className="muted">{t.exercise.warm}: {warmUp.map(w => `${num(w.weight)} ${t.kg} × ${num(w.reps)}`).join(' · ')}</p>}
    </div>
    <ExerciseGuide ex={ex} />
  </div>, document.body)
}
