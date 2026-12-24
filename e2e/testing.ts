import { expect, test as base, type Page } from '@playwright/test'

/** Thursday. The page sees this date; timers still run. */
export const NOW = new Date('2026-12-03T12:00:00+02:00')

/** Every test starts on the same day with empty storage, and fails on an uncaught page error. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    await page.clock.setFixedTime(NOW)
    await use(page)
    expect(errors).toEqual([])
  },
})
export { expect }

export const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).click()

export const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true })

/** Goes through Setup as a new user, with Thursday as a gym day, and opens Today. */
export async function setUp(page: Page) {
  await page.goto('/')
  await press(page, 'Start')
  await press(page, 'Male')
  await page.getByLabel('Birthday').fill('1996-01-01')
  await page.getByLabel(/Height/).fill('180')
  await page.getByLabel(/^Weight/).fill('80')
  await press(page, 'Next')
  await press(page, 'Upper body')
  await press(page, /Get stronger/)
  await press(page, 'Next')
  await press(page, 'Next')
  await press(page, 'I don’t know, skip')
  await press(page, 'Gym Mon')
  await press(page, 'Gym Thu')
  await press(page, 'Next')
  await press(page, 'See my calendar')
  await tab(page, 'Today').click()
  await expect(page.getByRole('button', { name: 'Finish workout' })).toBeVisible()
}

/** Ticks of the exercises on Today. */
export const ticks = (page: Page) => page.getByRole('button', { name: /^Mark .+ as done$/ })
