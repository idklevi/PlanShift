import { expect, test, type Page } from '@playwright/test';

async function loadSampleDay(page: Page, name = 'Lecture overrun') {
  await page.getByRole('button', { name: 'Use a sample day' }).click();
  const card = page.locator('.card', { hasText: name });
  await card.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('button', { name: 'Something changed' })).toBeVisible();
}

async function preparePlan(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Your day')).toBeVisible();
  const empty = page.getByRole('button', { name: 'Use a sample day' });
  if (await empty.isVisible().catch(() => false)) {
    await loadSampleDay(page);
  }
}

test('creates a day from a sample, plans around a delay, and undoes it', async ({ page }) => {
  await page.goto('/');
  await loadSampleDay(page);

  await expect(page.getByText('Synthetic sample day')).toBeVisible();
  await page.getByRole('button', { name: 'Something changed' }).click();

  await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
  await page.getByRole('button', { name: 'I am running late' }).click();
  await page.getByLabel(/Assignment/).check();
  await page.locator('#delayMin').fill('25');
  await page.getByRole('button', { name: 'Calculate options' }).click();

  await expect(page.getByRole('heading', { name: 'What still works today' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Options' })).toBeVisible();
  const accept = page.getByRole('button', { name: /Accept this (partial )?plan/ });
  await expect(accept).toBeEnabled();
  await accept.click();

  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});

test('persists the plan across a reload', async ({ page }) => {
  await page.goto('/');
  await loadSampleDay(page);
  const heading = await page.getByRole('heading', { level: 1 }).first().textContent();
  await page.reload();
  await expect(page.getByText('Your day')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Something changed' })).toBeVisible();
  expect(await page.getByRole('heading', { level: 1 }).first().textContent()).toBe(heading);
});

test('serves the manifest, icons and service worker', async ({ page, request }) => {
  await page.goto('/');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifest = await request.get(manifestHref!);
  expect(manifest.ok()).toBe(true);
  const json = await manifest.json();
  expect(json.name).toContain('PlanShift');
  expect(json.icons.length).toBeGreaterThanOrEqual(2);
  for (const icon of json.icons) {
    const res = await request.get(icon.src);
    expect(res.ok(), icon.src).toBe(true);
  }
  const sw = await request.get('/sw.js');
  expect(sw.ok()).toBe(true);
  expect(await sw.text()).toContain('precache');
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('/');
  await loadSampleDay(page);
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw new Error('no service worker support');
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(() => reject(new Error('service worker not ready')), 30_000)),
    ]);
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
        setTimeout(resolve, 5000);
      });
    }
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Your day')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Something changed' })).toBeVisible();
  await context.setOffline(false);
});

test('fits a 320 px wide phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await loadSampleDay(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('shows history with the recovery revision', async ({ page }) => {
  await page.goto('/');
  await loadSampleDay(page);
  await page.getByRole('button', { name: 'Something changed' }).click();
  await page.getByRole('button', { name: 'I am running late' }).click();
  await page.getByLabel(/Assignment/).check();
  await page.locator('#delayMin').fill('15');
  await page.getByRole('button', { name: 'Calculate options' }).click();
  await page.getByRole('button', { name: /Accept this (partial )?plan/ }).click();
  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await page.goto('/history');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/History/i);
  await expect(page.getByText(/Recovery|recovery/).first()).toBeVisible();
});
