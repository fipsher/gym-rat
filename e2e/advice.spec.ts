import { expect, press, setUp, tab, test, ticks } from './testing'
import type { Page } from '@playwright/test'

/** What the answer below does is worked out from the summary, as Claude does it. */
async function summary(page: Page) {
  await tab(page, 'Progress').click()
  await press(page, 'Copy for Claude')
  await expect(page.getByText('Copied. Paste it into Claude.')).toBeVisible()
  return page.evaluate(() => navigator.clipboard.readText())
}
const row = (page: Page, name: RegExp) => page.getByRole('button', { name })

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.route(/workers\.dev/, route => route.fulfill({ status: 502, body: '' }))
  await page.addInitScript(() => localStorage.setItem('gymrat-garmin',
    JSON.stringify({ key: 'k', fetched: Date.now(), days: { '2026-12-03': { sleepMin: 336, restingHr: 58 } } })))
})

test('Claude’s answer changes the next workout, survives a reload offline, and training goes on from it', async ({ page, context }) => {
  await setUp(page)
  await expect(row(page, /^Dumbbell bench press/)).toContainText(/3 × 6|2 × 6/)
  const text = await summary(page)
  const [, day] = text.match(/- "(\w+)": [^\n]*\n {2}- "dumbbell-bench-press"/)!
  const weight = Number(text.match(/"dumbbell-bench-press": [^\n]*?([\d.]+) kg/)![1])
  const after = Number(text.match(/"after": (\d+)/)![1])
  const answer = { gymRat: 1, after, note: 'Good start. Sleep more.', easier: false, changes: [
    { day, exercise: 'dumbbell-bench-press', weight: weight + 2, reps: 7, why: 'The last sets were easy.' },
    { day, exercise: 'tricep-pushdown', swapFor: 'overhead-tricep-extension', why: 'A longer stretch.' },
  ] }
  await page.evaluate(x => navigator.clipboard.writeText(x), `\`\`\`json\n${JSON.stringify(answer, null, 2)}\n\`\`\``)
  await press(page, 'Paste Claude’s answer')
  await expect(page.getByText('Good start. Sleep more.')).toBeVisible()
  await expect(page.getByText('Triceps pushdown → Overhead triceps extension')).toBeVisible()
  await press(page, 'Apply to my plan')
  await expect(page.getByText(/Your plan is updated/)).toBeVisible()

  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await expect(row(page, /^Dumbbell bench press/)).toContainText(`${weight + 2} kg`)
  await expect(row(page, /^Dumbbell bench press/)).toContainText('7')
  await expect(row(page, /^Overhead triceps extension/)).toBeVisible()
  await expect(row(page, /^Triceps pushdown/)).toHaveCount(0)
  await ticks(page).first().click()
  await press(page, 'Finish workout')
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible()
  // The next summary closes the loop: the workout just done, and one more rep to do.
  const next = await summary(page)
  expect(next).toContain(`"after": ${after + 1}`)
  expect(next).toMatch(new RegExp(`"dumbbell-bench-press": [^\\n]*× 8 reps, ${weight + 2} kg`))
})

test('an easier next workout shows on Today and can be undone', async ({ page }) => {
  await setUp(page)
  await tab(page, 'Progress').click()
  await press(page, 'Paste Claude’s answer')
  await page.getByLabel('Claude’s answer').fill('{"gymRat":1,"easier":true,"changes":[]}')
  await press(page, 'Show the changes')
  await press(page, 'Apply to my plan')
  await tab(page, 'Today').click()
  await expect(page.getByText('Easier today')).toBeVisible()
  await press(page, 'Back to planned')
  await expect(page.getByText('Easier today')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Easier today')).toHaveCount(0)
})
