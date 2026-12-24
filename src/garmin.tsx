import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, today } from './core/dates'
import { GARMIN_KEY, mergeDays, parseActivities, parseDays, readGarmin, tokenExpiry, type GarminActivity, type GarminDay, type GarminStore } from './core/garmin'
import { useData } from './store'

export const PROXY = 'https://gym-rat-garmin.gymratproxy.workers.dev'
export type GarminError = 'keyRefused' | 'unreachable'
export interface Garmin {
  /** null: not connected. */
  store: GarminStore | null
  error: GarminError | null
  /** Saves nothing on failure; on success fetches the last 31 days. */
  connect(key: string): Promise<GarminError | null>
  disconnect(): void
  fetchRange(from: string, to: string): Promise<void>
  /** Recordings that started on `date` or up to `before` days earlier. */
  activities(date: string, before?: number): Promise<GarminActivity[] | GarminError>
  answer(date: string): void
}

const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token'
const HOUR = 3_600_000
const STALE = 30 * 60_000

function load(): GarminStore | null {
  let raw: string | null = null
  try { raw = localStorage.getItem(GARMIN_KEY) } catch { return null }
  const store = readGarmin(raw)
  if (raw !== null && !store) localStorage.removeItem(GARMIN_KEY)
  return store
}

function save(s: GarminStore | null) {
  try {
    if (s) localStorage.setItem(GARMIN_KEY, JSON.stringify(s))
    else localStorage.removeItem(GARMIN_KEY)
  } catch { /* full or blocked: the numbers can be fetched again */ }
}

// Every network step below throws a GarminError string on failure.
type Conn = Pick<GarminStore, 'key' | 'token'>

async function send(path: string, auth: string, method = 'GET') {
  try {
    // The token answer is plain text: asking for JSON there gets 406.
    const res = await fetch(PROXY + path, {
      method, headers: { Authorization: auth, Accept: method === 'POST' ? '*/*' : 'application/json' }, signal: AbortSignal.timeout(15_000),
    })
    return { status: res.status, ok: res.ok, body: (await res.text()).trim() }
  } catch { throw 'unreachable' }
}

/** Keeps the token until an hour before it ends; a renewed one is put on `c`. */
async function token(c: Conn, renew: boolean) {
  if (!renew && c.token && c.token.expires - HOUR > Date.now()) return c.token.value
  const res = await send(TOKEN, `ApiKey ${c.key}`, 'POST')
  if (res.status === 401 || res.status === 403) throw 'keyRefused'
  if (!res.ok || !res.body) throw 'unreachable'
  c.token = { value: res.body, expires: tokenExpiry(res.body) ?? 0 }
  return res.body
}

async function get(c: Conn, path: string): Promise<unknown> {
  let res = await send(path, `Bearer ${await token(c, false)}`)
  if (res.status === 401) res = await send(path, `Bearer ${await token(c, true)}`)
  if (!res.ok) throw 'unreachable'
  try { return res.body ? JSON.parse(res.body) : null } catch { throw 'unreachable' } // HRV answers 204 when there is no data
}

async function fetchDays(c: Conn, from: string, to: string) {
  let days: Record<string, GarminDay> = {}
  for (let a = from; a <= to; a = addDays(a, 31)) {
    const b = addDays(a, 30) < to ? addDays(a, 30) : to
    const range = `startDate=${a}&endDate=${b}`
    const summaries = await get(c, `/usersummary-service/v2/dailysummaries?${range}`)
    const sleep = await get(c, `/sleep-service/sleep/dailySleepSummariesByDate?${range}`)
    const hrv = await get(c, `/hrv-service/hrv/daily/${a}/${b}`)
    days = { ...days, ...parseDays(summaries, sleep, hrv) }
  }
  return days
}

const Context = createContext<Garmin | null>(null)

export function GarminProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState(load)
  const [error, setError] = useState<GarminError | null>(null)
  const latest = useRef(store)
  const pending = useRef(new Map<string, Promise<void>>())
  const alive = useRef(true)
  const { data } = useData()

  // A full reset clears the profile, and clearData this entry: forget the connection too.
  useEffect(() => { if (!data.profile) { latest.current = load(); setStore(latest.current); setError(null) } }, [data.profile])

  const commit = (s: GarminStore | null) => {
    if (!alive.current) return // unmounted ("Start again" remounts the app): never write back what clearData removed
    latest.current = s
    save(s)
    setStore(s)
  }

  /** Calls Garmin with the stored key, keeping a renewed token if still connected with that key. */
  const run = async <T,>(fn: (c: Conn) => Promise<T>): Promise<T> => {
    if (!latest.current) throw 'unreachable'
    const c: Conn = { key: latest.current.key, token: latest.current.token }
    try { return await fn(c) } finally {
      const now = latest.current
      if (now?.key === c.key && now.token !== c.token) commit({ ...now, token: c.token })
    }
  }

  const fetchRange = (from: string, to: string) => {
    if (!latest.current) return Promise.resolve()
    const id = `${from}/${to}`
    let p = pending.current.get(id)
    if (!p) {
      const key = latest.current?.key
      p = run(c => fetchDays(c, from, to)).then(fresh => {
        const s = latest.current
        if (!s || s.key !== key) return
        commit({ ...s, days: mergeDays(s.days, fresh, today()), fetched: Date.now() })
        setError(null)
      }, (e: GarminError) => { if (latest.current?.key === key) setError(e) })
        .finally(() => pending.current.delete(id))
      pending.current.set(id, p)
    }
    return p
  }

  const connect = async (key: string) => {
    key = key.trim()
    if (!key) return 'keyRefused'
    const c: Conn = { key }
    try {
      const to = today()
      const days = await fetchDays(c, addDays(to, -30), to)
      commit({ key, token: c.token, days: mergeDays(latest.current?.days ?? {}, days, to), fetched: Date.now(), answered: latest.current?.answered })
      setError(null)
      return null
    } catch (e) { return e as GarminError }
  }

  const activities = async (date: string, before = 1) => {
    const path = `/activitylist-service/activities/search/activities?startDate=${addDays(date, -before)}&endDate=${date}&limit=50`
    try { return parseActivities(await run(c => get(c, path))) } catch (e) { return e as GarminError }
  }

  useEffect(() => {
    alive.current = true
    const check = () => {
      const s = latest.current
      if (document.visibilityState === 'visible' && s && Date.now() - (s.fetched ?? 0) > STALE) fetchRange(addDays(today(), -6), today())
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => { alive.current = false; document.removeEventListener('visibilitychange', check) }
  }, []) // fetchRange reads only refs, so the first one stays right

  return <Context value={{
    store, error, connect, fetchRange, activities,
    disconnect: () => { commit(null); setError(null) },
    answer: date => { if (latest.current) commit({ ...latest.current, answered: date }) },
  }}>{children}</Context>
}

export function useGarmin(): Garmin {
  const garmin = use(Context)
  if (!garmin) throw new Error('useGarmin outside GarminProvider')
  return garmin
}
