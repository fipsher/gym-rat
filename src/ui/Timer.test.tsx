import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { emptyData } from '../core/data'
import { DataProvider } from '../store'
import { climberData, openApp, stored, useCleanApp } from './testing'
import { Timer, timerAt } from './Timer'

useCleanApp()
afterEach(() => { cleanup(); vi.useRealTimers() })

test('5 seconds to get ready, then the hold, then done; part is what is left of the phase', () => {
  expect([0, 4999, 5000, 20_000, 34_999, 35_000].map(ms => timerAt(ms, 30)).map(x => [x.phase, x.left, Math.round(x.part * 100)])).toEqual([
    ['prep', 5, 100], ['prep', 1, 0], ['hold', 30, 100], ['hold', 15, 50], ['hold', 1, 0], ['done', 0, 0],
  ])
})

test('the timer can be lengthened, counts down, says when to hold and ends on its own', () => {
  vi.useFakeTimers()
  const vibrate = vi.fn()
  Object.assign(navigator, { vibrate })
  render(<DataProvider initial={emptyData('en')}><Timer seconds={5} title="Plank" onClose={() => {}} /></DataProvider>)
  fireEvent.click(screen.getByRole('button', { name: '5 seconds less' })) // stays at the 5 s minimum
  fireEvent.click(screen.getByRole('button', { name: '5 seconds more' }))
  expect(screen.getByRole('timer').textContent).toBe('10')
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  expect([screen.getByRole('timer').textContent, screen.getByRole('status').textContent]).toEqual(['5', 'Get ready'])
  const seconds = (n: number) => { for (let i = 0; i < n; i++) act(() => vi.advanceTimersByTime(1000)) }
  seconds(5)
  expect([screen.getByRole('timer').textContent, screen.getByRole('status').textContent]).toEqual(['10', 'Hold'])
  seconds(10)
  expect(screen.getByRole('status').textContent).toBe('Time! Well done.')
  expect(vibrate).toHaveBeenLastCalledWith(600)
  expect(vibrate).toHaveBeenCalledTimes(10) // 5 get-ready, start of hold, 3, 2, 1, end
})

test('Me opens the timer full screen, and the sound switch is remembered', async () => {
  const { user } = openApp(climberData())
  await user.click(screen.getByRole('button', { name: 'Me' }))
  await user.click(screen.getByRole('button', { name: /^Timer/ }))
  expect(screen.getByRole('dialog', { name: 'Timer' })).toBeTruthy()
  await user.click(screen.getByRole('switch', { name: 'Sound' }))
  expect(stored().timerMuted).toBe(true)
  await user.click(screen.getByRole('button', { name: /Back/ }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
