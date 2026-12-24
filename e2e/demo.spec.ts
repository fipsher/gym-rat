import { expect, press, setUp, test } from './testing'
import type { Locator } from '@playwright/test'

const loaded = (img: Locator) => expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
const file = (img: Locator) => img.evaluate((i: HTMLImageElement) => i.currentSrc.split('/').at(-1))

test('animations and the pictures in lists work offline', async ({ page, context }) => {
  await setUp(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.reload()
  await press(page, /^Dumbbell bench press/)
  const animation = page.getByRole('img', { name: 'Animation: Dumbbell bench press' })
  await loaded(animation)
  expect(await file(animation)).toBe('dumbbell-bench-press.webp')

  await press(page, /Swap exercise/)
  const picture = page.getByRole('button', { name: /^Machine chest press/ }).locator('img')
  await loaded(picture)
  expect(await file(picture)).toBe('machine-chest-press-still.webp')
})

test('a phone that asks for less motion shows a still picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await setUp(page)
  await press(page, /^Dumbbell bench press/)
  const picture = page.getByRole('img', { name: 'Animation: Dumbbell bench press' })
  await loaded(picture)
  expect(await file(picture)).toBe('dumbbell-bench-press-still.webp')
})
