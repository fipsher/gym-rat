import { useState } from 'react'
import { SetTable } from './SetTable'
import type { DraftItem, Feedback } from '../core/types'
import type { Item } from '../core/workout'
import { useT } from '../i18n'
import { Heading, leaveField } from './common'
import { Demo } from './Demo'
import { MuscleMap } from './MuscleMap'
import { Timer, wakeAudio } from './Timer'
import { Video } from './Video'

const FEEDBACK: Feedback[] = ['easy', 'good', 'hard', 'failed', 'pain']

export function ExercisePage({ item, onEdit, onSwap, onBack, onStep }: { item: Item; onStep(step?: number): void; onEdit(p: Partial<DraftItem>): void; onSwap(): void; onBack(): void }) {
  const { t, ex: text, num } = useT()
  const { ex, value } = item
  const { name, tips, why } = text(ex.id)
  const counted = item.reps || (ex.kind === 'W' ? value : 0)
  const muscles = t.musclesLine(ex.primary.map(m => t.muscle[m]).join(', '), ex.secondary.map(m => t.muscle[m]).join(', '))
  const [timing, setTiming] = useState(false)
  const { work } = item
  const label = t.exercise
  const partial = !item.done && work.some(s => s.done)
  const warmOnly = item.warmWeights.length > 0 && !work.some(s => s.done)
  const backOnly = warmOnly || item.feedback === 'pain' || item.feedback === 'failed'
  const duration = work.find(s => !s.done)?.amount ?? work[0].amount
  return <>
    <div className="bar">
      <button type="button" className="back" onClick={() => { leaveField(); onBack() }}>‹ {t.exercise.toList}</button>
      <button type="button" className="back" onClick={() => { leaveField(); onSwap() }}>{t.exercise.swap}</button>
    </div>
    <Heading>{name}</Heading>
    <p className="muted">{muscles[0].toUpperCase() + muscles.slice(1)}</p>
    <Demo id={ex.id} />
    <SetTable item={item} onStep={onStep} onEdit={onEdit} />
    {!counted && <button type="button" className="choice wide" onClick={() => { leaveField(); wakeAudio(); setTiming(true) }}>{t.timer.open(num(duration))}</button>}
    {timing && <Timer seconds={duration} title={name} autoStart onClose={() => setTiming(false)} />}
    <div className={`box ${item.learning ? 'learning' : ''}`}>
      <h2>{t.exercise.howWasIt} <span className="muted">{item.learning ? `${t.exercise.optional}. ${t.exercise.learning}` : t.exercise.optional}</span></h2>
      <p className="muted">{label.effort}</p>
      <div className="feedback">{FEEDBACK.map(f =>
        <button key={f} type="button" aria-pressed={item.feedback === f} onClick={() => onEdit({ feedback: item.feedback === f ? undefined : f })}>{t.feedback[f]}</button>)}</div>
      {item.feedback === 'pain' && <p className="error">{label.pain}</p>}
    </div>
    <button type="button" className="main" onClick={() => {
      leaveField()
      if (!partial && !backOnly) onEdit({ done: true })
      onBack()
    }}>{partial ? label.saveChecked : backOnly ? label.toList : label.done}</button>
    <div className="box"><h2>{t.exercise.howTo}</h2><ul className="list">{tips.map(x => <li key={x}>{x}</li>)}</ul></div>
    <div className="box"><h2>{t.exercise.why}</h2><p>{why}</p></div>
    <Video id={ex.id} />
    <MuscleMap ex={ex} />
  </>
}
