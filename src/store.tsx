import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react'
import { emptyData, parseData } from './core/data'
import type { Data } from './core/types'
import { GARMIN_KEY } from './core/garmin'
import { GPT_KEY } from './core/gpt'
import { WIDGET_KEY } from './core/widget'

const KEY = 'gymrat'
/** The data as version 1 of the app left it. */
const OLD_COPY = 'gymrat-v1'

export function loadData(): { status: 'new' } | { status: 'ok'; data: Data } | { status: 'unreadable'; raw: string } {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY) } catch { /* storage blocked: the first save shows the error */ }
  if (raw === null) return { status: 'new' }
  const parsed = parseData(raw)
  if (parsed.ok && parsed.migrated && localStorage.getItem(OLD_COPY) === null) {
    try { localStorage.setItem(OLD_COPY, raw) } catch { /* full: the update goes on without the copy */ }
  }
  return parsed.ok ? { status: 'ok', data: parsed.data } : { status: 'unreadable', raw }
}

/** False when the browser refused the write. */
export function saveData(d: Data): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(d)); return true } catch { return false }
}

export const clearData = () => [KEY, OLD_COPY, GARMIN_KEY, GPT_KEY, WIDGET_KEY].forEach(k => localStorage.removeItem(k))

export const backupFile = (d: Data, date: string) =>
  new File([JSON.stringify({ ...d, undo: null })], `gym-rat-${date}.json`, { type: 'application/json' })

interface Store { data: Data; update(fn: (d: Data) => Data): void; /** Forgets everything except the language. */ reset(): void; saveFailed: boolean }
const Context = createContext<Store | null>(null)

export function DataProvider({ initial, children }: { initial: Data; children: ReactNode }) {
  const [data, setData] = useState(initial)
  const [saveFailed, setSaveFailed] = useState(false)
  const latest = useRef(initial)
  const asked = useRef(false)

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY && e.key !== null) return
      const loaded = loadData()
      // Another tab runs a newer version: start over rather than overwrite what it wrote.
      if (loaded.status === 'unreadable') return location.reload()
      latest.current = loaded.status === 'ok' ? loaded.data : emptyData(latest.current.language)
      setData(latest.current)
    }
    addEventListener('storage', onStorage)
    return () => removeEventListener('storage', onStorage)
  }, [])

  const update = (fn: (d: Data) => Data) => {
    latest.current = fn(latest.current)
    const saved = saveData(latest.current)
    setData(latest.current)
    setSaveFailed(!saved)
    if (saved && !asked.current) {
      asked.current = true
      navigator.storage?.persist?.().catch(() => {})
    }
  }
  const reset = () => { clearData(); update(d => emptyData(d.language)) }
  return <Context value={{ data, update, reset, saveFailed }}>{children}</Context>
}

export function useData(): Store {
  const store = use(Context)
  if (!store) throw new Error('useData outside DataProvider')
  return store
}
