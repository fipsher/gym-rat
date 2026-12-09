import { useState } from 'react'
import { CARRY_SECONDS, isHelp, isLoaded, parseWeight, stepDown, stepUp } from '../core/dose'
import type { DraftItem, Feedback } from '../core/types'
import type { Item } from '../core/workout'
import { useT } from '../i18n'
import { Heading, leaveField } from './common'
import { Demo } from './Demo'
import { MuscleMap } from './MuscleMap'
import { Timer, wakeAudio } from './Timer'
import { Video } from './Video'

const FEEDBACK: Feedback[] = ['easy', 'good', 'hard']

export function ExercisePage({ item, onEdit, onSwap, onBack }: { item: Item; onEdit(p: Partial<DraftItem>): void; onSwap(): void; onBack(): void }) {
  const { t, ex: text, num, plural } = useT()
  const { ex, value } = item
  const { name, tips, why } = text(ex.id)
  const loaded = isLoaded(ex)
  const counted = item.reps || (ex.kind === 'W' ? value : 0)
  const muscles = t.musclesLine(ex.primary.map(m => t.muscle[m]).join(', '), ex.secondary.map(m => t.muscle[m]).join(', '))
  const unit = loaded ? t.kg : ex.kind === 'W' ? t.repsShort : t.secondsShort
  const note = isHelp(ex) ? t.exercise.help : ex.kind !== 'D' ? t.exercise.tapToChange : ex.oneDumbbell ? t.exercise.oneDumbbell : t.exercise.inEachHand

  const [timing, setTiming] = useState(false)
  const set = (v: number) => onEdit({ value: v })
  const commit = (input: HTMLInputElement) => {
    const typed = parseWeight(input.value, value)
    const v = loaded ? typed : Math.round(typed)
    if (v === value || (v === 0 && !isHelp(ex))) input.value = num(value)
    else set(v)
  }

  return <>
    <div className="bar">
      <button type="button" className="back" onClick={() => { leaveField(); onBack() }}>‹ {t.exercise.toList}</button>
      <button type="button" className="back" onClick={() => { leaveField(); onSwap() }}>{t.exercise.swap}</button>
    </div>
    <Heading>{name}</Heading>
    <p className="muted">{muscles[0].toUpperCase() + muscles.slice(1)}</p>
    <Demo id={ex.id} />
    {item.warmUp.length > 0 && <div className="box">
      <h2 id="warm">{t.exercise.warmUp}</h2>
      <ul className="warm" aria-labelledby="warm">{item.warmUp.map(w =>
        <li key={w.weight}><span>{w.reps} {plural('reps', w.reps)}</span><b>{num(w.weight)} {t.kg}</b></li>)}</ul>
    </div>}
    <div className="box">
      <h2>{item.warmUp.length > 0 ? t.exercise.thenDo : t.exercise.do}</h2>
      <div className="numbers">
        <span><b>{item.sets}</b>{plural('sets', item.sets)}</span><i>×</i>
        <span><b>{num(counted || (loaded ? CARRY_SECONDS : value))}</b>{plural(counted ? 'reps' : 'seconds', counted || (loaded ? CARRY_SECONDS : value))}{ex.eachSide && `, ${t.exercise.each}`}</span>
      </div>
      <div className="weight">
        <button type="button" aria-label={t.exercise.less} onClick={() => set(stepDown(ex, value))}>−</button>
        <div>
          <span className="typed"><input key={value} inputMode="decimal" autoComplete="off" defaultValue={num(value)} size={Math.max(2, num(value).length)}
            aria-label={loaded ? t.exercise.weightField : ex.kind === 'W' ? t.exercise.repsField : t.exercise.secondsField}
            onFocus={e => e.target.select()} onBlur={e => commit(e.target)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /> {unit}</span>
          <span className="muted">{note}</span>
        </div>
        <button type="button" aria-label={t.exercise.more} onClick={() => set(stepUp(ex, value))}>+</button>
      </div>
    </div>
    {!counted && <button type="button" className="choice wide" onClick={() => { leaveField(); wakeAudio(); setTiming(true) }}>{t.timer.open(num(loaded ? CARRY_SECONDS : value))}</button>}
    {timing && <Timer seconds={loaded ? CARRY_SECONDS : value} title={name} autoStart onClose={() => setTiming(false)} />}
    <div className={`box ${item.learning ? 'learning' : ''}`}>
      <h2>{t.exercise.howWasIt} <span className="muted">{item.learning ? `${t.exercise.optional}. ${t.exercise.learning}` : t.exercise.optional}</span></h2>
      <div className="feedback">{FEEDBACK.map(f =>
        <button key={f} type="button" aria-pressed={item.feedback === f} onClick={() => onEdit({ feedback: item.feedback === f ? undefined : f })}>{t.feedback[f]}</button>)}</div>
    </div>
    <button type="button" className="main" onClick={() => { leaveField(); onEdit({ done: true }); onBack() }}>{t.exercise.done}</button>
    <div className="box"><h2>{t.exercise.howTo}</h2><ul className="list">{tips.map(x => <li key={x}>{x}</li>)}</ul></div>
    <div className="box"><h2>{t.exercise.why}</h2><p>{why}</p></div>
    <Video id={ex.id} />
    <MuscleMap ex={ex} />
  </>
}
