import { useState } from 'react'
import { current, editItem } from '../core/draft'
import { addExtra, extraChoices, removeExtra } from '../core/extra'
import { historyOnly, loggedOn } from '../core/past'
import { swapChoices, swapToday } from '../core/swap'
import type { Data } from '../core/types'
import { todaysWorkout } from '../core/view'
import { useT } from '../i18n'
import { useData } from '../store'
import { AddExercise } from './AddExercise'
import { Heading, leaveOnPress } from './common'
import { Row } from './Exercises'
import { SetTable } from './SetTable'
import { Swap } from './Swap'

/** What was done in a past workout, or is missing from a saved one. Nothing is stored before Save. */
export function PastEditor({ initial, date, onCancel, onSave }: {
  initial: Data; date: string; onCancel(): void; onSave(edited: Data): void
}) {
  const { t, ex, date: format, dayName } = useT()
  const { data } = useData()
  const [edited, setEdited] = useState(initial)
  const [open, setOpen] = useState<number | null>(null)
  const [swapping, setSwapping] = useState(false)
  const [adding, setAdding] = useState(false)
  const { items, day, grip } = todaysWorkout(edited, date)
  const selected = items.some(i => i.work.some(s => s.done))
  const item = items.find(i => i.index === open)
  if (item && swapping) return <main className="page" key="swap">
    <Swap once name={ex(item.ex.id).name} {...swapChoices(edited, item.index, date, loggedOn(data, date))} onBack={() => setSwapping(false)}
      onPick={id => { setEdited(d => swapToday(d, item.index, id, date)); setSwapping(false) }} />
  </main>
  // Whoever adds an exercise here has done it, so it comes ticked and open for the numbers.
  const add = (id: string) => {
    const index = current(edited, date).workout.length
    setEdited(d => editItem(addExtra(d, id, date), index, { done: true }, date))
    setOpen(index); setAdding(false)
  }
  if (adding) return <main className="page" key="add">
    <AddExercise choices={extraChoices(edited, date, loggedOn(data, date))} onPick={add} onBack={() => setAdding(false)} />
  </main>
  return <main className="page" key="past" onPointerDownCapture={leaveOnPress}>
    <button type="button" className="back" onClick={onCancel}><span aria-hidden>‹ </span>{t.cancel}</button>
    <Heading>{format(date, 'record')}</Heading>
    <h2>{dayName(day, grip)}</h2>
    <p>{t.calendar.review}</p>
    {historyOnly(data, date) && <p className="muted">{t.calendar.historyOnly}</p>}
    {items.length > 0 && <button type="button" className="quiet" disabled={items.every(i => i.done)}
      onClick={() => setEdited(d => items.reduce((next, i) => editItem(next, i.index, { done: true }, date), d))}>{t.calendar.allDone}</button>}
    {items.map(i => <div key={i.index}>
      <Row item={i} onOpen={() => setOpen(open === i.index ? null : i.index)}
        onTick={() => setEdited(d => editItem(d, i.index, { done: !i.done }, date))} />
      {open === i.index && <>
        <button type="button" className="quiet" onClick={() => setSwapping(true)}>{t.exercise.swap}</button>
        <SetTable item={i} onEdit={patch => setEdited(d => editItem(d, i.index, patch, date))} />
        {i.extra && <button type="button" className="quiet" onClick={() => { setOpen(null); setEdited(d => removeExtra(d, i.index, date)) }}>{t.extra.remove}</button>}
      </>}
    </div>)}
    <button type="button" className="choice wide" onClick={() => setAdding(true)}>{t.extra.add}</button>
    <button type="button" className="main" disabled={!selected} onClick={() => onSave(edited)}>{t.save}</button>
  </main>
}
