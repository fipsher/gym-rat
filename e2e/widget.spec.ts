import { expect, press, setUp, tab, test } from './testing'

test('a workout goes to the widget and comes back after a reload', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await setUp(page)
  await tab(page, 'Me').click()
  await press(page, /^Widget/)
  await expect(page.getByRole('button', { name: 'Copy the script' })).toBeEnabled()
  await press(page, 'Update widget')
  await expect(page.getByText(/^The plan is copied/)).toBeVisible()
  await page.evaluate(async () => {
    const plan = JSON.parse(await navigator.clipboard.readText())
    const items = plan.workouts[0].items.map((i: { id: string; sets: [number, number?][] }) => ({ id: i.id, feedback: 'good', sets: i.sets.map(([amount, weight]) => ({ amount, weight, done: true })) }))
    await navigator.clipboard.writeText(JSON.stringify({ gymRatResult: 1, date: plan.made, day: plan.workouts[0].day, items }))
  })

  await page.reload()
  await press(page, 'Paste workout')
  await expect(page.getByRole('region', { name: 'Workout from the widget' }).getByRole('listitem')).toHaveCount(7)
  await press(page, 'Save workout')
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Update widget' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible()
})
