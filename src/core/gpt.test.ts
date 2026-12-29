import { expect, test } from 'vitest'
import { parseAdvice } from './advice'
import { cleanKey, gptError, gptRequest, gptText, readGptKey } from './gpt'

const answer = (text: string, more: object = {}) => ({
  status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text }] }], ...more,
})

test('reads only a stored key that can go in a header', () => {
  expect(readGptKey('{"key":"sk-1"}')).toBe('sk-1')
  for (const raw of [null, '', '{', '{}', '[]', '{"key":""}', '{"key":5}', '{"key":"ключ"}']) expect(readGptKey(raw)).toBeNull()
  expect([cleanKey('  sk-1\n'), cleanKey('sk 1'), cleanKey('sk-“1”')]).toEqual(['sk-1', null, null])
})

test('every object of the schema lists all its fields, as strict mode asks', () => {
  const { store, text } = gptRequest('hi')
  expect(store).toBe(false)
  const check = (s: any): void => {
    if (s.type === 'object') {
      expect(s.required).toEqual(Object.keys(s.properties))
      expect(s.additionalProperties).toBe(false)
      Object.values(s.properties).forEach(check)
    } else if (s.items) check(s.items)
  }
  check(text.format.schema)
})

test('an answer in the schema, with null for what stays, is advice the app reads', () => {
  const text = JSON.stringify({ gymRat: 1, after: 2, note: 'Good.', easier: false, changes: [
    { day: 'fullA', exercise: 'squat', swapFor: null, sets: 4, weight: null, reps: null, seconds: null, why: 'Ready.' },
  ] })
  expect(parseAdvice(gptText(answer(text))!)).toEqual({ ok: true, advice: {
    gymRat: 1, after: 2, note: 'Good.', easier: false, changes: [{ day: 'fullA', exercise: 'squat', sets: 4, why: 'Ready.' }],
  } })
})

test('a refusal, a cut answer and nonsense have no text', () => {
  expect(gptText(answer('{"gymRat":1', { status: 'incomplete' }))).toBeNull()
  expect(gptText({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No.' }] }] })).toBeNull()
  for (const v of [null, 'x', {}, { status: 'completed' }, { status: 'completed', output: [null, { type: 'message' }] }]) expect(gptText(v)).toBeNull()
})

test('tells spent credits from a busy moment', () => {
  const e = (code: string | null, type = 'x') => ({ error: { code, type } })
  expect(gptError(429, e('credit_balance_exhausted', 'insufficient_quota'))).toBe('noCredits')
  expect(gptError(429, e('project_spend_limit_exceeded'))).toBe('noCredits')
  expect(gptError(429, e('rate_limit_exceeded', 'requests'))).toBe('busy')
  expect([401, 403, 404, 429, 500, 503].map(s => gptError(s, null))).toEqual(['keyRefused', 'notAllowed', 'notAllowed', 'busy', 'busy', 'busy'])
})
