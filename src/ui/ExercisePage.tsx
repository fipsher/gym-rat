import { useState } from 'react'
import { SetTable } from './SetTable'
import type { DraftItem, Feedback } from '../core/types'
import type { Item } from '../core/view'
import { useT } from '../i18n'
import { leaveField } from './common'
import { ExerciseGuide, ExerciseIntro } from './ExerciseDetails'
import { Timer, wakeAudio } from './Timer'

const FEEDBACK: Feedback[] = ['easy', 'good', 'hard', 'failed', 'pain']

export function ExercisePage({ item, onEdit, onSwap, onRemove, onBack, onStep }: { item: Item; onStep(step?: number): void; onEdit(p: Partial<DraftItem>): void; onSwap(): void; /** Only for an added exercise. */ onRemove?(): void; onBack(): void }) {
  const { t, ex: text, num } = useT()
  const { ex, value } = item
  const counted = item.reps || (ex.kind === 'W' ? value : 0)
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
    <ExerciseIntro ex={ex} />
    <SetTable item={item} onStep={onStep} onEdit={onEdit} />
    {!counted && <button type="button" className="choice wide" onClick={() => { leaveField(); wakeAudio(); setTiming(true) }}>{t.timer.open(num(duration))}</button>}
    {timing && <Timer seconds={duration} title={text(ex.id).name} autoStart onClose={() => setTiming(false)} />}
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
    {onRemove && <button type="button" className="quiet" onClick={onRemove}>{t.extra.remove}</button>}
    <ExerciseGuide ex={ex} />
  </>
}
