import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { emptyData } from '../core/data'
import { DataProvider } from '../store'
import { Timer, timerAt } from './Timer'

afterEach(() => { cleanup(); vi.useRealTimers() })

test('5 seconds to get ready, then the hold, then done', () => {
  expect([0, 4999, 5000, 34_999, 35_000].map(ms => timerAt(ms, 30))).toEqual([
    { phase: 'prep', left: 5 }, { phase: 'prep', left: 1 }, { phase: 'hold', left: 30 }, { phase: 'hold', left: 1 }, { phase: 'done', left: 0 },
  ])
})

test('the timer counts down, says when to hold and ends on its own', () => {
  vi.useFakeTimers()
  const vibrate = vi.fn()
  Object.assign(navigator, { vibrate })
  render(<DataProvider initial={emptyData('en')}><Timer seconds={3} /></DataProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Start timer, 3 s' }))
  expect(screen.getByRole('timer').textContent).toBe('5')
  expect(screen.getByText('Get ready')).toBeTruthy()
  const seconds = (n: number) => { for (let i = 0; i < n; i++) act(() => vi.advanceTimersByTime(1000)) }
  seconds(5)
  expect([screen.getByText('Hold'), screen.getByRole('timer').textContent]).toEqual([expect.anything(), '3'])
  seconds(3)
  expect(screen.getByText('Time! Well done.')).toBeTruthy()
  expect(vibrate).toHaveBeenLastCalledWith(600)
  expect(vibrate).toHaveBeenCalledTimes(9) // 5 get-ready, start of hold, 2, 1, end
})
