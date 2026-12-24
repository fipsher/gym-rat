import { expect, press, setUp, tab, test } from './testing'
import type { Page } from '@playwright/test'

const BENCH = /^Dumbbell bench press/
const SWAPPED = /You marked Dumbbell bench press with Pain, so the plan now has/

const row = (page: Page, name: RegExp) => page.getByRole('button', { name })
async function markPain(page: Page) {
  await press(page, BENCH)
  await press(page, 'Pain')
  await press(page, 'Back to list')
}
const weightIn = async (page: Page) => Number((await row(page, BENCH).innerText()).match(/([\d.]+) kg/)![1])

test('a painful exercise leaves the plan, survives a reload, and returns lighter when put back', async ({ page }) => {
  await setUp(page)
  const before = await weightIn(page)
  await markPain(page)
  await press(page, 'Finish workout')
  // Nothing was ticked: the plan changes at once and no workout is logged.
  await expect(page.getByText(SWAPPED)).toBeVisible()
  await expect(row(page, BENCH)).toHaveCount(0)
  await page.reload()
  await expect(row(page, BENCH)).toHaveCount(0)
  await press(page, 'Put it back')
  await expect(row(page, BENCH)).toBeVisible()
  expect(await weightIn(page)).toBeLessThan(before)
  await expect(page.getByText(SWAPPED)).toHaveCount(0)
})

test('correcting a painful workout keeps the replacement', async ({ page }) => {
  await setUp(page)
  await press(page, BENCH)
  await press(page, 'Pain')
  await page.getByRole('checkbox', { name: 'Set 1', exact: true }).check()
  await press(page, 'Save checked sets')
  await press(page, 'Finish workout')
  await expect(page.getByText(SWAPPED)).toBeVisible()
  await tab(page, 'Calendar').click()
  await press(page, 'Correct weights and reps')
  await press(page, BENCH)
  await page.getByRole('textbox', { name: 'Set 1 · Weight in kg' }).fill('6')
  await press(page, 'Save')
  await tab(page, 'Today').click()
  await expect(page.getByText(SWAPPED)).toBeVisible()
  await press(page, 'Put it back')
  // The corrected 6 kg, made lighter, is what the plan asks for next time.
  await tab(page, 'Calendar').click()
  await press(page, /^Thursday 10 December/)
  await press(page, 'Show exercises')
  await expect(page.getByRole('listitem').filter({ hasText: 'Dumbbell bench press' })).toContainText(/\D5 kg/)
})
