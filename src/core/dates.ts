// Dates are local YYYY-MM-DD strings. Arithmetic goes through UTC so daylight saving cannot shift a day.
const DAY = 86_400_000
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))
const pad = (n: number) => String(n).padStart(2, '0')

export const today = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

export const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10)

/** b − a in days. */
export const daysBetween = (a: string, b: string) => (toMs(b) - toMs(a)) / DAY

/** 0 = Monday. */
export const weekday = (d: string) => (new Date(toMs(d)).getUTCDay() + 6) % 7

export const ageOn = (birthday: string, date: string) =>
  +date.slice(0, 4) - +birthday.slice(0, 4) - (date.slice(5) < birthday.slice(5) ? 1 : 0)

export const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(toMs(v)) && addDays(v, 0) === v
