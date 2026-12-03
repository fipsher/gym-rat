// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker from './garmin.js'

const env = { ORIGINS: 'https://fipsher.github.io,http://localhost:5173' }
const ORIGIN = 'https://fipsher.github.io'
const BASE = 'https://personal.connectapi.garmin.com'
const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token'
let upstream

beforeEach(() => {
  upstream = vi.fn(async () => new Response('{"ok":1}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', upstream)
})
afterEach(() => vi.unstubAllGlobals())

const call = (path, init = {}, origin = ORIGIN) =>
  worker.fetch(new Request('https://w.example' + path, { ...init, headers: { Origin: origin, ...init.headers } }), env)

it('preflight from the app origin is allowed', async () => {
  const res = await call(TOKEN, { method: 'OPTIONS' })
  expect(res.status).toBe(204)
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  expect(res.headers.get('Access-Control-Allow-Headers').toLowerCase()).toContain('authorization')
  expect(upstream).not.toHaveBeenCalled()
})

it('other origins are refused', async () => {
  const res = await call(TOKEN, { method: 'POST' }, 'https://example.com')
  expect(res.status).toBe(403)
  expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  expect(upstream).not.toHaveBeenCalled()
})

it('allowed call is forwarded with its query and Authorization', async () => {
  const path = '/sleep-service/sleep/dailySleepSummariesByDate?startDate=2026-01-01&endDate=2026-01-07'
  const res = await call(path, { headers: { Authorization: 'Bearer t' } })
  const [url, init] = upstream.mock.calls[0]
  expect(url).toBe(BASE + path)
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer t')
  expect(res.status).toBe(200)
  expect(res.headers.get('Cache-Control')).toBe('no-store')
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  expect(await res.json()).toEqual({ ok: 1 })
})

it('hrv path with two dates is forwarded', async () => {
  await call('/hrv-service/hrv/daily/2026-01-01/2026-01-07')
  expect(upstream.mock.calls[0][0]).toBe(BASE + '/hrv-service/hrv/daily/2026-01-01/2026-01-07')
})

it('token call is forwarded as POST', async () => {
  await call(TOKEN, { method: 'POST', headers: { Authorization: 'ApiKey k' } })
  expect(upstream.mock.calls[0][0]).toBe(BASE + TOKEN)
  expect(upstream.mock.calls[0][1].method).toBe('POST')
})

it('GET on the token path is refused', async () => {
  const res = await call(TOKEN)
  expect(res.status).toBe(404)
  expect(upstream).not.toHaveBeenCalled()
})

it('unlisted path is refused', async () => {
  const res = await call('/userprofile-service/userprofile/settings')
  expect(res.status).toBe(404)
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  expect(upstream).not.toHaveBeenCalled()
})

it('an unreachable upstream answers 502 with CORS headers', async () => {
  upstream.mockRejectedValue(new Error('boom'))
  const res = await call('/usersummary-service/v2/dailysummaries')
  expect(res.status).toBe(502)
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  expect(res.headers.get('Cache-Control')).toBe('no-store')
})

it('upstream error keeps its status and gets CORS headers', async () => {
  upstream.mockResolvedValue(new Response('no', { status: 401 }))
  const res = await call('/usersummary-service/v2/dailysummaries?startDate=2026-01-01&endDate=2026-01-07')
  expect(res.status).toBe(401)
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
})
