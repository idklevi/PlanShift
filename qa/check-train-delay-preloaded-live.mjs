import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = 'https://planshift-aswqea7c.manus.space/';
const artifacts = '/home/ubuntu/planshift/qa/artifacts/planshift-2.5.1';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata' });
const out = { base, checks: {}, providerRequests: [], note: 'Live deployed UI. The empty live route response is simulated locally so the fallback path is deterministic; no provider success is claimed.' };
page.on('request', (request) => {
  if (/lokox|railradar|provider/i.test(request.url())) out.providerRequests.push(request.url());
});
try {
  fs.mkdirSync(artifacts, { recursive: true });
  await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Try an example day' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  const card = dialog.locator('.card', { has: page.getByText('Train delayed before boarding', { exact: true }) });
  const start = card.getByRole('button', { name: 'Just load the day', exact: true });
  await start.click();
  await page.getByText('Example day — not your real schedule').waitFor({ timeout: 20000 });

  await page.getByRole('button', { name: 'Something changed' }).click();
  await page.getByRole('button', { name: /^I am running late/ }).click();
  await page.getByRole('radio').first().check();
  await page.getByText('Live disruption recovery', { exact: true }).waitFor({ timeout: 20000 });
  out.checks.preloadedPanel = await page.getByText('Preloaded replacement', { exact: true }).isVisible();
  out.checks.alternativeTrain = await page.getByText('16629 Malabar Express', { exact: false }).first().isVisible();
  out.checks.syntheticLabel = await page.getByText('Example timetable — not live', { exact: true }).isVisible();
  out.checks.noProviderCall = out.providerRequests.length === 0;
  await page.screenshot({ path: `${artifacts}/live-train-delay-preloaded-panel-390.png`, fullPage: true });

  await page.route('**/api/v1/search/route', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ count: 0, trains: [] }),
  }));
  await page.getByRole('button', { name: 'Search live services instead' }).click();
  await page.getByText('No live replacement was returned. Showing the preloaded example timetable so you can still review the recovery flow.').waitFor({ timeout: 20000 });
  out.checks.emptyLiveFallbackNotice = true;
  out.checks.fallbackStillHasTrain = await page.getByText('16629 Malabar Express', { exact: false }).first().isVisible();
  out.checks.fallbackStillSynthetic = await page.getByText('Example timetable — not live', { exact: true }).isVisible();
  await page.screenshot({ path: `${artifacts}/live-train-delay-empty-live-fallback-390.png`, fullPage: true });

  await page.getByRole('button', { name: 'Review this replacement' }).click();
  await page.getByRole('heading', { name: 'Here is a way forward' }).waitFor({ timeout: 20000 });
  const body = await page.locator('body').innerText();
  out.checks.reviewHasReplacement = body.includes('16629');
  out.checks.reviewKeepsDinner = body.includes('Dinner with family');
  await page.screenshot({ path: `${artifacts}/live-train-delay-preloaded-review-390.png`, fullPage: true });

  const use = page.getByRole('button', { name: /Use this (partial )?plan/ });
  out.checks.useEnabled = await use.isEnabled();
  await use.click();
  await page.getByText('Plan updated', { exact: true }).waitFor({ timeout: 20000 });
  out.checks.planApplied = true;
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByText('Plan updated', { exact: true }).waitFor({ state: 'detached', timeout: 20000 });
  out.checks.undoWorks = true;
  out.ok = Object.values(out.checks).every(Boolean);
} catch (error) {
  out.ok = false;
  out.error = String(error);
  await page.screenshot({ path: `${artifacts}/live-train-delay-preloaded-error.png`, fullPage: true }).catch(() => {});
} finally {
  fs.writeFileSync(`${artifacts}/live-train-delay-preloaded.json`, `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  if (!out.ok) process.exit(1);
}
