import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('qa/artifacts/planshift-2.5');
const ROUTES = [
  { id: 'KGQ-CLT', from: 'KGQ', to: 'CLT', label: 'Kasaragod → Kozhikode' },
  { id: 'CAN-ERS', from: 'CAN', to: 'ERS', label: 'Kannur → Ernakulam' },
  { id: 'CLT-KGQ', from: 'CLT', to: 'KGQ', label: 'Kozhikode → Kasaragod' },
  { id: 'ERS-KTYM', from: 'ERS', to: 'KTYM', label: 'Ernakulam Junction → Kottayam' },
  { id: 'SRR-PGT', from: 'SRR', to: 'PGT', label: 'Shoranur → Palakkad' },
];

test('five representative live route searches through the app', async ({ page }) => {
  const results: Array<Record<string, unknown>> = [];
  test.setTimeout(180_000);
  for (const route of ROUTES) {
    await page.goto('/journey/new');
    await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
    await page.getByText('Check provider schedules', { exact: true }).click();
    await page.getByLabel('Boarding station code').fill(route.from);
    await page.getByLabel('Destination station code').fill(route.to);
    const responsePromise = page.waitForResponse(
      (response) => response.url().includes('/api/v1/search/route') && response.request().method() === 'POST',
      { timeout: 30_000 },
    );
    await page.getByRole('button', { name: 'Check dated Loko schedules' }).click();
    const response = await responsePromise;
    const body = await response.json() as { count?: number; trains?: Array<{ number: string; name: string; dep_time?: string; duration?: string; from_stop?: { stn_code?: string }; to_stop?: { stn_code?: string } }> };
    await expect(page.getByText(/Fresh provider result/)).toBeVisible({ timeout: 30_000 });
    const cards = page.locator('.journey-result');
    const cardCount = await cards.count();
    const first = (body.trains ?? []).slice(0, 3).map((train) => ({ number: train.number, name: train.name, departure: train.dep_time ?? null, duration: train.duration ?? null, from: train.from_stop?.stn_code ?? null, to: train.to_stop?.stn_code ?? null }));
    results.push({
      ...route,
      status: response.status(),
      count: body.count ?? body.trains?.length ?? 0,
      renderedCards: cardCount,
      first,
      live: true,
      source: 'Loko browser-direct POST /api/v1/search/route, user-initiated through the app',
    });
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'live-route-acceptance-2.5.json'), `${JSON.stringify({ release: '2.5', measuredAt: new Date().toISOString(), base: page.url(), note: 'Five bounded user-initiated live Loko route searches. No proxy, polling or bulk automation.', results }, null, 2)}\n`);
    await page.waitForTimeout(500);
  }
  expect(results).toHaveLength(5);
  expect(results.every((result) => result.status === 200)).toBe(true);
  expect(results.reduce((sum, result) => sum + Number(result.count), 0)).toBeGreaterThan(0);
});
