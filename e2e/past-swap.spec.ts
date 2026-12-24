import { expect, press, setUp, tab, test } from './testing'

test('a past workout is logged with a swapped exercise, which can then be corrected', async ({ page }) => {
  await setUp(page)
  await tab(page, 'Calendar').click()
  await press(page, /^Wednesday 2 December/)
  await press(page, 'Log workout')
  await press(page, /^Dumbbell bench press/)
  await press(page, /Swap exercise/)
  await expect(page.getByRole('button', { name: 'From now on' })).toHaveCount(0)
  await press(page, /^Machine chest press/)
  await press(page, 'Mark Machine chest press as done')
  await press(page, 'Save')
  const logged = page.getByRole('listitem')
  await expect(logged).toHaveCount(1)
  await expect(logged).toContainText('Machine chest press')

  await press(page, 'Correct weights and reps')
  await press(page, /^Machine chest press/)
  await page.getByRole('textbox', { name: 'Set 1 · Weight in kg' }).fill('35')
  await page.getByRole('textbox', { name: 'Set 2 · Weight in kg' }).fill('35')
  await press(page, 'Save')
  await expect(logged).toContainText('35 kg')

  await page.reload()
  await tab(page, 'Progress').click()
  await expect(page.getByRole('img', { name: /Machine chest press.*35 kg/ })).toBeVisible()
  // The plan keeps its own exercise.
  await tab(page, 'Calendar').click()
  await press(page, /^Thursday 10 December/)
  await press(page, 'Show exercises')
  await expect(page.getByRole('listitem').filter({ hasText: 'Machine chest press' })).toHaveCount(0)
})
