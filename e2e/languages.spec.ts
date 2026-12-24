import { expect, press, setUp, tab, test } from './testing'

test('every tab fits the phone width in both languages', async ({ page }) => {
  await setUp(page)
  const allTabsFit = async (names: string[]) => {
    for (const name of names) {
      await tab(page, name).click()
      await expect(tab(page, name)).toHaveAttribute('aria-current', 'page')
      const { scrollWidth, clientWidth } = await page.locator('main').evaluate(m => ({ scrollWidth: m.scrollWidth, clientWidth: m.clientWidth }))
      expect(scrollWidth, `${name} scrolls sideways`).toBeLessThanOrEqual(clientWidth)
    }
  }
  await allTabsFit(['Today', 'Calendar', 'Progress', 'Me'])
  await press(page, 'Українська')
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk')
  await allTabsFit(['Сьогодні', 'Календар', 'Прогрес', 'Профіль'])
})
