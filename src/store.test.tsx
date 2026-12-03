import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { emptyData, parseData } from './core/data'
import { fullData } from './core/fixtures'
import { backupFile, DataProvider, loadData, saveData, useData } from './store'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

const readFile = (f: File) => new Promise<string>(done => {
  const r = new FileReader()
  r.onload = () => done(r.result as string)
  r.readAsText(f)
})

test('backup round trip leaves undo out', async () => {
  const { undo: _, ...before } = fullData
  const file = backupFile({ ...fullData, undo: before }, '2026-12-03')
  expect(file.name).toBe('gym-rat-2026-12-03.json')
  expect(parseData(await readFile(file))).toEqual({ ok: true, data: { ...fullData, undo: null } })
})

test('load tells new, ok and unreadable apart, and keeps unreadable text', () => {
  expect(loadData()).toEqual({ status: 'new' })
  expect(saveData(fullData)).toBe(true)
  expect(loadData()).toEqual({ status: 'ok', data: fullData })
  localStorage.setItem('gymrat', '{oops')
  expect(loadData()).toEqual({ status: 'unreadable', raw: '{oops' })
  expect(localStorage.getItem('gymrat')).toBe('{oops')
})

test('failed write returns false', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  expect(saveData(fullData)).toBe(false)
})

function Probe() {
  const { data, update, saveFailed } = useData()
  return <button onClick={() => update(d => ({ ...d, swappedOut: [...d.swappedOut, 'squat'] }))}>
    {data.language} {data.swappedOut.join()} {saveFailed ? 'failed' : 'saved'}
  </button>
}
const show = () => render(<DataProvider initial={emptyData('en')}><Probe /></DataProvider>)
const text = () => screen.getByRole('button').textContent

test('update saves at once and reports a failed write', () => {
  show()
  act(() => screen.getByRole('button').click())
  expect(JSON.parse(localStorage.getItem('gymrat')!).swappedOut).toEqual(['squat'])
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  act(() => screen.getByRole('button').click())
  expect(text()).toBe('en squat,squat failed')
})

test('a change in another tab is picked up instead of being overwritten', () => {
  show()
  localStorage.setItem('gymrat', JSON.stringify({ ...emptyData('uk'), swappedOut: ['plank'] }))
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'gymrat' })) })
  expect(text()).toBe('uk plank saved')
  act(() => screen.getByRole('button').click())
  expect(JSON.parse(localStorage.getItem('gymrat')!).swappedOut).toEqual(['plank', 'squat'])
})
