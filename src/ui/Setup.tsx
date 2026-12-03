import { useState, type ReactNode } from 'react'
import { byId } from '../core/catalogue'
import { buildPlan, gymDayCount, mainLiftsToAsk } from '../core/days'
import { parseWeight } from '../core/dose'
import type { WeekDays } from '../core/types'
import { useT } from '../i18n'
import { useData } from '../store'
import { Choice, Heading, RestoreBackup, useToday } from './common'
import { bodyErrors, BodyFields, emptyForm, Errors, ExperienceFields, goalErrors, GoalFields, NumberField, toProfile } from './ProfileFields'
import { WeekGrid } from './WeekGrid'

const STEPS = 7

export function Setup({ onDone }: { onDone(): void }) {
  const { t, lang, ex, weekdays, planNames } = useT()
  const { update } = useData()
  const date = useToday()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState(emptyForm)
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [days, setDays] = useState<WeekDays>({ gym: [], climbing: [], dance: [], sport: [] })
  const [errors, setErrors] = useState<string[]>([])

  const change = (patch: Partial<typeof form>) => { setForm({ ...form, ...patch }); setErrors([]) }
  const go = (to: number) => { setErrors([]); setStep(to) }
  const next = (problems: string[] = []) => (problems.length ? setErrors(problems) : go(step + 1))
  const button = (label: string, onClick: () => void) => <button type="button" className="main" onClick={onClick}>{label}</button>

  const lifts = step >= 4 ? mainLiftsToAsk(toProfile(form, {})) : []
  const known = Object.fromEntries(lifts.map(id => [id, parseWeight(typed[id] ?? '', 0)]).filter(([, kg]) => kg))
  const badLift = lifts.some(id => typed[id]?.trim() && !parseWeight(typed[id], 0))

  const planFor = (swappedOut: string[]) => buildPlan(toProfile(form, known), gymDayCount([{ from: date, days }]), swappedOut, date)
  const save = () => {
    update(d => ({ ...d, profile: toProfile(form, known), plan: planFor(d.swappedOut), weeks: [{ from: date, days }] }))
    onDone()
  }

  const pages: (() => ReactNode)[] = [
    () => <>
      <Heading>{t.setup.helloTitle}</Heading><p className="muted">{t.setup.helloText}</p>
      <h2>{t.setup.language}</h2>
      <div className="two">
        <Choice on={lang === 'en'} onClick={() => update(d => ({ ...d, language: 'en' }))}>English</Choice>
        <Choice on={lang === 'uk'} onClick={() => update(d => ({ ...d, language: 'uk' }))}>Українська</Choice>
      </div>
      {button(t.setup.start, () => next())}
      <RestoreBackup label={t.setup.haveBackup} onRestore={d => update(() => d)} />
    </>,
    () => <>
      <Heading>{t.setup.aboutTitle}</Heading><p className="muted">{t.setup.aboutText}</p>
      <BodyFields form={form} change={change} errors={errors} />
      {button(t.next, () => next(bodyErrors(form, date, t)))}
    </>,
    () => <>
      <Heading>{t.setup.focusTitle}</Heading><p className="muted">{t.setup.focusText}</p>
      <GoalFields form={form} change={change} errors={errors} />
      {button(t.next, () => next(goalErrors(form, t)))}
    </>,
    () => <>
      <Heading>{t.setup.expTitle}</Heading>
      <ExperienceFields form={form} change={change} />
      {button(t.next, () => next())}
    </>,
    () => <>
      <Heading>{t.setup.knownTitle}</Heading><p className="muted">{t.setup.knownText}</p>
      {lifts.map(id => <NumberField key={id} label={ex(id).name} unit={t.kg} placeholder="?" value={typed[id] ?? ''}
        onChange={v => { setTyped({ ...typed, [id]: v }); setErrors([]) }} />)}
      {lifts.some(id => byId[id].kind === 'B') && <p className="muted">{t.setup.knownBar}</p>}
      {lifts.some(id => byId[id].kind === 'D') && <p className="muted">{t.setup.knownDumbbell}</p>}
      <Errors list={errors} />
      {button(t.next, () => next(badLift ? [t.progress.invalid] : []))}
      <button type="button" className="quiet" onClick={() => { setTyped({}); next() }}>{t.setup.knownSkip}</button>
    </>,
    () => <>
      <Heading>{t.setup.weekTitle}</Heading><p className="muted">{t.setup.weekText}</p>
      <WeekGrid days={days} onChange={setDays} />
      {button(t.next, () => next())}
      <button type="button" className="quiet" onClick={() => { setDays({ ...days, gym: [] }); next() }}>{t.setup.noGymDays}</button>
    </>,
    () => <>
      <Heading>{t.setup.readyTitle}</Heading>
      <dl className="box rows">
        <div><dt>{t.setup.focus}</dt><dd>{form.focus.map(f => t.focus[f]).join(', ')}</dd></div>
        <div><dt>{t.setup.style}</dt><dd>{form.style && t.style[form.style]}</dd></div>
        <div><dt>{t.setup.gymDays}</dt><dd>{days.gym.map(i => weekdays[i]).join(', ') || t.setup.youDecide}</dd></div>
        <div><dt>{t.setup.trainingDays}</dt><dd>{planNames(toProfile(form, known), planFor([]))}</dd></div>
      </dl>
      <p className="tip">{t.setup.readyTip}</p>
      <p className="tip">{t.setup.painNotice}</p>
      {button(t.setup.toCalendar, save)}
    </>,
  ]

  return <main className="page" key={step}>
    {step > 0 && <button type="button" className="back" onClick={() => go(step - 1)}>‹ {t.back}</button>}
    <div className="steps" role="img" aria-label={t.setup.progress(step + 1, STEPS)}>{pages.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
    {pages[step]()}
  </main>
}
