import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const artifacts = path.resolve('qa/artifacts/planshift-2.4');

async function readPlans(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('planshift');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const all = db.transaction('plans', 'readonly').objectStore('plans').getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => resolve(all.result as Array<Record<string, unknown>>);
    };
  }));
}

test('persists official transit source, version, retrieval, exactness and expected window', async ({ page }) => {
  fs.mkdirSync(artifacts, { recursive: true });
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await page.getByRole('button', { name: 'Metro', exact: true }).click();
  await page.getByLabel('Boarding station', { exact: true }).selectOption('TPHT');
  await page.getByLabel('Destination station').selectOption('ALVA');
  await page.getByLabel('Earliest departure (optional)').fill('09:00');
  await page.getByRole('button', { name: 'Find timetable departures' }).click();
  await expect(page.getByText(/timetable departures — choose one/)).toBeVisible();
  await page.locator('.identity-result').first().click();
  await expect(page.getByText(/frequency-derived window/)).toBeVisible();
  await expect(page.getByText('Connection check: feasible')).toBeVisible();
  await page.getByLabel('Reservation').selectOption('not-required');
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByRole('heading', { name: /Metro: Tripunithura → Aluva/ })).toBeVisible();

  const plans = await readPlans(page);
  const activities = plans.flatMap((plan) => (plan.activities as Array<Record<string, unknown>>) ?? []);
  const journey = activities.find((activity) => activity.transport && (activity.transport as Record<string, unknown>).mode === 'metro') as Record<string, unknown> | undefined;
  expect(journey).toBeTruthy();
  const transport = journey!.transport as Record<string, unknown>;
  expect(transport.provenance).toBe('official-static');
  expect(transport.operator).toBe('Kochi Metro Rail Limited');
  expect(transport.scheduleQuality).toBe('official-frequency-derived');
  expect(String(transport.scheduleVersion)).toContain('2026-12-12');
  expect(Number(transport.dataRetrievedAt)).toBeGreaterThan(0);
  expect(String(transport.serviceReference)).toContain('kmrl:reverse:TPHT:ALVA');
  expect(Number(transport.expectedDepartureLatest)).toBeGreaterThan(Number(transport.expectedDepartureEarliest));
  expect(Number(transport.expectedArrivalLatest)).toBeGreaterThanOrEqual(Number(transport.expectedArrivalEarliest));
  expect(transport.stale).toBe(true);
  expect(String(transport.uncertaintyNote)).toMatch(/Frequency-derived|frequency-derived/);
  expect(String(transport.attribution)).toContain('Kochi Metro Rail Limited');
  expect(transport.userModified).toBe(true);

  fs.writeFileSync(path.join(artifacts, 'transit-provenance.json'), `${JSON.stringify({ measuredAt: new Date().toISOString(), direction: 'reverse', transport }, null, 2)}\n`);
  await page.screenshot({ path: path.join(artifacts, 'transit-provenance.png'), fullPage: true });
});
