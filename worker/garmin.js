const UPSTREAM = 'https://personal.connectapi.garmin.com'
const ALLOWED = [
  ['POST', /^\/personalapitoken-service\/personal-api\/personal-api-key\/token$/],
  ['GET', /^\/usersummary-service\/v2\/dailysummaries$/],
  ['GET', /^\/sleep-service\/sleep\/dailySleepSummariesByDate$/],
  ['GET', /^\/hrv-service\/hrv\/daily\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/],
  ['GET', /^\/activitylist-service\/activities\/search\/activities$/],
]

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    if (!origin || !env.ORIGINS.split(',').includes(origin)) return new Response('forbidden', { status: 403 })
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, accept, content-type' },
      })
    }

    const url = new URL(request.url)
    if (!ALLOWED.some(([m, re]) => m === request.method && re.test(url.pathname))) {
      return new Response('not found', { status: 404, headers: cors })
    }

    const headers = new Headers()
    for (const h of ['Authorization', 'Accept']) if (request.headers.has(h)) headers.set(h, request.headers.get(h))
    let res
    try {
      res = await fetch(UPSTREAM + url.pathname + url.search, { method: request.method, headers })
    } catch {
      return new Response('bad gateway', { status: 502, headers: cors })
    }
    const out = new Headers(cors)
    const type = res.headers.get('Content-Type')
    if (type) out.set('Content-Type', type)
    return new Response(res.status === 204 ? null : res.body, { status: res.status, headers: out })
  },
}
