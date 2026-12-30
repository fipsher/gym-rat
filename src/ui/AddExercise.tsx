import { useState } from 'react'
import { useT } from '../i18n'
import { Heading } from './common'
import { PickRow } from './Swap'

/** Picks an exercise that was done on top of the workout. */
export function AddExercise({ choices, onPick, onBack }: { choices: string[]; onPick(id: string): void; onBack(): void }) {
  const { t, ex } = useT()
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLocaleLowerCase()
  const found = choices.filter(id => ex(id).name.toLocaleLowerCase().includes(wanted)).sort((a, b) => ex(a).name.localeCompare(ex(b).name))
  return <>
    <button type="button" className="back" onClick={onBack}>‹ {t.back}</button>
    <Heading>{t.extra.title}</Heading>
    <p className="muted">{t.extra.text}</p>
    <input type="search" className="search" aria-label={t.extra.search} placeholder={t.extra.search} autoComplete="off" enterKeyHint="search"
      value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
    {found.map(id => <PickRow key={id} id={id} onPick={() => onPick(id)} />)}
    {found.length === 0 && <p className="tip" role="status">{t.extra.none}</p>}
  </>
}
