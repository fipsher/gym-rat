import { useRef, useState } from 'react'
import { CARRY_SECONDS, isHelp, isLoaded, parseWeight, stepDown, stepUp } from '../core/dose'
import type { DraftItem, Exercise, WorkSet } from '../core/types'
import type { Item } from '../core/view'
import { useT } from '../i18n'

type Props = {
  item: Pick<Item, 'ex' | 'value' | 'work' | 'warmWeights' | 'warmUp' | 'reps' | 'low' | 'high'>
  /** Sets of a saved workout: only their numbers can change. */ saved?: boolean
  onStep?(step?: number): void; onEdit(p: Partial<DraftItem>): void
}

function WeightCell({ ex, value, name, change }: { ex: Exercise; value: number; name: string; change(n: number): void }) {
  const { t, num } = useT()
  const input = useRef<HTMLInputElement>(null)
  const read = () => {
    const n = parseWeight(input.current!.value, value)
    return n === 0 && !isHelp(ex) ? value : n
  }
  const commit = (n: number) => {
    input.current!.value = num(n)
    if (n !== value) change(n)
  }
  return <td className="load-cell">
    <input key={ex.step ?? 'auto'} ref={input} inputMode="decimal" autoComplete="off" defaultValue={num(value)}
      aria-label={name + ' · ' + t.exercise.weightField} onFocus={e => e.target.select()}
      onBlur={() => commit(read())} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
    <div className="load-buttons">
      <button type="button" aria-label={name + ' · ' + t.exercise.less} onMouseDown={e => e.preventDefault()} onClick={() => commit(stepDown(ex, read()))}>−</button>
      <button type="button" aria-label={name + ' · ' + t.exercise.more} onMouseDown={e => e.preventDefault()} onClick={() => commit(stepUp(ex, read()))}>+</button>
    </div>
  </td>
}

const increments = [0.5, 1, 1.25, 2, 2.5, 5, 10]

function StepPicker({ step, onStep }: { step?: number; onStep: NonNullable<Props['onStep']> }) {
  const { t, num } = useT()
  const label = t.exercise
  const [custom, setCustom] = useState(false)
  const options = step && !increments.includes(step) ? [...increments, step] : increments
  return <div className="step-field">
    <span>{label.step}</span>
    {custom ? <input autoFocus aria-label={label.step} inputMode="decimal" placeholder={num(4.5)}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      onBlur={e => {
        const n = +parseWeight(e.target.value, 0).toFixed(2)
        if (n > 0 && n <= 100) onStep(n)
        setCustom(false)
      }} /> :
      <select aria-label={label.step} value={step ?? ''} onChange={e => {
        const v = e.target.value
        if (v === 'custom') setCustom(true)
        else onStep(v ? Number(v) : undefined)
      }}>
        <option value="">{label.auto}</option>
        {options.map(n => <option key={n} value={n}>{num(n)} {t.kg}</option>)}
        <option value="custom">{label.custom}…</option>
      </select>}
  </div>
}

/** "Target 3 × 6–8 reps, each side", and how to read the weight. */
export function useTarget({ ex, value, work, reps, low, high }: Pick<Item, 'ex' | 'value' | 'work' | 'reps' | 'low' | 'high'>) {
  const { t, num, plural } = useT()
  const label = t.exercise
  const amount = reps || (isLoaded(ex) ? CARRY_SECONDS : value)
  const range = high > low ? num(low) + '–' + num(high) : num(amount)
  const unit = plural(reps > 0 || ex.kind === 'W' ? 'reps' : 'seconds', amount)
  return {
    target: `${label.target} ${work.length} × ${range} ${unit}${ex.eachSide ? ', ' + label.each : ''}`,
    note: isHelp(ex) ? label.help : ex.kind !== 'D' ? '' : ex.oneDumbbell ? label.oneDumbbell : label.inEachHand,
  }
}

export function SetTable({ item, saved, onStep, onEdit }: Props) {
  const { t, num, plural } = useT()
  const label = t.exercise
  const { ex, value, work, warmWeights, warmUp } = item
  const loaded = isLoaded(ex)
  const counted = item.reps > 0 || ex.kind === 'W'
  const field = counted ? label.repsField : label.secondsField
  const { target, note } = useTarget(item)
  const update = (i: number, patch: Partial<WorkSet>) =>
    onEdit({ work: work.map((s, j) => i === j ? { ...s, ...patch } : s) })
  const last = work[work.length - 1]
  return <>
    {!saved && <div className="set-summary">
      <span>{target}</span>
      <b>{work.filter(s => s.done).length} {label.of} {work.length} {plural('sets', work.length)}</b>
    </div>}
    {note && <p className="muted">{note}</p>}
    <div className="set-card">
      <table className={saved ? 'set-table saved' : 'set-table'} aria-label={label.set}>
        <thead><tr><th>{label.set}</th>{loaded && <th>{t.kg}</th>}<th>{counted ? t.repsShort : t.secondsShort}</th>{!saved && <th>{label.checked}</th>}</tr></thead>
        <tbody>
          {warmUp.map((w, i) => <tr key={w.weight} className="warm">
            <th scope="row">{label.warm} {i + 1}</th><td>{num(w.weight)}</td><td>{num(w.reps)}</td>
            <td><label><input type="checkbox" aria-label={label.warm + ' ' + (i + 1)} checked={warmWeights.includes(w.weight)}
              onChange={e => {
                const checked = e.target.checked ? [...warmWeights, w.weight] : warmWeights.filter(x => x !== w.weight)
                onEdit({ warmWeights: checked, warmPlan: checked.length ? warmUp : undefined })
              }} /></label></td>
          </tr>)}
        </tbody>
        <tbody>{work.map((s, i) => {
          const name = label.set + ' ' + (i + 1)
          return <tr key={i} className={s.done ? 'checked' : ''}>
            <th scope="row">{i + 1}</th>
            {loaded && <WeightCell ex={ex} value={s.weight ?? value} name={name} change={weight => update(i, { weight })} />}
            <td><input key={s.amount} aria-label={name + ' · ' + field} inputMode="numeric" defaultValue={s.amount}
              onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
              onBlur={e => {
                const amount = Number(e.target.value)
                if (Number.isInteger(amount) && amount > 0 && amount <= 999) update(i, { amount })
                else e.target.value = String(s.amount)
              }} /></td>
            {!saved && <td><label><input type="checkbox" aria-label={name} checked={s.done}
              onChange={e => update(i, { done: e.target.checked, ...(loaded && { weight: s.weight ?? value }) })} /></label></td>}
          </tr>
        })}</tbody>
      </table>
      {!saved && <div className="set-actions">
        <button type="button" disabled={work.length >= 20}
          onClick={() => onEdit({ work: [...work, { ...last, done: false }] })}>＋ {label.addSet}</button>
        <button type="button" disabled={work.length === 1 || last.done} aria-label={label.removeSet}
          onClick={() => onEdit({ work: work.slice(0, -1) })}>− {label.remove}</button>
      </div>}
      {loaded && onStep && <StepPicker step={ex.step} onStep={onStep} />}
    </div>
  </>
}
