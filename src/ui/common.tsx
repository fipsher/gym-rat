import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { byId } from '../core/catalogue'
import { keepsTarget, markLight } from '../core/correct'
import { parseData } from '../core/data'
import { today } from '../core/dates'
import type { Data } from '../core/types'
import { CARRY_SECONDS, isHelp, isLoaded } from '../core/dose'
import { useT } from '../i18n'
import { backupFile, useData } from '../store'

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

/** Saves a number still being typed: tapping a button on an iPhone does not always leave the field. */
export const leaveField = () => (document.activeElement as HTMLElement | null)?.blur()

/** The − and + of a weight need its field to stay open. */
export const leaveOnPress = ({ target }: PointerEvent) => {
  if (target instanceof Element && target.closest('button') && !target.closest('.load-buttons')) leaveField()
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

export function Switch({ on, onClick, title, text }: { on: boolean; onClick(): void; title: string; text: string }) {
  return <button type="button" role="switch" aria-checked={on} className="switch" onClick={onClick}>
    <span><b>{title}</b><small className="muted">{text}</small></span><i />
  </button>
}

/** Makes the saved workout at `index` an easy one, or an ordinary one again. */
export function LightSwitch({ index }: { index: number }) {
  const { t } = useT()
  const { data, update } = useData()
  const date = useToday()
  const session = data.sessions[index]
  const on = !!session.light
  return <Switch on={on} title={t.today.light} text={keepsTarget(data, session) ? t.today.lightOld : t.today.lightSaved} onClick={() => update(d => markLight(d, index, !on, date))} />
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
      // Refused for another reason, such as a file type the browser will not share: download instead.
    }
  }
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

/** Saves a backup and remembers when; a cancelled share sheet changes nothing. */
export function useSaveBackup(): () => Promise<void> {
  const { data, update } = useData()
  const { t } = useT()
  const date = useToday()
  return async () => {
    try { if (await saveFile(backupFile(data, date))) update(d => ({ ...d, lastBackup: date })) } catch { alert(t.me.shareFailed) }
  }
}

/** "3 × 6 reps, 37.5 kg", for a planned or a finished exercise. */
export function useDose() {
  const { t, num } = useT()
  const load = (id: string, value: number) => (isHelp(byId[id]) ? t.today.helpShort(num(value)) : `${num(value)} ${t.kg}`)
  return (id: string, sets: number, reps: number, value: number, amounts?: number[], weights?: number[]) => {
    const { kind } = byId[id]
    const counted = reps || (kind === 'W' ? value : 0)
    if (weights && amounts && weights.some(n => n !== value)) {
      return weights.map((w, i) => load(id, w) + ' × ' + num(amounts[i]) + ' ' + (counted ? t.repsShort : t.secondsShort)).join(' · ')
    }
    if (amounts?.length && amounts.some(n => n !== (counted || (kind === 'H' ? value : CARRY_SECONDS)))) {
      const actual = amounts.every(n => n === amounts[0]) ? num(sets) + ' × ' + num(amounts[0]) : amounts.map(num).join(' / ')
      return actual + ' ' + (counted ? t.repsShort : t.secondsShort) + (isLoaded(byId[id]) ? ', ' + load(id, value) : '')
    }
    const amount = counted ? `${num(counted)} ${t.repsShort}` : `${num(kind === 'H' ? value : CARRY_SECONDS)} ${t.secondsShort}`
    return `${num(sets)} × ${amount}${isLoaded(byId[id]) ? `, ${load(id, value)}` : ''}`
  }
}
