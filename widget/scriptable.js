// A stand-in for Scriptable, so that tests run the whole script. It records what the widget draws.
import { widgetScript } from '../src/ui/widgetScript'

class Box {
  constructor(kind, more = {}) { Object.assign(this, { kind, children: [] }, more) }
  add(kind, more) { const x = new Box(kind, more); this.children.push(x); return x }
  addText(text) { if (typeof text !== 'string') throw new TypeError('addText needs a string'); return this.add('text', { text }) }
  addImage(image) { return this.add('image', { image }) }
  addSpacer(length = null) { return this.add('spacer', { length }) }
  addStack() { return this.add('stack') }
  layoutVertically() { this.vertical = true }
  centerAlignContent() { this.centred = true }
  setPadding(...padding) { this.padding = padding }
  setAction(label, { id }) { if (!id) throw new Error('an action needs an id'); Object.assign(this, { label, id }) }
  async presentLarge() { this.presented = true }
  /** Every box in it, itself included. */
  all() { return [this, ...this.children.flatMap(c => c.all())] }
  get words() { return this.all().filter(x => x.kind === 'text').map(x => x.text) }
  /** Names of the actions, without the screen they belong to. */
  get ids() { return this.all().flatMap(x => x.id?.split('|')[1] ?? []) }
}

/** One phone with Scriptable on it. `garmin` answers a request with { status, body }; `answers` are the taps on the alerts. */
export function phone({ garmin = () => ({ status: 500, body: '' }), screen = [390, 844] } = {}) {
  const files = new Map(), keychain = new Map(), requests = [], alerts = []
  const me = { files, keychain, requests, alerts, clipboard: '', answers: [], typed: '', language: 'en' }

  class Alert {
    constructor() { Object.assign(this, { actions: [] }) }
    addAction(name) { this.actions.push(name) }
    addDestructiveAction(name) { this.actions.push(name) }
    addCancelAction() {}
    addSecureTextField() {}
    textFieldValue() { return me.typed }
    async presentAlert() { alerts.push(this.message); return me.answers.shift() ?? 0 }
  }
  class Request {
    constructor(url) { this.url = url }
    async loadString() {
      requests.push(this)
      const { status = 200, body } = await garmin(this)
      this.response = { statusCode: status }
      return body
    }
    async loadImage() { requests.push(this); return { url: this.url } }
  }
  const font = name => points => ({ name, points })
  const world = {
    Alert, Request,
    ListWidget: class extends Box { constructor() { super('widget', { vertical: true }) } },
    Color: Object.assign(class { constructor(hex) { this.hex = hex } }, { dynamic: (light, dark) => ({ hex: light.hex, dark: dark.hex }) }),
    Size: class { constructor(width, height) { Object.assign(this, { width, height }) } },
    Font: { boldSystemFont: font('bold'), semiboldSystemFont: font('semi'), systemFont: font('plain') },
    SFSymbol: { named: name => ({ applyFont() {}, image: { symbol: name } }) },
    Device: { screenSize: () => ({ width: screen[0], height: screen[1] }), language: () => me.language },
    FileManager: { local: () => ({
      documentsDirectory: () => '/documents', joinPath: (a, b) => `${a}/${b}`, fileExists: p => files.has(p),
      readString: p => { if (!files.has(p)) throw new Error('no file'); return files.get(p) }, writeString: (p, x) => files.set(p, x),
      readImage: p => files.get(p), writeImage: (p, x) => files.set(p, x),
    }) },
    Keychain: {
      contains: k => keychain.has(k), set: (k, v) => keychain.set(k, v), remove: k => keychain.delete(k),
      get: k => { if (!keychain.has(k)) throw new Error('no key'); return keychain.get(k) },
    },
    Pasteboard: { copyString: x => { me.clipboard = x }, pasteString: () => me.clipboard || null },
  }
  const AsyncFunction = (async () => {}).constructor
  const run = async (config, args) => {
    let widget = null, completed = false
    const all = { ...world, config, args, Script: { name: () => 'Gym Rat', setWidget: w => { widget = w }, complete: () => { completed = true } } }
    await new AsyncFunction(...Object.keys(all), widgetScript)(...Object.values(all))
    if (!completed) throw new Error('the script did not finish')
    return widget
  }
  let drawn = null
  const draw = async (id, widgetFamily) => {
    const w = await run({ runsInWidget: true, widgetFamily }, { widgetAction: id ? { id } : null, queryParameters: {} })
    if (widgetFamily === 'large') drawn = w
    return w
  }
  /** The widget as it is drawn by itself. */
  me.widget = (widgetFamily = 'large') => draw(null, widgetFamily)
  /** Taps what is drawn now. As on a phone, the script run in the app does not draw it again. */
  me.tap = async (...ids) => {
    for (const id of ids) {
      const control = (drawn ?? await me.widget()).all().find(x => x.id?.endsWith(`|${id}`))
      if (!control) throw new Error(`no control ${id}`)
      await draw(control.id, 'large')
    }
    return drawn
  }
  me.app = async (queryParameters = {}) => run({ runsInWidget: false, runsInApp: true }, { widgetAction: null, queryParameters })
  return me
}
