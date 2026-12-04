import { cleanup, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, vi } from 'vitest'
import { emptyData } from '../core/data'
import { buildPlan } from '../core/days'
import { strongClimber } from '../core/fixtures'
import type { Data } from '../core/types'
import { App } from './App'

export const D = '2026-12-03' // Thursday

/** Fresh storage and a fixed date for every test in the file. */
export function useCleanApp() {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 3, 12) })
  })
  afterEach(() => { cleanup(); vi.useRealTimers() })
}

export const climberData = (more: Partial<Data> = {}): Data => ({
  ...emptyData('en'), profile: strongClimber, plan: buildPlan(strongClimber, 2, [], D), lastBackup: D,
  weeks: [{ from: '2026-11-02', days: { gym: [1, 4], climbing: [5], dance: [], sport: [6] } }], ...more,
})

/** The same, with D (Thursday) a gym day too, so Today shows a workout. */
export const gymDayData = (more: Partial<Data> = {}): Data =>
  climberData({ weeks: [{ from: '2026-11-02', days: { gym: [1, 3, 4], climbing: [5], dance: [], sport: [6] } }], ...more })

export const stored = (): Data => JSON.parse(localStorage.getItem('gymrat')!)

export function openApp(data?: Data) {
  if (data) localStorage.setItem('gymrat', JSON.stringify(data))
  return { user: userEvent.setup(), ...render(<App />) }
}
