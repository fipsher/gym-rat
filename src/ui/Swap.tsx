import { useState } from 'react'
import { useT } from '../i18n'
import { Choice, Heading } from './common'
import { Demo } from './Demo'

export function Swap({ name, options, onPick, onBack }: { name: string; options: string[]; onPick(id: string, forGood: boolean): void; onBack(): void }) {
  const { t, ex } = useT()
  const [forGood, setForGood] = useState(false)
  return <>
    <button type="button" className="back" onClick={onBack}>‹ {t.back}</button>
    <Heading>{t.swap.title(name)}</Heading>
    <p className="muted">{t.swap.text}</p>
    <div className="two">
      <Choice on={!forGood} onClick={() => setForGood(false)}>{t.swap.justToday}</Choice>
      <Choice on={forGood} onClick={() => setForGood(true)}>{t.swap.fromNowOn}</Choice>
    </div>
    {options.length === 0 && <p className="tip">{t.swap.none}</p>}
    {options.map(id => <div className="exercise" key={id}>
      <button type="button" className="open" onClick={() => onPick(id, forGood)}><Demo id={id} still /><span className="grow"><b>{ex(id).name}</b><small className="muted">{ex(id).why}</small></span></button>
    </div>)}
  </>
}
