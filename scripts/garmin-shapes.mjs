// Records the shape of Garmin's answers (every value replaced) into src/core/garmin-fixtures/.
// Usage: GARMIN_KEY=... node scripts/garmin-shapes.mjs <worker-url>
import { mkdirSync, writeFileSync } from 'node:fs'

const key = process.env.GARMIN_KEY
const base = process.argv[2]?.replace(/\/$/, '')
if (!key || !base) {
  console.error('Usage: GARMIN_KEY=... node scripts/garmin-shapes.mjs <worker-url>')
  process.exit(1)
}

const day = (d) => d.toISOString().slice(0, 10)
const to = new Date()
const [start, end] = [day(new Date(to.getTime() - 6 * 864e5)), day(to)]

function shape(v) {
  if (Array.isArray(v)) return v.slice(0, 1).map(shape)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]))
  if (typeof v === 'number') return 1
  if (typeof v === 'boolean') return true
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return '2026-01-01'
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)) return '2026-01-01 10:00:00'
    return 'x'
  }
  return v
}

async function call(path, auth, method = 'GET') {
  const res = await fetch(base + path, { method, headers: { Authorization: auth, Accept: 'application/json' } })
  if (!res.ok) throw new Error(`${path.split('?')[0]} answered ${res.status}`)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

const dir = new URL('../src/core/garmin-fixtures/', import.meta.url)
mkdirSync(dir, { recursive: true })
const save = (name, data) => writeFileSync(new URL(name + '.json', dir), JSON.stringify(data, null, 2) + '\n')

const answer = await call('/personalapitoken-service/personal-api/personal-api-key/token', `ApiKey ${key}`, 'POST')
const token = typeof answer === 'string' ? answer : (answer?.token ?? answer?.accessToken ?? answer?.access_token)
if (typeof token !== 'string') throw new Error('token answer has no token string')
save('token-ok', { length: token.length, isJwt: /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) })

const range = `startDate=${start}&endDate=${end}`
const calls = {
  summaries: `/usersummary-service/v2/dailysummaries?${range}`,
  sleep: `/sleep-service/sleep/dailySleepSummariesByDate?${range}`,
  hrv: `/hrv-service/hrv/daily/${start}/${end}`,
  activities: `/activitylist-service/activities/search/activities?${range}&limit=20`,
}
for (const [name, path] of Object.entries(calls)) {
  const data = await call(path, `Bearer ${token}`)
  save(name, data === null ? null : shape(data))
  console.log(`${name}: saved`)
}
