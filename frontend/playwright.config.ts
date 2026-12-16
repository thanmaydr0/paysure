import { defineConfig, devices } from '@playwright/test';

const usePreview = process.env.PLAYWRIGHT_USE_PREVIEW === '1';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: usePreview
      ? 'npx vite preview --host localhost --port 5173 --strictPort'
      : 'npm run dev -- --host localhost --port 5173',
    port: 5173,
    reuseExistingServer: !process.env.CI || process.env.PLAYWRIGHT_REUSE_SERVER === '1',
    timeout: 30_000,
  },
});
