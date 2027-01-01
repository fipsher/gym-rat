// What is saved on the phone, and what a tap changes in it.

const files = FileManager.local()
const inDocuments = name => files.joinPath(files.documentsDirectory(), name)
const STATE = inDocuments('gym-rat-widget.json')

function readState() {
  try { return { logs: {}, screen: {}, garmin: {}, ...JSON.parse(files.readString(STATE)) } } catch { return { logs: {}, screen: {}, garmin: {} } }
}
const saveState = () => files.writeString(STATE, JSON.stringify(state))

const state = readState()
/** Garmin can take seconds to answer. Ticks made meanwhile are in the file already, so only its numbers are added to them. */
function saveGarmin() {
  const { garmin } = state
  for (const k of Object.keys(state)) delete state[k]
  Object.assign(state, readState(), { garmin })
  saveState()
}
const t = WORDS[state.plan?.language] ?? WORDS[Device.language().startsWith('uk') ? 'uk' : 'en']
const pad = n => String(n).padStart(2, '0')
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const later = (date, days) => { const [y, m, d] = date.split('-').map(Number); return isoDate(new Date(y, m - 1, d + days)) }
const weekday = date => { const [y, m, d] = date.split('-').map(Number); return t.days[new Date(y, m - 1, d).getDay()] }
const now = new Date()
const today = isoDate(now)
const number = n => (state.plan?.language === 'uk' ? String(n).replace('.', ',') : String(n))

const workouts = () => state.plan?.workouts ?? []
const freshLog = w => ({ items: w.items.map(i => ({ sets: i.sets.map(([amount, weight]) => ({ amount, weight, done: false })) })) })
const logOf = n => state.logs[n] ?? freshLog(workouts()[n])
const touched = i => i.feedback === 'pain' || i.sets.some(s => s.done)
const itemDone = i => i.sets.every(s => s.done)
const begun = log => log.items.some(touched)
const isOld = () => later(state.plan.made, 14) <= today

/** The workout begun today, or else the first that is not copied. */
function dueWorkout() {
  const begunToday = workouts().findIndex((_, n) => logOf(n).date === today && !logOf(n).copied)
  return begunToday >= 0 ? begunToday : Math.max(0, workouts().findIndex((_, n) => !logOf(n).copied))
}

/** The workout on the screen: the chosen one, or else the one that is due. */
const shownWorkout = () => (workouts()[state.screen.workout] ? state.screen.workout : dueWorkout())

/** Gym Rat had a workout of today when it made the plan. */
const doneToday = () => (state.plan.saved ?? []).some(([date]) => date === today)

/** Missed days move the workouts on, as in the app: the next open workout belongs to the next gym day. */
function dayOf(n) {
  const log = logOf(n)
  if (log.copied) return t.copied
  if (log.date) return log.date === today ? t.today : weekday(log.date)
  const busy = doneToday() || Object.values(state.logs).some(x => x.date === today)
  const days = state.plan.gymDays.filter(d => d >= today && !(busy && d === today))
  const before = workouts().filter((_, i) => i < n && !logOf(i).date).length
  return !days[before] ? t.next : days[before] === today ? t.today : weekday(days[before])
}

const size = ({ step }, v) => step || (v > 10 + 1e-9 ? 2 : 1)
const onGrid = (w, v) => +(Math.floor(v / size(w, v) + 1e-9) * size(w, v)).toFixed(2)
/** The same grid of weights as in the app. */
function stepWeight(w, v, up) {
  if (up) { const floor = onGrid(w, v); return Math.min(500, Math.max(w.least, +(floor + size(w, floor + 1e-8)).toFixed(2))) }
  return v <= w.least ? v : Math.max(w.least, onGrid(w, v - 1e-7))
}

const exerciseOf = (n, i) => state.plan.exercises[workouts()[n].items[i].id]
const canEase = n => !workouts()[n].easier && !begun(logOf(n)) && workouts()[n].items.some(i => !i.cut && i.sets.length > 1)

/** Fewer sets after poor recovery, and back again, while nothing is ticked. Changed weights and reps stay. */
function toggleEasier(n, log) {
  if (!canEase(n)) return false
  log.easier = !log.easier
  log.items.forEach(({ sets }, i) => {
    const planned = workouts()[n].items[i]
    if (planned.cut || planned.sets.length < 2) return
    if (log.easier) sets.pop()
    else sets.push({ ...sets.at(-1) })
  })
  return true
}

function change(item, set, patch) {
  Object.assign(item.sets[set], patch)
  // The sets still to do follow, so a new weight is set once.
  for (const s of item.sets.slice(set + 1)) if (!s.done) Object.assign(s, patch)
}

const openSet = item => Math.max(0, item.sets.findIndex(s => !s.done))

/** The next exercise with a set to do, after this one or from the top. */
function nextItem(log, i) {
  const open = log.items.flatMap((item, k) => (itemDone(item) ? [] : [k]))
  return open.find(k => k > i) ?? open[0]
}

/** True when a result changed. */
function editExercise(name, value, n, log) {
  const { screen } = state
  const item = log.items[screen.item]
  if (!item) return false
  const exercise = exerciseOf(n, screen.item)
  const at = Math.min(screen.set ?? 0, item.sets.length - 1)
  const set = item.sets[at]
  const amountStep = exercise.unit === 'seconds' ? 5 : 1
  if (name === 'weight' && exercise.weight) change(item, at, { weight: stepWeight(exercise.weight, set.weight, value === '+') })
  else if (name === 'amount') change(item, at, { amount: Math.min(999, Math.max(1, set.amount + (value === '+' ? amountStep : -amountStep))) })
  else if (name === 'feedback') item.feedback = item.feedback === value ? undefined : value
  else if (name === 'undo') set.done = false
  else if (name === 'done') {
    set.done = true
    delete screen.picked
    // After the last set it stays, to ask how it was.
    if (!itemDone(item)) screen.set = openSet(item)
  } else return false
  return true
}

/** What is drawn: which plan, workout, exercise and set. */
function screenKey() {
  const { item, set } = state.screen
  return [state.loaded, shownWorkout(), item, set].join('/')
}
const actionId = id => `${screenKey()}|${id}`

/** Taps that only change what is on the screen. */
function move(name, value, n, log) {
  const { page, item } = state.screen, all = workouts().length
  const openItem = i => ({ workout: n, page, ...(log.items[i] && { item: i, set: openSet(log.items[i]) }) })
  if (name === 'go') state.screen = { workout: (n + (value === '+' ? 1 : all - 1)) % all }
  else if (name === 'page') state.screen = { workout: n, page: +value }
  else if (name === 'list') state.screen = { workout: n, page }
  else if (name === 'open') state.screen = openItem(+value)
  else if (name === 'next') state.screen = openItem(nextItem(log, item ?? -1))
  else if (name === 'info') state.screen.info = value === 'on'
  else if (name === 'set') Object.assign(state.screen, { set: +value, picked: true })
  else return false
  return true
}

/** One tap on a control: the screen it was drawn on, and "name" or "name:value". */
function act(tapped) {
  const [drawn, id] = tapped.split('|')
  // The Home Screen can show an old drawing. A tap there must not change another workout, so it only draws the new one.
  if (!workouts().length || !id || drawn !== screenKey()) return
  const [name, value] = id.split(':')
  const n = shownWorkout(), log = logOf(n)
  if (move(name, value, n, log)) return
  if (name === 'tick' && log.items[+value]) {
    const item = log.items[+value], done = !itemDone(item)
    for (const s of item.sets) s.done = done
  } else if (name === 'easier') {
    if (!toggleEasier(n, log)) return
  } else if (!editExercise(name, value, n, log)) return
  // A workout counts for the day it was begun, also after midnight.
  if (!begun(log)) delete log.date
  else log.date ??= today
  // Changed after copying: it has to be copied again.
  delete log.copied
  state.logs[n] = log
}

const hasResults = n => begun(logOf(n))
/** Gym Rat has it: the plan lists the workout. Pain before the first set is never listed, so there a copy has to do. */
function isSafe(n, saved) {
  const log = logOf(n)
  return log.copied && (saved.some(([date, day]) => date === log.date && day === workouts()[n].day) || !log.items.some(i => i.sets.some(s => s.done)))
}
function resultText(n) {
  const log = logOf(n), { day, items, easier } = workouts()[n]
  return JSON.stringify({
    gymRatResult: 1, date: log.date, day, ...((log.easier || easier) && { easier: true }),
    items: log.items.map(({ sets, feedback }, i) => ({ id: items[i].id, sets, feedback })),
  })
}
