import { act, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { gymDayData as climberData, openApp, stored, useCleanApp } from './testing'

useCleanApp()
afterEach(() => { vi.unstubAllGlobals(); delete (navigator as unknown as Record<string, unknown>).serviceWorker })

/** A browser with the app installed; deliver() is a new version finishing its download. */
function installed({ waiting = null as object | null, controller = {} as object | null } = {}) {
  const worker = Object.assign(new EventTarget(), { postMessage: vi.fn() })
  const reg = Object.assign(new EventTarget(), { waiting, installing: null as object | null, update: vi.fn().mockResolvedValue(undefined) })
  const sw = Object.assign(new EventTarget(), { controller, ready: Promise.resolve(reg), getRegistration: () => Promise.resolve(reg) })
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })
  const deliver = () => act(() => {
    reg.installing = worker
    reg.dispatchEvent(new Event('updatefound'))
    Object.assign(reg, { installing: null, waiting: worker })
    worker.dispatchEvent(new Event('statechange'))
  })
  return { reg, sw, worker, deliver }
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

/** Opens Me with a reload that can be watched. */
async function openMe() {
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  const user = await open()
  await user.click(screen.getByRole('button', { name: 'Me' }))
  return { user, reload, refresh: () => screen.getByRole<HTMLButtonElement>('button', { name: 'Refresh app' }) }
}

test('Refresh app reloads when there is no new version', async () => {
  const { reg } = installed()
  const { user, reload, refresh } = await openMe()
  const before = reg.update.mock.calls.length
  await user.click(refresh())
  expect(reg.update).toHaveBeenCalledTimes(before + 1)
  expect(reload).toHaveBeenCalledTimes(1)
})

test('Refresh app reloads without a service worker', async () => {
  const { user, reload, refresh } = await openMe()
  await user.click(refresh())
  expect(reload).toHaveBeenCalledTimes(1)
})

test('Refresh app waits for the download, switches, then reloads', async () => {
  const { reg, sw, worker, deliver } = installed()
  const { user, reload, refresh } = await openMe()
  reg.update.mockImplementation(async () => { reg.installing = Object.assign(worker, { state: 'installing' }) })
  await user.click(refresh())
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Checking…' }).disabled).toBe(true)
  expect(worker.postMessage).not.toHaveBeenCalled()
  Object.assign(worker, { state: 'installed' })
  deliver()
  await act(async () => {})
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  expect(reload).not.toHaveBeenCalled()
  sw.dispatchEvent(new Event('controllerchange'))
  expect(reload).toHaveBeenCalledTimes(1)
})

test('Refresh app says when the check or the download fails, and does not reload', async () => {
  const { reg, worker } = installed()
  const { user, reload, refresh } = await openMe()
  reg.update.mockRejectedValueOnce(new TypeError('offline'))
  await user.click(refresh())
  expect(screen.getByText(/Could not get the newest version/)).toBeTruthy()
  reg.update.mockImplementation(async () => { reg.installing = Object.assign(worker, { state: 'installing' }) })
  await user.click(refresh())
  expect(screen.queryByText(/Could not get the newest version/)).toBeNull()
  Object.assign(worker, { state: 'redundant' })
  reg.installing = null
  await act(async () => { worker.dispatchEvent(new Event('statechange')) })
  expect(screen.getByText(/Could not get the newest version/)).toBeTruthy()
  expect(refresh().disabled).toBe(false)
  expect(reload).not.toHaveBeenCalled()
})

test('leaving Me during the download cancels the reload', async () => {
  const { reg, worker, deliver } = installed()
  const { user, reload, refresh } = await openMe()
  reg.update.mockImplementation(async () => { reg.installing = Object.assign(worker, { state: 'installing' }) })
  await user.click(refresh())
  await user.click(screen.getByRole('button', { name: /Body details/ }))
  Object.assign(worker, { state: 'installed' })
  deliver()
  await act(async () => {})
  expect(worker.postMessage).not.toHaveBeenCalled()
  expect(reload).not.toHaveBeenCalled()
})

test('Refresh app is off while changes are not being saved', async () => {
  installed()
  const { user, refresh } = await openMe()
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
  await user.click(screen.getByRole('button', { name: 'Українська' }))
  await user.click(screen.getByRole('button', { name: 'English' }))
  expect(refresh().disabled).toBe(true)
})
