import { useState } from 'react'
import { parseAdvice, type Advice } from './core/advice'
import { cleanKey, GPT_KEY, GPT_MODEL, gptError, gptRequest, gptText, readGptKey, type GptError } from './core/gpt'

const API = 'https://api.openai.com/v1'
/** GPT thinks before it answers. */
const PATIENCE = 180_000

interface Answer { status: number; ok: boolean; body: unknown }

function load(): string | null {
  try { return readGptKey(localStorage.getItem(GPT_KEY)) } catch { return null }
}

/** Costs nothing. */
const lookUp = (key: string, signal: AbortSignal) => call(key, `/models/${GPT_MODEL}`, signal)

/** Straight from the phone to OpenAI: nothing in between sees the key. Throws a GptError. */
async function call(key: string, path: string, signal: AbortSignal, body?: object): Promise<Answer> {
  try {
    const res = await fetch(API + path, {
      method: body ? 'POST' : 'GET', signal,
      headers: { Authorization: `Bearer ${key}`, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    })
    const text = await res.text()
    let json: unknown = null
    try { json = JSON.parse(text) } catch { /* an error page: the status says enough */ }
    return { status: res.status, ok: res.ok, body: json }
  } catch { throw 'unreachable' }
}

/** OpenAI refuses a question without the CORS header, so the browser hides why. It does send that header for a look-up. */
async function explain(key: string, signal: AbortSignal): Promise<GptError> {
  const { status } = await lookUp(key, signal)
  return status < 400 || status === 403 ? 'unexplained' : gptError(status, null)
}

/** Sends the summary and reads the answer as advice. `cancel` ends the wait. */
export async function askGpt(key: string, prompt: string, cancel: AbortController): Promise<Advice | GptError> {
  const late = setTimeout(() => cancel.abort(), PATIENCE)
  try {
    let res: Answer
    try { res = await call(key, '/responses', cancel.signal, gptRequest(prompt)) } catch (e) {
      if (cancel.signal.aborted) throw e
      return await explain(key, cancel.signal)
    }
    if (!res.ok) return gptError(res.status, res.body)
    const parsed = parseAdvice(gptText(res.body) ?? '')
    return parsed.ok ? parsed.advice : 'noAnswer'
  } catch (e) { return e as GptError } finally { clearTimeout(late) }
}

export function useGpt() {
  const [key, setKey] = useState(load)
  /** Checks the key without spending anything, and saves it unless OpenAI refuses it. */
  const connect = async (typed: string): Promise<GptError | null> => {
    const next = cleanKey(typed)
    if (!next) return 'keyRefused'
    try {
      // A key limited to Responses may not look up models, so only 401 says that the key is wrong.
      const { status } = await lookUp(next, AbortSignal.timeout(15_000))
      if (status === 401) return 'keyRefused'
      if (status === 429 || status >= 500) return 'busy'
    } catch (e) { return e as GptError }
    try { localStorage.setItem(GPT_KEY, JSON.stringify({ key: next })) } catch { return 'notSaved' }
    setKey(next)
    return null
  }
  const disconnect = () => { localStorage.removeItem(GPT_KEY); setKey(null) }
  return { key, connect, disconnect }
}
