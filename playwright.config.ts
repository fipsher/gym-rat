import { defineConfig, devices } from '@playwright/test'

const PORT = 4173

/** Runs the production build on an Android phone: an iPhone browser tab shows the install page first. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: `http://localhost:${PORT}`,
    timezoneId: 'Europe/Kyiv',
    locale: 'en-GB',
    actionTimeout: 5000,
    trace: 'on-first-retry',
  },
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false, // an old server would test an old build
  },
})
