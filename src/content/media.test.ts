import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { exercises } from '../core/catalogue'

const read = (name: string) => {
  const file = `public/demo/${name}.webp`
  expect(existsSync(file), file).toBe(true)
  return readFileSync(file)
}
const isWebp = (data: Buffer) => data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP'

test('every exercise has an animation and a still picture', () => {
  for (const { id } of exercises) {
    const moving = read(id), still = read(`${id}-still`)
    expect(isWebp(moving) && moving.includes('ANIM'), id).toBe(true)
    expect(isWebp(still) && !still.includes('ANIM'), `${id}-still`).toBe(true)
  }
})

test('public/demo holds nothing else, because every file there is downloaded for offline use', () => {
  const expected = exercises.flatMap(({ id }) => [`${id}.webp`, `${id}-still.webp`])
  expect(readdirSync('public/demo').sort()).toEqual([...expected, 'LICENSE.txt'].sort())
})
