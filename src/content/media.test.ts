import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { exercises } from '../core/catalogue'
import { media } from './media'

test('every exercise has a drawing', () => {
  expect(exercises.filter(e => !media[e.id].length).map(e => e.id)).toEqual([])
})

test('every listed drawing exists and is a plain drawing', () => {
  for (const { id } of exercises) for (const n of media[id]) {
    const file = `public/demo/${id}/${n}.svg`
    expect(existsSync(file), file).toBe(true)
    expect(readFileSync(file, 'utf8'), file).not.toMatch(/<script|href|<foreignObject| on\w+=/i)
  }
})
