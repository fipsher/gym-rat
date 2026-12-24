import { expect, press, setUp, test, ticks } from './testing'

test('a new user sets up a plan, trains, and finds the workout after a reload', async ({ page }) => {
  await setUp(page)
  await press(page, 'Finish workout')
  await expect(page.getByRole('alert')).toContainText('Nothing is ticked yet')

  await ticks(page).first().click()
  await expect(ticks(page).first()).toHaveAttribute('aria-pressed', 'true')
  await press(page, 'Finish workout')
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible()
  await press(page, 'Undo')
  await expect(ticks(page).first()).toHaveAttribute('aria-pressed', 'true')
})

test('a workout resumes and finishes offline', async ({ page, context }) => {
  await setUp(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await ticks(page).first().click()

  await context.setOffline(true)
  await page.reload()
  await expect(ticks(page).first()).toHaveAttribute('aria-pressed', 'true')
  await ticks(page).nth(1).click()
  await press(page, 'Finish workout')
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible()
})
