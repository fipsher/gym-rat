import { act, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { climberData, openApp, stored, useCleanApp } from './testing'

useCleanApp()
afterEach(() => { delete (navigator as unknown as Record<string, unknown>).serviceWorker })

/** A browser with the app installed; deliver() is a new version finishing its download. */
function installed({ waiting = null as object | null, controller = {} as object | null } = {}) {
  const worker = Object.assign(new EventTarget(), { postMessage: vi.fn() })
  const reg = Object.assign(new EventTarget(), { waiting, installing: null as object | null, update: vi.fn().mockResolvedValue(undefined) })
  const sw = Object.assign(new EventTarget(), { controller, ready: Promise.resolve(reg) })
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })
  const deliver = () => act(() => {
    reg.installing = worker
    reg.dispatchEvent(new Event('updatefound'))
    Object.assign(reg, { installing: null, waiting: worker })
    worker.dispatchEvent(new Event('statechange'))
  })
  return { reg, worker, deliver }
}
const open = async () => { const app = openApp(climberData()); await act(async () => {}); return app.user }
const button = () => screen.queryByRole('button', { name: 'Update now' })

test('a downloaded version is offered, and starts only after a tap, with ticks kept', async () => {
  const { worker, deliver } = installed()
  const user = await open()
  expect(button()).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Mark Bench press as done' }))
  deliver()
  expect(screen.getByText(/new version is ready/)).toBeTruthy()
  expect(worker.postMessage).not.toHaveBeenCalled()
  await user.click(button()!)
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  expect(stored().draft!.items[0]!.done).toBe(true)
})

test('a version downloaded earlier is offered at once, on Today only', async () => {
  installed({ waiting: new EventTarget() })
  const user = await open()
  expect(button()).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Me' }))
  expect(button()).toBeNull()
})

test('the first install is not an update', async () => {
  const { deliver } = installed({ controller: null })
  await open()
  deliver()
  expect(button()).toBeNull()
})

test('coming back to the app checks again, and being offline does not matter', async () => {
  const { reg } = installed()
  await open()
  const before = reg.update.mock.calls.length
  reg.update.mockRejectedValue(new TypeError('offline'))
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(reg.update).toHaveBeenCalledTimes(before + 1)
})
