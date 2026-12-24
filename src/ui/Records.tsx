import { useMemo } from 'react'
import { byId } from '../core/catalogue'
import { isHelp } from '../core/dose'
import { recordsFor, type Performance } from '../core/records'
import type { Session } from '../core/types'
import { useT } from '../i18n'

function usePerformance() {
  const { t, num, plural } = useT()
  return (id: string, { kg, amount }: Performance) => {
    const ex = byId[id]
    const timed = ex.kind === 'H' || id === 'farmer-carry'
    const unit = isHelp(ex) ? t.records.help : ex.kind === 'D' && !ex.oneDumbbell ? t.exercise.inEachHand : ''
    const load = kg === undefined ? '' : [num(kg), t.kg, unit].filter(Boolean).join(' ')
    const count = amount === undefined ? '' : num(amount) + ' ' + (timed ? t.secondsShort : plural('reps', amount))
    return [load, count].filter(Boolean).join(' × ') + (ex.eachSide ? ', ' + t.exercise.each : '')
  }
}

export function NewRecords({ sessions }: { sessions: Session[] }) {
  const { t: { records }, ex } = useT()
  const show = usePerformance()
  const highlights = useMemo(() => recordsFor(sessions).highlights.at(-1), [sessions])
  if (!highlights?.length) return null
  return <section className="box records new-records">
    <h2>{highlights.length === 1 ? records.single : records.multiple}</h2>
    {highlights.map(({ id, kind, current, previous }) => <div className="record" key={id}>
      <b>{ex(id).name}</b> · {records[kind]}
      <p><strong>{show(id, current)}</strong></p>
      <p className="muted">{records.previous} · {show(id, previous)}</p>
    </div>)}
  </section>
}

export function PersonalRecords({ sessions }: { sessions: Session[] }) {
  const { t, ex, date } = useT()
  const show = usePerformance()
  const bests = useMemo(() => recordsFor(sessions).bests, [sessions])
  if (!bests.length) return null
  const result = (id: string, set: Performance) => <span className="record-result">
    <span>{show(id, set)}</span>
    <time className="muted" dateTime={set.date}>{date(set.date, 'record')}</time>
  </span>
  return <details className="box records">
    <summary><b>{t.records.title}</b></summary>
    {bests.map(({ id, best, loads }) => {
      const row = <><b>{ex(id).name}</b>{result(id, best)}</>
      const other = loads.filter(set => set !== best)
      return other.length ? <details key={id} className="record">
        <summary>{row}</summary>
        {other.map(set => <div key={set.kg}>{result(id, set)}</div>)}
      </details> : <div key={id} className="record">{row}</div>
    })}
  </details>
}
