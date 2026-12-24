import { expect, press, setUp, tab, test } from './testing'

test('an upcoming workout shows how each exercise is performed, also offline', async ({ page, context }) => {
  await setUp(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.reload()
  await tab(page, 'Calendar').click()
  await press(page, /^Thursday 10 December/)
  await press(page, 'Show exercises')
  const rows = page.getByRole('listitem').getByRole('button')
  const count = await rows.count()
  expect(count).toBeGreaterThan(3)
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i)
    await row.scrollIntoViewIfNeeded()
    const place = await row.boundingBox()
    await row.click()
    const details = page.getByRole('dialog')
    const animation = details.getByRole('img', { name: /^Animation: / })
    await expect.poll(() => animation.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
    await expect(details.getByRole('heading', { name: 'How to do it' })).toBeVisible()
    await expect(details.getByText(/^Target \d × /)).toBeVisible()
    const { scrollWidth, clientWidth } = await details.evaluate(d => ({ scrollWidth: d.scrollWidth, clientWidth: d.clientWidth }))
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
    await details.getByRole('button', { name: /Back to list/ }).click()
    await expect(details).toHaveCount(0)
    expect(await row.boundingBox()).toEqual(place) // the list kept its place
  }
})

test('the keyboard stays on the open exercise, and Escape returns to its row', async ({ page }) => {
  await setUp(page)
  await tab(page, 'Calendar').click()
  await press(page, /^Thursday 10 December/)
  await press(page, 'Show exercises')
  await press(page, /^Goblet squat/)
  const details = page.getByRole('dialog', { name: 'Goblet squat' })
  await expect(details).toBeVisible()
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('#root'))).toBe(false)
  }
  await details.getByText('Keep your elbows pointing down').click()
  await page.keyboard.press('Escape')
  await expect(details).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Goblet squat/ })).toBeFocused()
})
