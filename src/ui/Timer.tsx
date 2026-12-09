import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'

export const PREP = 5

/** Where a timer started `ms` ago stands; left is whole seconds to go in that phase. */
export function timerAt(ms: number, hold: number): { phase: 'prep' | 'hold' | 'done'; left: number } {
  const s = Math.floor(ms / 1000)
  return s < PREP ? { phase: 'prep', left: PREP - s } : s < PREP + hold ? { phase: 'hold', left: PREP + hold - s } : { phase: 'done', left: 0 }
}

function beep(ctx: AudioContext | null, hz: number, seconds: number) {
  if (!ctx) return
  const osc = ctx.createOscillator(), gain = ctx.createGain()
  osc.frequency.value = hz
  gain.gain.value = 0.4
  osc.connect(gain).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + seconds)
}
const vibrate = (ms: number) => navigator.vibrate?.(ms)

/** Countdown for holds: 5 seconds to get ready, then the hold, with beeps and vibration at each change. */
export function Timer({ seconds }: { seconds: number }) {
  const { t, num } = useT()
  const [start, setStart] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [finished, setFinished] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  const at = start === null ? null : timerAt(now - start, seconds)

  useEffect(() => {
    if (start === null) return
    const tick = setInterval(() => setNow(Date.now()), 100) // from the clock, so a slowed interval cannot drift
    const lock = navigator.wakeLock?.request('screen').catch(() => null)
    return () => { clearInterval(tick); void lock?.then(l => l?.release()) }
  }, [start])

  const key = at && `${at.phase}${at.left}`
  useEffect(() => {
    if (!at) return
    const ctx = audio.current
    if (at.phase === 'done') { beep(ctx, 1320, 0.8); vibrate(600); setStart(null); setFinished(true) }
    else if (at.phase === 'hold' && at.left === seconds) { beep(ctx, 1320, 0.5); vibrate(300) }
    else if (at.phase === 'prep' || at.left <= 3) { beep(ctx, 880, 0.12); vibrate(80) }
  }, [key]) // once per second shown

  const go = () => {
    // Created on the tap: phones only allow sound that a touch started.
    audio.current ??= globalThis.AudioContext ? new AudioContext() : null
    void audio.current?.resume()
    const time = Date.now()
    setNow(time); setStart(time); setFinished(false)
  }

  if (!at) return <div className="box timer">
    {finished && <p className="ok" role="status">{t.timer.done}</p>}
    <button type="button" className="choice wide" onClick={go}>{finished ? t.timer.again : t.timer.start(num(seconds))}</button>
  </div>
  return <div className={`box timer ${at.phase}`}>
    <p className="muted">{at.phase === 'prep' ? t.timer.ready : t.timer.hold}</p>
    <b role="timer" aria-live="off">{num(at.left)}</b>
    <button type="button" className="choice wide" onClick={() => setStart(null)}>{t.timer.stop}</button>
  </div>
}
