import { en as contentEn } from '../content/en'
import { uk as contentUk } from '../content/uk'
import type { ExerciseId } from '../core/catalogue'
import { gripDay } from '../core/days'
import type { DayName, Plan, Profile } from '../core/types'
import { useData } from '../store'
import { en } from './en'
import { uk } from './uk'

export type Lang = 'en' | 'uk'
export const strings = { en, uk }
export const content = { en: contentEn, uk: contentUk }

const locale = { en: 'en-GB', uk: 'uk-UA' }
const forms = {
  en: { sets: ['set', 'sets'], reps: ['rep', 'reps'], seconds: ['second', 'seconds'], workouts: ['workout', 'workouts'], trainingDays: ['training day', 'training days'] },
  uk: {
    sets: ['підхід', 'підходи', 'підходів'], reps: ['повторення', 'повторення', 'повторень'],
    seconds: ['секунда', 'секунди', 'секунд'], workouts: ['тренування', 'тренування', 'тренувань'],
    trainingDays: ['тренувальний день', 'тренувальні дні', 'тренувальних днів'],
  },
}
export type Counted = keyof typeof forms.en

export function plural(lang: Lang, kind: Counted, n: number): string {
  const rule = new Intl.PluralRules(locale[lang]).select(n)
  const f = forms[lang][kind]
  return rule === 'one' ? f[0] : rule === 'few' ? f[1] : f[f.length - 1]
}

export const formatNumber = (lang: Lang, n: number) => n.toLocaleString(locale[lang], { maximumFractionDigits: 2 })

const styles = {
  day: { weekday: 'long', day: 'numeric', month: 'long' },
  month: { month: 'long', year: 'numeric' },
  record: { day: 'numeric', month: 'short', year: 'numeric' },
  short: { day: 'numeric', month: 'short' },
  weekday: { weekday: 'short' },
} as const
export type DateStyle = keyof typeof styles

export function formatDate(lang: Lang, date: string, style: DateStyle): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(locale[lang], styles[style])
}

export const detectLanguage = (): Lang => (/^uk\b/i.test(navigator.language) ? 'uk' : 'en')

export const textFor = (lang: Lang, id: string) => content[lang][id as ExerciseId]

export function useT() {
  const lang = useData().data.language
  const dayName = (day: DayName, grip: boolean) => (grip && strings[lang].themeWithGrip[day]) || strings[lang].theme[day]
  return {
    t: strings[lang], lang,
    ex: (id: string) => textFor(lang, id),
    dayName,
    /** "Legs & glutes · Back & arms", allow long names to wrap at the dash. */
    planNames: (p: Profile, plan: Plan) => plan.days.map(d => dayName(d.theme, gripDay(p, d.items)).split(' — ').map(part => part.replaceAll(' ', '\u00a0')).join(' — ')).join(' · '),
    num: (n: number) => formatNumber(lang, n),
    date: (d: string, style: DateStyle) => formatDate(lang, d, style),
    plural: (kind: Counted, n: number) => plural(lang, kind, n),
    /** Short weekday names, Monday first. */
    weekdays: [1, 2, 3, 4, 5, 6, 7].map(n => formatDate(lang, `2026-06-0${n}`, 'weekday')),
  }
}
