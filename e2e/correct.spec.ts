import { expect, press, setUp, tab, test, ticks } from './testing'

test('a mistyped weight is corrected in history, progress and the next workout', async ({ page }) => {
  await setUp(page)
  const weight = (n: number) => page.getByRole('textbox', { name: `Set ${n} · Weight in kg` })
  await press(page, /^Dumbbell bench press/)
  await weight(1).fill('100')
  await weight(2).fill('100')
  await press(page, /Back/)
  await press(page, 'Mark Dumbbell bench press as done')
  await expect(ticks(page).first()).toBeVisible()
  await press(page, 'Finish workout')
  await tab(page, 'Progress').click()
  await expect(page.getByRole('img', { name: /Dumbbell bench press.*100 kg/ })).toBeVisible()

  await tab(page, 'Calendar').click()
  await press(page, 'Correct weights and reps')
  await press(page, /^Dumbbell bench press/)
  await weight(1).fill('10')
  // The buttons above the field need the real layout: they close when the field loses focus.
  await weight(2).fill('12')
  await press(page, 'Set 2 · Less')
  await expect(weight(2)).toHaveValue('10')
  await press(page, 'Save')
  await expect(page.getByText('2 × 6 reps, 10 kg')).toBeVisible()

  await page.reload()
  await tab(page, 'Progress').click()
  await expect(page.getByRole('img', { name: /from 10 kg to 10 kg/ })).toBeVisible()
  await tab(page, 'Calendar').click()
  await press(page, /^Thursday 10 December/)
  await press(page, 'Show exercises')
  await expect(page.getByRole('listitem').filter({ hasText: 'Dumbbell bench press' })).toContainText(/\D10 kg/)
})
