import { FOCUSES, PAINS } from '../core/data'
import { ageOn, isDate } from '../core/dates'
import { parseWeight } from '../core/dose'
import type { Experience, Focus, Pain, Profile, Style } from '../core/types'
import { useT } from '../i18n'
import type { Strings } from '../i18n/en'
import { Choice } from './common'

/** A profile while it is being typed. Shared by setup and the Me screen. */
export interface Form {
  sex: '' | 'f' | 'm'; birthday: string; height: string; weight: string
  focus: Focus[]; style: '' | Style; experience: Experience; pain: Pain[]
}
type Fields = { form: Form; change(patch: Partial<Form>): void; errors: string[] }

export const emptyForm: Form = { sex: '', birthday: '', height: '', weight: '', focus: [], style: '', experience: 0, pain: [] }
export const toForm = (p: Profile, num: (n: number) => string): Form => ({ ...p, height: num(p.heightCm), weight: num(p.weightKg) })
export const toProfile = (f: Form, known: Record<string, number>): Profile => ({
  sex: f.sex || 'f', birthday: f.birthday, heightCm: parseWeight(f.height, 0), weightKg: parseWeight(f.weight, 0),
  focus: f.focus, style: f.style || 'stronger', experience: f.experience, pain: f.pain, known,
})

const inside = (text: string, low: number, high: number) => { const n = parseWeight(text, -1); return n >= low && n <= high }

export function bodyErrors(f: Form, date: string, t: Strings): string[] {
  const age = isDate(f.birthday) ? ageOn(f.birthday, date) : 0
  return [
    !f.sex && t.setup.needSex, (age < 14 || age > 90) && t.setup.needBirthday,
    !inside(f.height, 120, 230) && t.setup.needHeight, !inside(f.weight, 35, 250) && t.setup.needWeight,
  ].filter(e => e !== false)
}
export const goalErrors = (f: Form, t: Strings): string[] =>
  [!f.focus.length && t.setup.needFocus, !f.style && t.setup.needStyle].filter(e => e !== false)

export const Errors = ({ list }: { list: string[] }) =>
  list.length > 0 && <div className="error" role="alert">{list.map(e => <p key={e}>{e}</p>)}</div>

export function NumberField({ label, unit, value, onChange, placeholder }: { label: string; unit: string; value: string; onChange(v: string): void; placeholder?: string }) {
  return <label className="field"><span>{label}</span>
    <span className="nowrap"><input inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} /> {unit}</span>
  </label>
}

export function BodyFields({ form, change, errors }: Fields) {
  const { t } = useT()
  return <>
    <h2>{t.setup.sex}</h2>
    <div className="two">
      <Choice on={form.sex === 'f'} onClick={() => change({ sex: 'f' })}>{t.setup.female}</Choice>
      <Choice on={form.sex === 'm'} onClick={() => change({ sex: 'm' })}>{t.setup.male}</Choice>
    </div>
    <label className="field"><span>{t.setup.birthday}</span>
      <input type="date" value={form.birthday} onChange={e => change({ birthday: e.target.value })} />
    </label>
    <NumberField label={t.setup.height} unit={t.cm} value={form.height} onChange={height => change({ height })} />
    <NumberField label={t.setup.weight} unit={t.kg} value={form.weight} onChange={weight => change({ weight })} />
    <Errors list={errors} />
  </>
}

export function GoalFields({ form, change, errors }: Fields) {
  const { t } = useT()
  const toggle = (f: Focus) => {
    if (form.focus.includes(f)) return change({ focus: form.focus.filter(x => x !== f) })
    if (f === 'allRound') return change({ focus: ['allRound'] })
    const others = form.focus.filter(x => x !== 'allRound')
    if (others.length < 3) change({ focus: [...others, f] })
  }
  return <>
    <h2>{t.setup.focus}</h2>
    <div className="two">{FOCUSES.map(f => <Choice key={f} on={form.focus.includes(f)} onClick={() => toggle(f)}>{t.focus[f]}</Choice>)}</div>
    <h2>{t.setup.style}</h2>
    <div className="stack">{(['stronger', 'shape'] as const).map(s =>
      <Choice key={s} on={form.style === s} onClick={() => change({ style: s })} note={t.styleNote[s]}>{t.style[s]}</Choice>)}</div>
    <Errors list={errors} />
  </>
}

export function ExperienceFields({ form, change }: Omit<Fields, 'errors'>) {
  const { t } = useT()
  const toggle = (p: Pain) => change({ pain: form.pain.includes(p) ? form.pain.filter(x => x !== p) : [...form.pain, p] })
  return <>
    <h2>{t.setup.expQuestion}</h2>
    <div className="two">{([0, 1, 2, 3] as const).map(x =>
      <Choice key={x} on={form.experience === x} onClick={() => change({ experience: x })}>{t.experience[x]}</Choice>)}</div>
    <h2>{t.setup.painQuestion}</h2>
    <p className="muted">{t.setup.painText}</p>
    <div className="two">{PAINS.map(p => <Choice key={p} on={form.pain.includes(p)} onClick={() => toggle(p)}>{t.pain[p]}</Choice>)}</div>
  </>
}
