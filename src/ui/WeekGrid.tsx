import { ACTIVITIES } from '../core/data'
import { weekHints } from '../core/schedule'
import type { Activity, WeekDays } from '../core/types'
import { useT } from '../i18n'

export function WeekGrid({ days, onChange }: { days: WeekDays; onChange(d: WeekDays): void }) {
  const { t, weekdays } = useT()
  const toggle = (a: Activity, i: number) =>
    onChange({ ...days, [a]: days[a].includes(i) ? days[a].filter(x => x !== i) : [...days[a], i].sort() })
  return <>
    {ACTIVITIES.map(a => <div className="box" key={a}>
      <h2>{t.activity[a]}</h2>
      <div className="week">{weekdays.map((name, i) =>
        <button key={i} type="button" className={`day-${a}`} aria-label={`${t.activity[a]} ${name}`} aria-pressed={days[a].includes(i)} onClick={() => toggle(a, i)}>{name}</button>)}</div>
    </div>)}
    <div role="status">{weekHints(days).map(h => <p className="tip" key={h}>{t.setup.hint[h]}</p>)}</div>
  </>
}
