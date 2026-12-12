import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/acceptance',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.QA_BASE_URL || 'http://127.0.0.1:4176',
    headless: true,
    timezoneId: 'Asia/Kolkata',
  },
  reporter: [['list'], ['json', { outputFile: 'qa/artifacts/planshift-2.5/acceptance-results.json' }]],
});
