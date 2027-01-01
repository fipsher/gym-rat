// The widget in every size.

const both = (light, dark) => Color.dynamic(new Color(light), new Color(dark))
const C = {
  card: both('#ffffff', '#1a211d'), ink: both('#17201b', '#e6ece8'), muted: both('#56625b', '#a5b2aa'), green: both('#176b45', '#5cc592'), amber: both('#a34708', '#f2ad55'),
  soft: both('#e6f0ea', '#1d3428'), chip: both('#eef2f0', '#252e29'), line: both('#dde3e0', '#35403a'), ring: both('#7d8a83', '#8d9a93'), main: new Color('#176b45'), white: new Color('#ffffff'),
}
const FONTS = { bold: Font.boldSystemFont, semi: Font.semiboldSystemFont, plain: Font.systemFont }

function text(box, words, points, color, font = 'plain') {
  const line = box.addText(words)
  line.font = FONTS[font](points)
  line.textColor = color
  line.lineLimit = 1
  line.minimumScaleFactor = 0.7
  return line
}
function row(box, width, height, gap = 0) {
  const s = box.addStack()
  s.size = new Size(width, height)
  s.centerAlignContent()
  s.spacing = gap
  return s
}
function centred(box, width, height, draw) {
  const line = row(box, width, height)
  line.addSpacer()
  const middle = line.addStack()
  middle.layoutVertically()
  draw(middle)
  line.addSpacer()
  return line
}
function symbol(box, name, points, color) {
  const s = SFSymbol.named(name)
  s.applyFont(Font.semiboldSystemFont(points))
  const image = box.addImage(s.image)
  image.imageSize = new Size(points, points)
  image.tintColor = color
}
function button(box, label, id, { width, height, back = C.chip, color = C.ink, points = 15, border, icon }) {
  const s = row(box, width, height)
  s.backgroundColor = back
  s.cornerRadius = 12
  if (border) { s.borderWidth = 2; s.borderColor = border }
  s.addSpacer()
  if (icon) symbol(s, icon, 16, color)
  else text(s, label, points, color, 'semi')
  s.addSpacer()
  if (id) s.setAction(label, { id: actionId(id) })
  return s
}

/** Points of a large widget by screen height; iOS does not tell the script. */
function largeSize() {
  const h = Math.max(Device.screenSize().width, Device.screenSize().height)
  return h >= 926 ? [364, 382] : h >= 896 ? [360, 376] : h >= 844 ? [338, 354] : h >= 812 ? [329, 345] : h >= 736 ? [348, 357] : [321, 324]
}
const EDGE = 14
const [W, H] = largeSize().map(x => x - 2 * EDGE)

function header(w, { left, title, under, color, right, action }) {
  const top = row(w, W, 36, 8)
  button(top, left[0], left[1], { width: 44, height: 36, icon: 'chevron.left' })
  const middle = centred(top, W - 104, 36, box => {
    const [a, b] = [box.addStack(), box.addStack()]
    for (const [s, words, points, tint, font] of [[a, title, 17, C.ink, 'bold'], [b, under, 13, color, 'plain']]) { s.addSpacer(); text(s, words, points, tint, font); s.addSpacer() }
  })
  if (action) middle.setAction(under, { id: actionId(action) })
  if (right) button(top, right[0], right[1], { width: 44, height: 36, icon: right[2], points: 14 })
  else top.addSpacer(44)
}

/** What the line under the title says, and what a tap on it does. */
function advice(n, log) {
  if (isOld()) return { under: t.old, color: C.amber }
  const day = dayOf(n)
  if (log.items.every(itemDone) && !log.copied) return { under: `${day} · ${t.allDone}`, color: C.green }
  if (day !== t.today || begun(log)) return { under: day, color: C.muted }
  if (log.easier) return { under: t.eased, color: C.green, action: 'easier' }
  const poor = poorRecovery()
  if (poor && easierDay(poor)) return canEase(n) ? { under: t.easier, color: C.amber, action: 'easier' } : { under: poor.map(p => t.poor[p]).join(', '), color: C.amber }
  return poor ? { under: `${day} · ${t.ready}`, color: C.green } : { under: day, color: C.muted }
}

const sameSets = sets => sets.every(s => s.amount === sets[0].amount && s.weight === sets[0].weight)
function doseOf(exercise, { sets, feedback }, planned) {
  const { amount, weight } = sets[0]
  const load = weight === undefined ? '' : `${number(weight)} ${t.kg}`
  const changed = feedback || !sameSets(sets) || planned[0] !== amount || planned[1] !== weight
  const count = `${sets.length} × ${sameSets(sets) ? amount : sets.map(s => s.amount).join('/')}${exercise.unit === 'seconds' ? ` ${t.s}` : ''}`
  if (!changed || !feedback) return load ? `${count}, ${load}` : count
  return `${load || count} · ${t.feedback[feedback]}`
}

function drawList(w, n) {
  const log = logOf(n), workout = workouts()[n]
  header(w, { left: [t.previous, 'go:-'], right: [t.following, 'go:+', 'chevron.right'], title: workout.title, ...advice(n, log) })
  w.addSpacer(4)
  const room = H - 36 - 38 - 12, most = Math.floor(room / 30)
  const paged = log.items.length > most, perPage = paged ? most - 1 : most
  const pages = Math.ceil(log.items.length / perPage), page = Math.min(state.screen.page ?? 0, pages - 1)
  const shown = log.items.slice(page * perPage, (page + 1) * perPage)
  const height = Math.min(39, Math.floor(room / (shown.length + (paged ? 1 : 0))))
  shown.forEach((item, k) => {
    const i = page * perPage + k, exercise = exerciseOf(n, i), done = itemDone(item)
    const line = row(w, W, height)
    const tick = row(line, 34, height)
    symbol(tick, done ? 'checkmark.circle.fill' : item.sets.some(s => s.done) ? 'circle.lefthalf.filled' : 'circle', 24, done ? C.green : C.ring)
    tick.addSpacer()
    tick.setAction(`${t.tick}: ${exercise.name}`, { id: actionId(`tick:${i}`) })
    const name = row(line, W - 34, height, 6)
    // A fixed width leaves room for the numbers; a long name takes two lines.
    const long = exercise.name.length > 20, label = row(name, W - 34 - 23 - 104, height)
    text(label, exercise.name, long ? 13 : 15, done ? C.muted : C.ink, 'semi').lineLimit = long ? 2 : 1
    label.addSpacer()
    name.addSpacer()
    text(name, doseOf(exercise, item, workout.items[i].sets[0]), 13, item.feedback === 'pain' ? C.amber : C.muted)
    symbol(name, 'chevron.right', 11, C.ring)
    name.setAction(exercise.name, { id: actionId(`open:${i}`) })
  })
  if (paged) button(w, `${t.more} (${page + 1}/${pages})`, `page:${(page + 1) % pages}`, { width: W, height: height - 2, points: 13 })
  w.addSpacer()
  const foot = row(w, W, 38, 8)
  button(foot, t.refresh, 'refresh', { width: 38, height: 38, icon: 'arrow.clockwise' })
  text(foot, t.of(log.items.filter(itemDone).length, log.items.length), 13, C.muted)
  foot.addSpacer()
  if (!begun(log)) return
  const all = log.items.every(itemDone)
  // Copying needs the app on the screen, so this one is a link.
  const copy = button(foot, log.copied ? `${t.copied} ✓` : t.copy, null, { width: 120, height: 38, back: all && !log.copied ? C.main : C.chip, color: all && !log.copied ? C.white : C.ink })
  copy.url = `scriptable:///run/${encodeURIComponent(Script.name())}?do=copy&workout=${n}`
}

function lastLine(exercise, { last, low, high, sets }) {
  if (!last) return `${t.target}: ${sets.length} × ${high > low ? `${low}–${high}` : sets[0][0]} ${exercise.unit === 'seconds' ? t.s : t.reps}`
  const load = last.weight === undefined ? '' : `, ${number(last.weight)} ${t.kg}`
  return `${t.last}: ${last.sets} × ${last.amount}${load}${last.feedback ? `, ${t.feedback[last.feedback]}` : ''}`
}

function stepper(box, width, label, value, id) {
  const s = box.addStack()
  s.layoutVertically()
  s.size = new Size(width, 62)
  centred(s, width, 16, m => text(m, label, 12, C.muted))
  s.addSpacer(2)
  const line = row(s, width, 44)
  button(line, `${t.less}: ${label}`, `${id}:-`, { width: 44, height: 44, icon: 'minus' })
  centred(line, width - 88, 44, m => text(m, value, 20, C.ink, 'bold'))
  button(line, `${t.plus}: ${label}`, `${id}:+`, { width: 44, height: 44, icon: 'plus' })
}

function drawSets(w, item, at) {
  // More than five sets do not fit side by side: keep the chosen one in view.
  const from = Math.max(0, Math.min(at - 2, item.sets.length - 5))
  const shown = item.sets.slice(from, from + 5), gap = 7
  const width = Math.floor((W - gap * (shown.length - 1)) / shown.length)
  const line = row(w, W, 46, gap)
  shown.forEach((s, k) => {
    const i = from + k
    const chip = centred(line, width, 46, box => {
      const [a, b] = [box.addStack(), box.addStack()]
      a.addSpacer(); text(a, `${shown.length > 3 ? '' : `${t.set} `}${i + 1}${s.done ? ' ✓' : ''}`, 12, C.muted); a.addSpacer()
      b.addSpacer(); text(b, s.weight === undefined ? String(s.amount) : `${number(s.weight)} × ${s.amount}`, 14, C.ink, 'semi'); b.addSpacer()
    })
    chip.cornerRadius = 12
    chip.backgroundColor = s.done ? C.soft : i === at ? C.card : C.chip
    if (i === at) { chip.borderWidth = 2; chip.borderColor = C.green }
    chip.setAction(`${t.set} ${i + 1}`, { id: actionId(`set:${i}`) })
  })
}

function drawExercise(w, n, i) {
  const item = logOf(n).items[i], exercise = exerciseOf(n, i), planned = workouts()[n].items[i]
  const at = Math.min(state.screen.set ?? 0, item.sets.length - 1), set = item.sets[at]
  header(w, { left: [t.back, 'list'], right: [t.info, 'info:on', 'info.circle'], title: exercise.name, under: lastLine(exercise, planned), color: C.muted })
  w.addSpacer()
  drawSets(w, item, at)
  w.addSpacer()
  const line = row(w, W, 62, 14)
  const unit = exercise.unit === 'seconds' ? t.seconds : t.reps
  if (exercise.weight) stepper(line, (W - 14) / 2, { each: t.each, help: t.help, bar: t.kg }[exercise.weight.hold], number(set.weight), 'weight')
  stepper(line, exercise.weight ? (W - 14) / 2 : W, unit, String(set.amount), 'amount')
  w.addSpacer()
  text(w, t.how, 12, C.muted)
  w.addSpacer(3)
  const said = row(w, W, 36, 5)
  for (const f of FEEDBACK) {
    const on = item.feedback === f
    button(said, t.feedback[f], `feedback:${f}`, { width: Math.floor((W - 20) / 5), height: 36, points: 13, back: on ? C.soft : C.card, border: on ? C.green : C.line })
  }
  w.addSpacer()
  const primary = { width: W, height: 42, back: C.main, color: C.white }
  if (itemDone(item) && !state.screen.picked) button(w, nextItem(logOf(n), i) === undefined ? t.back : t.forward, 'next', primary)
  else if (set.done) button(w, t.setUndo(at + 1), 'undo', { width: W, height: 42 })
  else button(w, t.setDone(at + 1), 'done', primary)
}

async function picture(id) {
  const path = inDocuments(`gym-rat-${id}.png`)
  if (files.fileExists(path)) return files.readImage(path)
  try {
    const r = new Request(`${PICTURES}${id}-still.webp`)
    r.timeoutInterval = 6
    const image = await r.loadImage()
    files.writeImage(path, image)
    return image
  } catch { return null }
}

async function drawInfo(w, n, i) {
  const exercise = exerciseOf(n, i)
  const image = await picture(workouts()[n].items[i].id)
  header(w, { left: [t.toExercise, 'info:off'], title: exercise.name, under: exercise.muscles, color: C.muted })
  w.addSpacer()
  if (image) {
    const tips = exercise.tips.length * 34
    const side = Math.max(70, Math.min(140, H - 36 - 42 - 20 - tips))
    centred(w, W, side, box => { box.addImage(image).imageSize = new Size(side, side) })
    w.addSpacer()
  }
  for (const tip of exercise.tips) {
    text(w, `• ${tip}`, 14, C.ink).lineLimit = 2
    w.addSpacer(3)
  }
  w.addSpacer()
  button(w, t.toExercise, 'info:off', { width: W, height: 40 })
}

/** Lines for the small sizes: what to do today, why, and the workout. */
function summary() {
  const n = dueWorkout(), log = logOf(n), day = dayOf(n)
  const numbers = state.garmin.date === today ? state.garmin.day ?? {} : {}
  const trained = doneToday() || Object.values(state.logs).some(x => x.date === today && (x.copied || x.items.every(itemDone)))
  const poor = poorRecovery()
  const line = { title: workouts()[n].title, under: day === t.today ? t.exercises(log.items.length) : day, numbers }
  if (isOld()) return { ...line, head: t.old, why: '', color: C.amber }
  if (trained) return { ...line, head: t.done, why: '', color: C.green }
  if (day !== t.today && day !== t.next) return { ...line, head: t.rest, why: '', color: C.ink }
  const error = !Keychain.contains(KEY) ? t.noKey : numbers.error === 'key' ? t.badKey : t.sync
  if (!poor) return { ...line, head: t.noAdvice, why: error, color: C.ink }
  const why = poor.map(p => t.poor[p]).join(', ') || t.fine
  return easierDay(poor) ? { ...line, head: t.goEasier, why, color: C.amber } : { ...line, head: t.go, why, color: C.green }
}

const hours = min => `${Math.floor(min / 60)}${t.h} ${pad(min % 60)}`
const measures = ({ sleepMin, hrv, hrvLow, battery }) => [
  [t.sleep, sleepMin === undefined ? '–' : hours(sleepMin), sleepMin < 360], [t.hrv, hrv === undefined ? '–' : String(Math.round(hrv)), hrv < hrvLow], [t.battery, battery === undefined ? '–' : String(battery), battery < 40],
]

function drawSummary(w, family) {
  const { head, why, color, title, under, numbers } = summary()
  const lock = family.startsWith('accessory')
  const box = w.addStack()
  const main = box.addStack()
  main.layoutVertically()
  text(main, head, lock ? 14 : 19, lock ? C.white : color, 'bold')
  if (why && !lock) text(main, why, 13, C.muted)
  if (!lock) main.addSpacer()
  text(main, title, lock ? 13 : 16, lock ? C.white : C.ink, 'semi')
  text(main, lock ? measures(numbers).slice(0, 2).map(([name, value]) => `${name} ${value}`).join(' · ') : under, lock ? 12 : 13, lock ? C.white : C.muted)
  if (family !== 'medium') return
  box.addSpacer()
  const side = box.addStack()
  side.layoutVertically()
  side.addSpacer()
  for (const [name, value, low] of measures(numbers)) {
    const line = row(side, 118, 26)
    text(line, name, 13, C.muted)
    line.addSpacer()
    text(line, low ? `${value} ↓` : value, 15, low ? C.amber : C.ink, 'semi')
  }
  side.addSpacer()
}

async function drawWidget(family) {
  const w = new ListWidget()
  const lock = family.startsWith('accessory')
  if (!lock) { w.backgroundColor = C.card; w.setPadding(EDGE, EDGE, EDGE, EDGE) }
  w.refreshAfterDate = new Date(Date.now() + 30 * MINUTE)
  if (!workouts().length) {
    text(w, t.noPlan, lock ? 14 : 19, lock ? C.white : C.ink, 'bold')
    if (!lock) text(w, t.noPlanText, 13, C.muted).lineLimit = 4
    return w
  }
  if (!family.includes('arge')) { drawSummary(w, family); return w }
  const n = shownWorkout(), { item, info } = state.screen
  if (item === undefined || !workouts()[n].items[item]) drawList(w, n)
  else if (info) await drawInfo(w, n, item)
  else drawExercise(w, n, item)
  return w
}
