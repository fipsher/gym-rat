// What Scriptable runs: a widget, or the menu in the app.

async function ask(message, buttons) {
  const a = new Alert()
  a.title = 'Gym Rat'
  a.message = message
  buttons.forEach(b => a.addAction(b))
  return a.presentAlert()
}
const say = message => ask(message, [t.ok])

async function copyResults(n) {
  if (!workouts()[n] || !hasResults(n)) return say(t.nothing)
  Pasteboard.copyString(resultText(n))
  state.logs[n].copied = true
  state.screen = {}
  saveState()
  return say(t.results)
}

function readPlan() {
  try {
    const plan = JSON.parse(Pasteboard.pasteString())
    if (plan.gymRatPlan > 1) return 'newer'
    return plan.gymRatPlan === 1 && plan.workouts.length && plan.workouts.every(w => w.items.every(i => i.sets.length && plan.exercises[i.id])) ? plan : null
  } catch { return null }
}

async function loadPlan() {
  const plan = readPlan()
  if (!plan || plan === 'newer') return say(plan ? t.newer : t.notPlan)
  const waiting = workouts().findIndex((_, n) => hasResults(n) && !isSafe(n, plan.saved ?? []))
  if (waiting >= 0 && await ask(t.waiting, [t.copyFirst, t.drop]) === 0) return copyResults(waiting)
  Object.assign(state, { plan, loaded: Date.now(), logs: {}, screen: {} })
  saveState()
  return say(t.loaded)
}

async function setKey() {
  const a = new Alert()
  a.title = t.key
  a.message = t.keyText
  a.addSecureTextField(t.key)
  a.addAction(t.save)
  if (Keychain.contains(KEY)) a.addDestructiveAction(t.removeKey)
  a.addCancelAction(t.close)
  const choice = await a.presentAlert()
  if (choice < 0) return undefined
  const typed = a.textFieldValue(0).trim()
  if (choice === 1) {
    for (const k of [KEY, TOKEN]) if (Keychain.contains(k)) Keychain.remove(k)
    state.garmin = {}
    return saveGarmin()
  }
  if (!typed) return undefined
  // A new key starts without the old one's token; a key that was just refused still has to wait.
  const { refused, until } = savedToken()
  if (refused && Date.now() < until && typed === Keychain.get(KEY)) return say(t.keyPause)
  Keychain.set(KEY, typed)
  Keychain.set(TOKEN, '{}')
  state.garmin = {}
  await refreshGarmin(0)
  saveGarmin()
  const { error } = state.garmin.day ?? {}
  return say(error === 'key' ? t.badKey : error ? t.keyKept : t.keySaved)
}

async function runInApp() {
  const query = args.queryParameters ?? {}
  if (query.do === 'copy') return copyResults(+query.workout)
  if (query.do === 'plan') return loadPlan()
  const choice = await ask(t.menu, [t.load, t.key, t.show, t.close])
  if (choice === 0) return loadPlan()
  if (choice === 1) return setKey()
  if (choice !== 2) return undefined
  await refreshGarmin()
  saveGarmin()
  return (await drawWidget('large')).presentLarge()
}

if (config.runsInWidget) {
  const id = args.widgetAction?.id
  // A tap answers at once: only the refresh button and the timed refresh ask Garmin.
  if (id && !id.endsWith('|refresh')) {
    act(id)
    saveState()
  } else {
    await refreshGarmin(id ? 2 * MINUTE : undefined)
    saveGarmin()
  }
  Script.setWidget(await drawWidget(config.widgetFamily ?? 'large'))
} else await runInApp()
Script.complete()
