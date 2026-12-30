import { expect, press, setUp, tab, test, ticks } from './testing'

test('extra exercises are kept offline, saved with the workout and added after it', async ({ page, context }) => {
  await setUp(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  const planned = await ticks(page).count()
  await ticks(page).first().click()
  await press(page, '+ Add an exercise')
  await page.getByRole('searchbox').fill('leg press')
  await press(page, /^Leg press/)
  await page.getByRole('textbox', { name: 'Set 1 · Weight in kg' }).fill('90')
  await press(page, 'Done, back to list')
  await page.reload()
  await expect(ticks(page)).toHaveCount(planned + 1)
  await expect(page.getByRole('button', { name: 'Mark Leg press as done' })).toHaveAttribute('aria-pressed', 'true')
  await press(page, 'Finish workout')

  await press(page, 'Add exercises')
  await press(page, '+ Add an exercise')
  await press(page, /^Calf raise|^Standing calf raise/)
  const { scrollWidth, clientWidth } = await page.locator('main').evaluate(m => ({ scrollWidth: m.scrollWidth, clientWidth: m.clientWidth }))
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  await press(page, 'Save')
  await tab(page, 'Calendar').click()
  const logged = page.getByRole('listitem')
  await expect(logged).toHaveCount(3)
  await expect(logged.nth(1)).toContainText('90 kg')

  // The next workouts are as planned.
  await press(page, /^Thursday 10 December/)
  await press(page, 'Show exercises')
  await expect(page.getByRole('listitem').filter({ hasText: /calf raise/i })).toHaveCount(0)
})
