import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/qa',
  testMatch: /.*\.spec\.ts/,
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'qa/artifacts/playwright-results.json' }],
  ],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.QA_BASE_URL ?? 'http://127.0.0.1:4176',
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
