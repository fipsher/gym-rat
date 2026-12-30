import { useState } from 'react'
import { useT } from '../i18n'
import { Choice, Heading } from './common'
import { Demo } from './Demo'

export function PickRow({ id, onPick }: { id: string; onPick(): void }) {
  const { ex } = useT()
  return <div className="exercise">
    <button type="button" className="open" onClick={onPick}><Demo id={id} still /><span className="grow"><b>{ex(id).name}</b><small className="muted">{ex(id).why}</small></span></button>
  </div>
}

/** With `once` the swap counts for this workout only, so there is nothing to choose. */
export function Swap({ name, suggested, all, once, onPick, onBack }: {
  name: string; suggested: string[]; all: string[]; once?: boolean; onPick(id: string, forGood: boolean): void; onBack(): void
}) {
  const { t, ex } = useT()
  const [forGood, setForGood] = useState(false)
  const [any, setAny] = useState(false)
  const row = (id: string) => <PickRow key={id} id={id} onPick={() => onPick(id, forGood)} />
  return <>
    <button type="button" className="back" onClick={onBack}>‹ {t.back}</button>
    <Heading>{t.swap.title(name)}</Heading>
    {!once && <div className="two">
      <Choice on={!forGood} onClick={() => setForGood(false)}>{t.swap.justToday}</Choice>
      <Choice on={forGood} onClick={() => setForGood(true)}>{t.swap.fromNowOn}</Choice>
    </div>}
    <h2>{t.swap.suggested}</h2>
    <p className="muted">{t.swap.text}</p>
    {suggested.length === 0 && <p className="tip">{t.swap.none}</p>}
    {suggested.map(row)}
    {any ? <>
      <h2>{t.swap.any}</h2>
      {[...all].sort((a, b) => ex(a).name.localeCompare(ex(b).name)).map(row)}
    </> : <button type="button" className="choice wide" onClick={() => setAny(true)}>{t.swap.any}</button>}
  </>
}
