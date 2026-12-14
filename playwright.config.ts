import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  workers: 1,
  timeout: 90000,
  use: {
    baseURL: 'http://127.0.0.1:42861',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    channel: process.env.TM_BROWSER_CHANNEL || undefined,
    launchOptions: {
      args: [
        '--enable-webgl',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  webServer: {
    command:
      'node node_modules/vite/bin/vite.js preview packages/viewer --config packages/viewer/vite.config.ts --host 127.0.0.1 --port 42861 --strictPort',
    url: 'http://127.0.0.1:42861',
    reuseExistingServer: false,
  },
})
