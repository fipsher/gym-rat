// Sleep, HRV and Body Battery of today, straight from Garmin.

async function send(path, auth, method = 'GET') {
  const r = new Request(GARMIN + path)
  Object.assign(r, { method, timeoutInterval: 10, headers: { Authorization: auth, Accept: method === 'POST' ? '*/*' : 'application/json' } })
  const body = (await r.loadString() ?? '').trim()
  return { status: r.response.statusCode, body }
}

function savedToken() {
  try { return JSON.parse(Keychain.get(TOKEN)) } catch { return {} }
}

async function garminToken(renew) {
  const old = savedToken()
  if (!renew && old.value && Date.now() - old.at < TOKEN_LIFE) return old.value
  if (Date.now() < old.until) throw new Error(old.refused ? 'key' : 'net')
  // Written first, so a widget that iOS stops halfway also waits.
  const pause = (length, more) => Keychain.set(TOKEN, JSON.stringify({ until: Date.now() + length, ...more }))
  pause(TOKEN_PAUSE)
  let answer
  try { answer = await send(TOKEN_PATH, `ApiKey ${Keychain.get(KEY)}`, 'POST') } catch {
    pause(OFFLINE_PAUSE)
    throw new Error('net')
  }
  const { status, body } = answer
  const refused = status === 401 || status === 403
  if (refused || status !== 200 || !body) {
    pause(TOKEN_PAUSE, { refused })
    throw new Error(refused ? 'key' : 'net')
  }
  pause(TOKEN_PAUSE, { at: Date.now(), value: body })
  return body
}

async function getAll(paths) {
  const token = await garminToken(false)
  let answers = await Promise.all(paths.map(p => send(p, `Bearer ${token}`)))
  if (answers.some(a => a.status === 401)) {
    const fresh = await garminToken(true)
    answers = await Promise.all(paths.map(p => send(p, `Bearer ${fresh}`)))
  }
  if (answers.some(a => a.status < 200 || a.status > 299)) throw new Error('net')
  return answers.map(a => (a.body ? JSON.parse(a.body) : null))
}

const real = v => (typeof v === 'number' && v >= 0 ? v : undefined)
const onToday = list => (Array.isArray(list) ? list.find(x => x?.calendarDate === today) : undefined)

/** Today's numbers, at most every half hour. What was there stays when Garmin does not answer. */
async function refreshGarmin(wait = 30 * MINUTE) {
  if (!Keychain.contains(KEY)) { state.garmin = {}; return }
  if (state.garmin.date === today && Date.now() - (state.garmin.at ?? 0) < wait) return
  const range = `startDate=${later(today, -1)}&endDate=${today}`
  let fresh
  try {
    const [summaries, sleep, hrv] = await getAll([
      `/usersummary-service/v2/dailysummaries?${range}`, `/sleep-service/sleep/dailySleepSummariesByDate?${range}`, `/hrv-service/hrv/daily/${later(today, -1)}/${today}`,
    ])
    const day = onToday(hrv?.hrvSummaries), seconds = real(onToday(sleep)?.sleepTimeSeconds)
    fresh = {
      sleepMin: seconds === undefined ? undefined : Math.round(seconds / 60), battery: real(onToday(summaries?.data)?.bodyBattery?.maxValue),
      hrv: real(day?.lastNightAvg), hrvLow: real(day?.baseline?.balancedLow),
    }
  } catch (e) { fresh = { ...(state.garmin.date === today && state.garmin.day), error: e.message === 'key' ? 'key' : 'net' } }
  state.garmin = { date: today, at: Date.now(), day: fresh }
}

/** The poor measures; null while a number is missing. */
function poorRecovery() {
  const day = state.garmin.date === today ? state.garmin.day : undefined
  if (day?.sleepMin === undefined || day.hrv === undefined || day.hrvLow === undefined || day.battery === undefined) return null
  return [...(day.sleepMin < 360 ? ['sleep'] : []), ...(day.hrv < day.hrvLow ? ['hrv'] : []), ...(day.battery < 40 ? ['battery'] : [])]
}
/** The app's own rule: two poor measures of three. */
const easierDay = poor => poor.length >= 2
