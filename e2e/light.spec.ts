import { expect, press, setUp, tab, test, ticks } from './testing'

test('a saved workout marked as easy gives the next weight back and leaves Progress', async ({ page }) => {
  await setUp(page)
  const next = async () => {
    await tab(page, 'Calendar').click()
    await press(page, /^Thursday 10 December/)
    await press(page, 'Show exercises')
    return page.getByRole('listitem').filter({ hasText: 'Dumbbell bench press' }).innerText()
  }
  const planned = await next()
  const weight = (n: number) => page.getByRole('textbox', { name: `Set ${n} · Weight in kg` })
  const easy = page.getByRole('switch', { name: /Easy workout/ })

  await tab(page, 'Today').click()
  await press(page, /^Dumbbell bench press/)
  await weight(1).fill('4')
  await weight(2).fill('4')
  await press(page, /Back/)
  await press(page, 'Mark Dumbbell bench press as done')
  await expect(ticks(page).first()).toBeVisible()
  await press(page, 'Finish workout')
  expect(await next()).not.toBe(planned)

  await press(page, /^Thursday 3 December/)
  await easy.click()
  await page.reload()
  expect(await next()).toBe(planned)
  await press(page, /^Thursday 3 December/)
  await expect(easy).toBeChecked()
  await expect(page.getByText('2 × 6 reps, 4 kg')).toBeVisible()
  await tab(page, 'Progress').click()
  await expect(page.getByText('1 workout', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: /Dumbbell bench press/ })).toHaveCount(0)
})
