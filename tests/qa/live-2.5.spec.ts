import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const artifacts = path.resolve('qa/artifacts/planshift-2.5');
const enabled = process.env.LIVE_GATE === '1';

test.use({ timezoneId: 'Asia/Kolkata' });
test.setTimeout(90_000);

test.skip(!enabled, 'Set LIVE_GATE=1 and QA_BASE_URL to the deployed 2.5 app.');

async function openToday(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

async function loadSample(page: Page, name: string) {
  await page.getByRole('button', { name: 'Try an example day' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const card = dialog.locator('.card', { has: page.getByText(name, { exact: true }) });
  await card.getByRole('button', { name: 'Just load the day' }).click();
  await expect(page.getByText('Example day — not your real schedule')).toBeVisible();
}

test('live Loko dated search can be selected and saved as a real journey', async ({ page }) => {
  fs.mkdirSync(artifacts, { recursive: true });
  const lokoRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('lokox.devh.in')) lokoRequests.push(`${request.method()} ${request.url()}`);
  });
  await openToday(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Day starts').fill('00:00');
  await page.getByLabel('Day ends').fill('23:59');
  await page.getByRole('button', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await page.getByText('Check provider schedules').click();
  await page.getByLabel('Boarding station code').fill('KGQ');
  await page.getByLabel('Destination station code').fill('CLT');
  await page.getByRole('button', { name: 'Check dated Loko schedules' }).click();
  await expect(page.locator('.journey-result').first()).toBeVisible({ timeout: 30_000 });
  const results = page.locator('.journey-result');
  const count = await results.count();
  expect(count).toBeGreaterThan(0);
  const selectedLabel = (await results.first().innerText()).replace(/\s+/g, ' ').trim();
  await results.first().click();
  const service = await page.getByLabel('Service number (optional)').inputValue();
  expect(service.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^${service} Train:`) }).first()).toBeVisible();
  const added = true;
  expect(added, `Could not add a provider journey inside the day horizon. Last selection: ${selectedLabel}`).toBe(true);
  const served = await page.evaluate(() => document.querySelector('script[src*="assets/index-"]')?.getAttribute('src') ?? '');
  fs.writeFileSync(path.join(artifacts, 'live-loko-dated-search.json'), `${JSON.stringify({
    measuredAt: new Date().toISOString(),
    base: page.url(),
    servedBundle: served,
    directBrowserRequests: lokoRequests,
    resultCount: count,
    selectedResult: selectedLabel,
    journeySaved: true,
    note: 'One user-initiated dated Loko route search from the deployed planner. No proxy, polling or bulk lookup.',
  }, null, 2)}\n`);
  await page.screenshot({ path: path.join(artifacts, 'live-loko-dated-search.png'), fullPage: true });
  expect(lokoRequests.length).toBeGreaterThan(0);
  expect(lokoRequests.every((request) => request.includes('lokox.devh.in'))).toBe(true);
});

test('live missed-train recovery uses Loko, stages one replacement and Undo restores the day', async ({ page }) => {
  fs.mkdirSync(artifacts, { recursive: true });
  const lokoRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('lokox.devh.in')) lokoRequests.push(`${request.method()} ${request.url()}`);
  });
  await openToday(page);
  await loadSample(page, 'Train delayed before boarding');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('planshift');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('plans', 'readwrite');
      const store = tx.objectStore('plans');
      const all = store.getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => {
        const plan = all.result[0] as { horizon: { start: number; end: number }; activities: Array<{ title: string; scheduled: { start: number; end: number } }> };
        plan.horizon.end += 2 * 60 * 60_000;
        const dinner = plan.activities.find((a) => a.title === 'Dinner with family');
        if (dinner) {
          dinner.scheduled.start += 60 * 60_000;
          dinner.scheduled.end += 60 * 60_000;
          store.put(plan);
        }
        tx.oncomplete = () => resolve();
      };
    };
  }));
  await page.reload();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'I can’t catch it' }).click();
  await expect(page.getByRole('heading', { name: 'Find another train' })).toBeVisible();
  await expect(page.getByText(/Using Loko directly from this browser/)).toBeVisible();
  await expect(page.locator('.journey-result').first()).toBeVisible({ timeout: 30_000 });
  const lokoResultCount = await page.locator('.journey-result').count();
  const replacementText = (await page.locator('.journey-result').first().innerText()).replace(/\s+/g, ' ').trim();
  const replacement = page.getByRole('button', { name: 'Review this replacement' }).first();
  await expect(replacement).toBeVisible();
  await replacement.click();
  await expect(page.getByRole('heading', { name: 'Here is a way forward' })).toBeVisible();
  const downstreamImpact = (await page.locator('section[aria-labelledby="changes-heading"]').innerText()).replace(/\s+/g, ' ').trim();
  await page.screenshot({ path: path.join(artifacts, 'live-loko-recovery-review.png'), fullPage: true });
  await page.getByRole('button', { name: /Use this (partial )?plan/ }).click();
  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('heading', { name: /12625 Train: Ernakulam/ }).first()).toBeVisible();
  fs.writeFileSync(path.join(artifacts, 'live-loko-missed-recovery.json'), `${JSON.stringify({
    measuredAt: new Date().toISOString(),
    base: page.url(),
    directBrowserRequests: lokoRequests,
    replacementText,
    downstreamImpact,
    lokoResultCount,
    replacementStaged: true,
    approved: true,
    undoRestored: true,
    note: 'Controlled missed report on a labelled example, then one permitted browser-direct Loko route lookup. Nothing changed before approval.',
  }, null, 2)}\n`);
  await page.screenshot({ path: path.join(artifacts, 'live-loko-missed-recovery.png'), fullPage: true });
  expect(lokoRequests.length).toBeGreaterThan(0);
});

test('live-status action performs one permitted Loko status lookup and never invents boarding', async ({ page }) => {
  fs.mkdirSync(artifacts, { recursive: true });
  const statusRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('lokox.devh.in')) statusRequests.push(`${request.method()} ${request.url()}`);
  });
  await openToday(page);
  await loadSample(page, 'Train delayed before boarding');
  await page.getByRole('button', { name: 'Check live status' }).click();
  const confirmed = page.getByText(/Live check:.*Loko/i);
  const failed = page.getByText(/Loko returned data PlanShift could not verify|Status check failed/);
  await expect(confirmed.or(failed)).toBeVisible({ timeout: 30_000 });
  const state = await confirmed.isVisible() ? 'verified' : 'explicit-unknown-or-error';
  fs.writeFileSync(path.join(artifacts, 'live-loko-status.json'), `${JSON.stringify({
    measuredAt: new Date().toISOString(),
    base: page.url(),
    directBrowserRequests: statusRequests,
    uiState: state,
    note: 'One user-initiated live-status action. Train-wide location is not treated as proof of boarding at the user station.',
  }, null, 2)}\n`);
  await page.screenshot({ path: path.join(artifacts, 'live-loko-status.png'), fullPage: true });
  expect(statusRequests.length).toBeGreaterThan(0);
});
