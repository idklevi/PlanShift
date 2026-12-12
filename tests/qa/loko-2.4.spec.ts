import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const artifacts = path.resolve('qa/artifacts/planshift-2.4');

test('Loko direct browser integration returns a dated route without a server proxy', async ({ page }) => {
  fs.mkdirSync(artifacts, { recursive: true });
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('lokox.devh.in') || request.url().includes('/api/transport/journeys/search')) requests.push(request.url());
  });
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await page.getByText('Check provider schedules').click();
  await page.getByLabel('Boarding station code').fill('KGQ');
  await page.getByLabel('Destination station code').fill('CLT');
  await page.getByRole('button', { name: 'Check dated Loko schedules' }).click();
  await expect(page.getByText(/Fresh provider result|Cached provider result/)).toBeVisible({ timeout: 25_000 });
  const resultCount = await page.locator('.journey-result').count();
  expect(resultCount).toBeGreaterThan(0);
  await page.locator('.journey-result').first().click();
  const service = await page.getByLabel('Service number (optional)').inputValue();
  expect(service.length).toBeGreaterThan(0);
  const lokoRequests = requests.filter((url) => url.includes('lokox.devh.in'));
  const serverProxyRequests = requests.filter((url) => url.includes('/api/transport/journeys/search'));
  expect(lokoRequests.length).toBeGreaterThan(0);
  expect(serverProxyRequests).toHaveLength(0);
  fs.writeFileSync(path.join(artifacts, 'loko-live-integration.json'), `${JSON.stringify({
    measuredAt: new Date().toISOString(),
    provider: 'Loko',
    base: 'https://lokox.devh.in',
    userInitiated: true,
    directBrowserRequests: lokoRequests,
    serverProxyRequests,
    datedRouteResults: resultCount,
    selectedServiceNumber: service,
    note: 'One bounded user-initiated route lookup. No polling, bulk scraping, mirroring or backend proxy.',
  }, null, 2)}\n`);
  await page.screenshot({ path: path.join(artifacts, 'loko-live-route.png'), fullPage: true });
});
