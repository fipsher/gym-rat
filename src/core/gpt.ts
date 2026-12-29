import { isObject } from './checks'

/** The owner's OpenAI key, apart from the app's data so that no backup has it. */
export const GPT_KEY = 'gymrat-gpt'
export const GPT_MODEL = 'gpt-6.2-sol'

export type GptError = 'keyRefused' | 'notAllowed' | 'noCredits' | 'busy' | 'unreachable' | 'noAnswer' | 'unexplained' | 'notSaved'

/** The key as pasted, or null when it cannot be one: a header takes only plain characters. */
export const cleanKey = (typed: string): string | null => (/^[\x21-\x7e]+$/.test(typed.trim()) ? typed.trim() : null)

export function readGptKey(raw: string | null): string | null {
  try {
    const v: unknown = raw && JSON.parse(raw)
    return isObject(v) && typeof v.key === 'string' ? cleanKey(v.key) : null
  } catch { return null }
}

const maybe = (type: string) => ({ type: [type, 'null'] })
const object = (properties: Record<string, object>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })

/** The Advice of advice.ts. OpenAI wants every field present, so one that stays as it is comes as null. */
const ANSWER = object({
  gymRat: { type: 'integer', enum: [1] }, after: { type: 'integer' }, note: { type: 'string' }, easier: { type: 'boolean' },
  changes: {
    type: 'array',
    items: object({
      day: { type: 'string' }, exercise: { type: 'string' }, swapFor: maybe('string'), sets: maybe('integer'),
      weight: maybe('number'), reps: maybe('integer'), seconds: maybe('integer'), why: { type: 'string' },
    }),
  },
})

/** What is sent to the Responses API. store: false, so OpenAI does not keep the answer for later calls. */
export const gptRequest = (prompt: string) => ({
  model: GPT_MODEL,
  store: false,
  reasoning: { effort: 'medium' },
  instructions: 'Answer with the JSON object alone. Give null, never 0, for every field of a change that stays as it is.',
  input: prompt,
  text: { format: { type: 'json_schema', name: 'gym_rat_advice', strict: true, schema: ANSWER } },
})

/** Why OpenAI turned a request down. */
export function gptError(status: number, body: unknown): GptError {
  const error = isObject(body) && isObject(body.error) ? body.error : {}
  if (status === 401) return 'keyRefused'
  if (status === 429) {
    const spent = error.type === 'insufficient_quota' || /credit|quota|spend_limit|usage_limit/.test(String(error.code))
    return spent ? 'noCredits' : 'busy'
  }
  return status >= 500 ? 'busy' : 'notAllowed'
}

/** The text of a finished answer; null when GPT declined or was cut short. */
export function gptText(body: unknown): string | null {
  if (!isObject(body) || body.status !== 'completed' || !Array.isArray(body.output)) return null
  const parts = body.output.flatMap((item: unknown) => (isObject(item) && item.type === 'message' && Array.isArray(item.content) ? item.content : []))
  return parts.flatMap((p: unknown) => (isObject(p) && p.type === 'output_text' && typeof p.text === 'string' ? p.text : [])).join('') || null
}
