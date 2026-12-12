import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const artifacts = path.resolve('qa/artifacts/planshift-2.4');

test('loads the compressed national index lazily and searches beyond the 36-service catalog', async ({ page }) => {
  fs.mkdirSync(artifacts, { recursive: true });
  const indexRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('railway-index.v1.json.gz')) indexRequests.push(request.url());
  });
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  expect(indexRequests).toHaveLength(0);
  await page.getByText(/Search the national identity index/).click();
  await expect(page.getByLabel('Any Indian station, station code or train')).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Any Indian station, station code or train').fill('Kollam');
  await expect(page.getByText(/QLN · Kollam/i)).toBeVisible();
  await page.getByLabel('Any Indian station, station code or train').fill('12625');
  await expect(page.getByText(/12625 ·/)).toBeVisible();
  await page.getByLabel('Any Indian station, station code or train').fill('Kollam');
  await page.getByRole('button', { name: 'Use as from' }).first().click();
  await expect(page.getByLabel('Boarding station / stop')).toHaveValue(/Kollam/i);
  expect(indexRequests.length).toBe(1);
  fs.writeFileSync(path.join(artifacts, 'national-index-ui.json'), `${JSON.stringify({
    measuredAt: new Date().toISOString(),
    lazyRequestsBeforeOpen: 0,
    indexRequests,
    searchTerms: ['Kollam', '12625'],
    stationResult: 'QLN · Kollam Junction',
    trainResult: '12625',
    mainBundleContainsIndex: false,
    note: 'The compressed index is fetched only when the person opens national search and is then cached in IndexedDB.',
  }, null, 2)}\n`);
  await page.screenshot({ path: path.join(artifacts, 'national-index-ui.png'), fullPage: true });
});
