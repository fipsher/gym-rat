import { expect, press, setUp, tab, test, ticks } from './testing'

test('a workout marked as easy later does not take back what Pain made lighter since', async ({ page }) => {
  await setUp(page)
  const heavy = page.getByRole('listitem').filter({ hasText: 'Incline dumbbell press' })
  const next = async () => {
    await tab(page, 'Calendar').click()
    await press(page, /^Monday 14 December/)
    await press(page, 'Show exercises')
    return Number(/([\d.]+) kg/.exec(await heavy.innerText())![1])
  }
  // The second training day has it: finish the first one, then lift it.
  await ticks(page).first().click()
  await press(page, 'Finish workout')
  const planned = await next()
  await page.clock.setFixedTime(new Date('2026-12-07T12:00:00+02:00'))
  await page.reload()
  await press(page, 'Mark Incline dumbbell press as done')
  await press(page, 'Finish workout')

  // Pain without a ticked set, in the same exercise a workout later.
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00+02:00'))
  await page.reload()
  await press(page, 'Mark Dumbbell bench press as done')
  await press(page, 'Finish workout')
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00+02:00'))
  await page.reload()
  await press(page, /^Incline dumbbell press/)
  await press(page, 'Pain')
  await press(page, 'Back to list')
  await press(page, 'Finish workout')
  await press(page, 'Put it back')
  const value = async () => Number(/([\d.]+) kg/.exec(await page.getByRole('button', { name: /^Incline dumbbell press/ }).innerText())![1])
  const eased = await value()
  expect(eased).toBeLessThan(planned)

  await tab(page, 'Calendar').click()
  await press(page, /^Monday 7 December/)
  await page.getByRole('switch', { name: /Easy workout/ }).click()
  await page.reload()
  await tab(page, 'Today').click()
  expect(await value()).toBe(eased)
})
