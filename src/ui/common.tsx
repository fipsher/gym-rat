import { useEffect, useRef, useState, type ReactNode } from 'react'
import { parseData } from '../core/data'
import { today } from '../core/dates'
import type { Data } from '../core/types'
import { useT } from '../i18n'

export type Tab = 'today' | 'calendar' | 'progress' | 'me'

/** Today's date, also when the app stays open over midnight. */
export function useToday(): string {
  const [date, setDate] = useState(() => today())
  useEffect(() => {
    const check = () => setDate(today())
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [])
  return date
}

/** Page heading. Takes focus when the page opens, so screen readers follow the navigation. */
export function Heading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>
}

export function Choice({ on, onClick, children, note }: { on: boolean; onClick(): void; children: ReactNode; note?: string }) {
  return <button type="button" className="choice" aria-pressed={on} onClick={onClick}>{children}{note && <small>{note}</small>}</button>
}

/** File picker that checks the backup and asks before handing it over. */
export function RestoreBackup({ label, onRestore }: { label: string; onRestore(d: Data): void }) {
  const { t } = useT()
  const [problem, setProblem] = useState('')
  const read = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    if (!file) return
    const text = await file.text().catch(() => '')
    input.value = '' // so the same file can be picked again
    const parsed = parseData(text)
    setProblem(parsed.ok ? '' : t.me.bad[parsed.reason])
    if (parsed.ok && confirm(t.me.confirmRestore)) onRestore(parsed.data)
  }
  return <>
    <label className="quiet file">{label}
      <input type="file" accept=".json,application/json" onChange={e => void read(e.target)} />
    </label>
    {problem && <p className="error" role="alert">{problem}</p>}
  </>
}

/** Share sheet where there is one, otherwise a download. Resolves false when the person cancelled. */
export async function saveFile(file: File): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false
      throw e
    }
  }
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}
