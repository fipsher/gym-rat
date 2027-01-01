import { useState } from 'react'
import { updateProfile } from '../core/plan'
import { useT } from '../i18n'
import { useData } from '../store'
import { Choice, Heading, RestoreBackup, useSaveBackup, useToday } from './common'
import { Food } from './Food'
import { GarminSetup } from './Garmin'
import { GptSetup } from './Gpt'
import { bodyErrors, BodyFields, ExperienceFields, goalErrors, GoalFields, toForm, toProfile } from './ProfileFields'
import { Timer } from './Timer'
import { Refresh } from './Update'
import { WidgetSetup } from './Widget'

type Part = 'goals' | 'body' | 'pain'
type Page = Part | 'swapped' | 'food' | 'garmin' | 'gpt' | 'widget' | 'credits' | 'timer'

export function Me() {
  const { t, lang, date: format } = useT()
  const { data, update, reset } = useData()
  const [page, setPage] = useState<Page | null>(null)
  const [message, setMessage] = useState('')
  const saveBackup = useSaveBackup()
  const back = (text = '') => { setPage(null); setMessage(text) }

  if (page === 'timer') return <main className="page" key={page}><Timer seconds={30} title={t.me.timer} onClose={() => back()} /></main>
  if (page) return <main className="page" key={page}>
    <button type="button" className="back" onClick={() => back()}>‹ {t.back}</button>
    {page === 'food' ? <Food /> : page === 'swapped' ? <SwappedOut /> : page === 'garmin' ? <GarminSetup /> : page === 'gpt' ? <GptSetup /> : page === 'widget' ? <WidgetSetup /> : page === 'credits' ? <Credits /> : <Edit part={page} onSaved={() => back(t.me.saved)} />}
  </main>

  const link = (p: Page, label: string) => <button type="button" className="link" onClick={() => setPage(p)}>{label}<span aria-hidden>›</span></button>
  return <main className="page" key="me">
    <Heading>{t.tabs.me}</Heading>
    <div role="status">{message && <p className="ok">{message}</p>}</div>
    <div className="box">
      <h2>{t.setup.language}</h2>
      <div className="two">
        <Choice on={lang === 'en'} onClick={() => update(d => ({ ...d, language: 'en' }))}>English</Choice>
        <Choice on={lang === 'uk'} onClick={() => update(d => ({ ...d, language: 'uk' }))}>Українська</Choice>
      </div>
    </div>
    <div className="box rows">
      {link('timer', t.me.timer)}{link('goals', t.me.goals)}{link('body', t.me.body)}{link('pain', t.me.pain)}{link('swapped', t.me.swappedOut)}{link('garmin', t.me.garmin)}{link('gpt', t.gpt.title)}{link('widget', t.widget.title)}{link('food', t.me.food)}{link('credits', t.me.credits)}
    </div>
    <div className="box">
      <h2>{t.me.backup}</h2>
      <p className="muted">{data.lastBackup ? t.me.lastBackup(format(data.lastBackup, 'day')) : t.me.noBackup}</p>
      <button type="button" className="main" onClick={() => void saveBackup()}>{t.me.saveBackup}</button>
      <RestoreBackup label={t.me.restore} onRestore={d => { update(() => d); setMessage(t.me.restored) }} />
    </div>
    <Refresh />
    <p className="muted">{t.me.notMedical}</p>
    <div className="box">
      <h2>{t.me.reset}</h2>
      <p className="muted">{t.me.resetText}</p>
      <button type="button" className="choice wide" onClick={() => void saveBackup()}>{t.me.backupFirst}</button>
      <button type="button" className="main danger" onClick={() => { if (confirm(t.me.confirmReset)) reset() }}>{t.me.reset}</button>
    </div>
  </main>
}

function Edit({ part, onSaved }: { part: Part; onSaved(): void }) {
  const { t, num } = useT()
  const { data, update } = useData()
  const date = useToday()
  const [form, setForm] = useState(() => toForm(data.profile!, num))
  const [errors, setErrors] = useState<string[]>([])
  const fields = { form, errors, change: (patch: Partial<typeof form>) => { setForm({ ...form, ...patch }); setErrors([]) } }
  const save = () => {
    const problems = part === 'body' ? bodyErrors(form, date, t) : part === 'goals' ? goalErrors(form, t) : []
    if (problems.length) return setErrors(problems)
    update(d => updateProfile(d, toProfile(form, d.profile!.known), date))
    onSaved()
  }
  return <>
    <Heading>{t.me[part]}</Heading>
    <p className="muted">{t.me.applies}</p>
    {part === 'goals' ? <GoalFields {...fields} /> : part === 'body' ? <BodyFields {...fields} /> : <><ExperienceFields {...fields} /><p className="tip">{t.setup.painNotice}</p></>}
    <button type="button" className="main" onClick={save}>{t.save}</button>
  </>
}

function SwappedOut() {
  const { t, ex } = useT()
  const { data, update } = useData()
  return <>
    <Heading>{t.me.swappedOut}</Heading>
    {data.swappedOut.length === 0 ? <p className="tip">{t.me.noneSwapped}</p> : <ul className="box rows plain">{data.swappedOut.map(id => <li key={id}>
      <span>{ex(id).name}</span>
      <button type="button" className="choice" aria-label={`${t.me.allow}: ${ex(id).name}`} onClick={() => update(d => ({ ...d, swappedOut: d.swappedOut.filter(x => x !== id) }))}>{t.me.allow}</button>
    </li>)}</ul>}
  </>
}

function Credits() {
  const { t } = useT()
  const link = (href: string) => <a href={href} target="_blank" rel="noreferrer">{href.replace('https://', '')}</a>
  return <>
    <Heading>{t.me.credits}</Heading>
    <div className="box credits">
      <p>{t.me.creditsArt}</p>{link('https://github.com/makehumancommunity')}
      <p>{t.me.creditsMap}</p>{link('https://github.com/GV79/react-body-highlighter')}
      <p>{t.me.creditsVideo}</p>
    </div>
  </>
}
