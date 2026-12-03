import { en as contentEn } from '../content/en'
import { uk as contentUk } from '../content/uk'
import type { ExerciseId } from '../core/catalogue'
import { useData } from '../store'
import { en } from './en'
import { uk } from './uk'

export type Lang = 'en' | 'uk'
export const strings = { en, uk }
export const content = { en: contentEn, uk: contentUk }

const locale = { en: 'en-GB', uk: 'uk-UA' }
const forms = {
  en: { sets: ['set', 'sets'], reps: ['rep', 'reps'], seconds: ['second', 'seconds'], workouts: ['workout', 'workouts'] },
  uk: {
    sets: ['підхід', 'підходи', 'підходів'], reps: ['повторення', 'повторення', 'повторень'],
    seconds: ['секунда', 'секунди', 'секунд'], workouts: ['тренування', 'тренування', 'тренувань'],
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
  return {
    t: strings[lang], lang,
    ex: (id: string) => textFor(lang, id),
    num: (n: number) => formatNumber(lang, n),
    date: (d: string, style: DateStyle) => formatDate(lang, d, style),
    plural: (kind: Counted, n: number) => plural(lang, kind, n),
    /** Short weekday names, Monday first. */
    weekdays: [1, 2, 3, 4, 5, 6, 7].map(n => formatDate(lang, `2026-06-0${n}`, 'weekday')),
  }
}
