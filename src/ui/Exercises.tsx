import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { dayMuscles, type Item } from '../core/view'
import { useT } from '../i18n'
import { useDose } from './common'
import { Demo } from './Demo'
import { ExerciseDetails } from './ExerciseDetails'

export function Row({ item, onOpen, onTick }: {
  item: Pick<Item, 'ex' | 'done' | 'work' | 'sets' | 'reps' | 'value'>; onOpen(): void; /** Missing for a saved workout. */ onTick?(): void
}) {
  const { t, ex } = useT()
  const dose = useDose()
  const { name } = ex(item.ex.id)
  return <div className={`exercise ${item.done ? 'done' : ''}`}>
    <button type="button" className="open" onClick={onOpen}>
      <Demo id={item.ex.id} still />
      <span className="grow"><b>{name}</b>
        {!item.done && item.work.some(s => s.done) && <small> · {item.work.filter(s => s.done).length}/{item.sets}</small>}<span className="dose">{dose(item.ex.id, item.sets, item.reps, item.value, item.work.map(s => s.amount), item.work.map(s => s.weight ?? item.value))}</span></span>
      <span className="arrow" aria-hidden>›</span>
    </button>
    {onTick && <button type="button" className="tick" aria-label={t.today.markDone(name)} aria-pressed={item.done} onClick={onTick}>{item.done && '✓'}</button>}
  </div>
}

/** What the day trains, in two short lines. */
export function DaySummary({ items }: { items: Item[] }) {
  const { t } = useT()
  const { mostly, also } = dayMuscles(items)
  const names = (muscles: typeof mostly) => muscles.map(m => t.muscle[m]).join(', ')
  return <>
    {mostly.length > 0 && <p className="muted">{t.today.mostly(names(mostly))}</p>}
    {also.length > 0 && <p className="muted">{t.today.also(names(also))}</p>}
  </>
}

/** The exercises of a saved workout, with what was done. */
export function Preview({ items }: { items: (Pick<Item, 'ex' | 'sets' | 'reps' | 'value'> & { amounts?: number[]; weights?: number[]; warmWeights?: number[] })[] }) {
  const { ex, t, num } = useT()
  const dose = useDose()
  return <ul className="box rows plain">{items.map(i =>
    <li key={i.ex.id}><span>{ex(i.ex.id).name}</span><b className="right">{dose(i.ex.id, i.sets, i.reps, i.value, i.amounts, i.weights)}
      {!!i.warmWeights?.length && <small className="muted"><br />{t.exercise.warm} · {i.warmWeights.map(num).join(' / ')} {t.kg}</small>}
    </b></li>)}</ul>
}

/** The exercises of a coming workout. A tap shows how one is performed; nothing can be filled in yet. */
export function UpcomingList({ items }: { items: Item[] }) {
  const [open, setOpen] = useState<number | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const at = items.findIndex(i => i.index === open)
  const close = () => {
    flushSync(() => setOpen(null)) // the list can take focus only once the page over it is gone
    list.current?.children[at]?.querySelector('button')?.focus({ preventScroll: true })
  }
  return <>
    <ul className="cards" ref={list}>{items.map(i => <li key={i.index}><Row item={i} onOpen={() => setOpen(i.index)} /></li>)}</ul>
    {at >= 0 && <ExerciseDetails item={items[at]} onBack={close} />}
  </>
}
