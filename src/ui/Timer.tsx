import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { useData } from '../store'
import { Heading } from './common'

export const PREP = 5
const STEP = 5

/** Where a timer started `ms` ago stands. left: whole seconds to go in the phase; part: share of the phase still to go. */
export function timerAt(ms: number, hold: number): { phase: 'prep' | 'hold' | 'done'; left: number; part: number } {
  const s = ms / 1000
  return s < PREP ? { phase: 'prep', left: PREP - Math.floor(s), part: 1 - s / PREP }
    : s < PREP + hold ? { phase: 'hold', left: PREP + hold - Math.floor(s), part: 1 - (s - PREP) / hold }
      : { phase: 'done', left: 0, part: 0 }
}

let audio: AudioContext | null = null
/** Call from a tap: phones only allow sound that a touch started. */
export function wakeAudio() {
  audio ??= globalThis.AudioContext ? new AudioContext() : null
  void audio?.resume()
}
function beep(hz: number, seconds: number) {
  if (!audio) return
  const osc = audio.createOscillator(), gain = audio.createGain()
  osc.frequency.value = hz
  gain.gain.value = 0.4
  osc.connect(gain).connect(audio.destination)
  osc.start()
  osc.stop(audio.currentTime + seconds)
}

/** Full-screen countdown: 5 seconds to get ready, then the hold, with a beep and vibration at each change. */
export function Timer({ seconds: initial, title, autoStart, onClose }: { seconds: number; title: string; autoStart?: boolean; onClose(): void }) {
  const { t, num } = useT()
  const { data, update } = useData()
  const muted = !!data.timerMuted
  const [seconds, setSeconds] = useState(initial)
  const [start, setStart] = useState<number | null>(() => (autoStart ? Date.now() : null))
  const [now, setNow] = useState(() => Date.now())
  const [finished, setFinished] = useState(false)
  const at = start === null ? null : timerAt(now - start, seconds)

  useEffect(() => {
    if (start === null) return
    const tick = setInterval(() => setNow(Date.now()), 50) // from the clock, so a slowed interval cannot drift
    const lock = navigator.wakeLock?.request('screen').catch(() => null)
    return () => { clearInterval(tick); void lock?.then(l => l?.release()) }
  }, [start])

  const key = at && `${at.phase}${at.left}`
  useEffect(() => {
    if (!at) return
    const signal = (hz: number, s: number, ms: number) => { if (!muted) beep(hz, s); navigator.vibrate?.(ms) }
    if (at.phase === 'done') { signal(1320, 0.8, 600); setStart(null); setFinished(true) }
    else if (at.phase === 'hold' && at.left === seconds) signal(1320, 0.5, 300)
    else if (at.phase === 'prep' || at.left <= 3) signal(880, 0.12, 80)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per second shown
  }, [key])

  const go = () => { wakeAudio(); const time = Date.now(); setNow(time); setStart(time); setFinished(false) }
  const adjust = (by: number) => { setSeconds(Math.max(STEP, seconds + by)); setFinished(false) }
  const part = at ? at.part : finished ? 0 : 1
  const label = at ? (at.phase === 'prep' ? t.timer.ready : t.timer.hold) : finished ? t.timer.done : t.timer.set

  return <div className={`timer-screen ${at?.phase ?? ''}`} role="dialog" aria-modal="true" aria-label={title}>
    <button type="button" className="back" onClick={onClose}>‹ {t.back}</button>
    <Heading>{title}</Heading>
    <p className="phase" role="status">{label}</p>
    <div className="pie">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="rest" cx="50" cy="50" r="48" />
        {/* r = 24 with stroke 48 fills the circle, so the dash draws a slice. Length 2π·24 ≈ 150.8. */}
        <circle className="slice" cx="50" cy="50" r="24" strokeDasharray={`${part * 150.8} 150.8`} transform="rotate(-90 50 50)" />
      </svg>
      <b role="timer">{num(at ? at.left : seconds)}</b>
    </div>
    {!at && <div className="weight">
      <button type="button" aria-label={t.timer.less} onClick={() => adjust(-STEP)}>−</button>
      <div><span className="typed">{num(seconds)} {t.secondsShort}</span><span className="muted">{t.timer.length}</span></div>
      <button type="button" aria-label={t.timer.more} onClick={() => adjust(STEP)}>+</button>
    </div>}
    <button type="button" className="main" onClick={at ? () => setStart(null) : go}>{at ? t.timer.stop : finished ? t.timer.again : t.timer.start}</button>
    <button type="button" role="switch" aria-checked={!muted} className="switch" onClick={() => update(d => ({ ...d, timerMuted: !muted }))}>
      <b>{t.timer.sound}</b><i />
    </button>
  </div>
}
