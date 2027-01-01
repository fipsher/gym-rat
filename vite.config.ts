import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      // A new version waits for "Update now" (src/ui/Update.tsx) or a full restart; it never switches by itself.
      registerType: 'prompt',
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webp,txt}'] },
      manifest: {
        name: 'Gym Rat',
        short_name: 'Gym Rat',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f4f6f5',
        theme_color: '#f4f6f5',
        icons: [
          { src: 'icons/192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // e2e/ belongs to Playwright.
  test: { include: ['{src,worker,widget}/**/*.test.{ts,tsx,js}'], environment: 'jsdom', globals: false, restoreMocks: true },
})
