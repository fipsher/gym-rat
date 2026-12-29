import { expect, press, setUp, tab, test } from './testing'

test('the owner connects GPT, asks it and applies the answer without copying anything', async ({ page }) => {
  let asked = '', weight = 0
  await page.route('https://api.openai.com/**', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: {} })
    asked = route.request().postDataJSON().input
    const day = asked.match(/- "(\w+)": [^\n]*\n {2}- "dumbbell-bench-press"/)![1]
    weight = Number(asked.match(/"dumbbell-bench-press": [^\n]*?([\d.]+) kg/)![1]) + 2
    const text = JSON.stringify({ gymRat: 1, after: 0, note: 'Good start.', easier: false, changes: [
      { day, exercise: 'dumbbell-bench-press', swapFor: null, sets: null, weight, reps: null, seconds: null, why: 'You recover well.' },
    ] })
    await route.fulfill({ json: { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] } })
  })
  await setUp(page)
  await tab(page, 'Me').click()
  await press(page, /^GPT/)
  await page.getByLabel('OpenAI key').fill('sk-test')
  await press(page, 'Connect')
  await expect(page.getByText(/^Connected/)).toBeVisible()

  await page.reload()
  await tab(page, 'Progress').click()
  await press(page, 'Ask GPT')
  await expect(page.getByText('Good start.')).toBeVisible()
  expect(asked).not.toContain('sk-test')
  await press(page, 'Apply to my plan')
  await tab(page, 'Today').click()
  await expect(page.getByRole('button', { name: /^Dumbbell bench press/ })).toContainText(`${weight} kg`)
})
