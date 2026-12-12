import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function openToday(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(
    page.getByRole('button', { name: 'Something changed' }).or(page.getByRole('heading', { name: 'Nothing is planned yet.' })),
  ).toBeVisible();
}

async function loadSampleDay(page: Page, name = 'Lecture runs 45 minutes over') {
  await page.getByRole('button', { name: 'Try an example day' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const card = dialog.locator('.card', { has: page.getByText(name, { exact: true }) });
  await card.getByRole('button', { name: 'Just load the day' }).click();
  await expect(page.getByText('Example day — not your real schedule')).toBeVisible();
}

async function startSample(page: Page, name = 'Lecture runs 45 minutes over') {
  await page.getByRole('button', { name: /Try (an|another) example/ }).click();
  const dialog = page.getByRole('dialog');
  const card = dialog.locator('.card', { has: page.getByText(name, { exact: true }) });
  await card.getByRole('button', { name: 'Start this example' }).click();
  await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
}

async function toReview(page: Page) {
  const longer = page.getByRole('button', { name: /This is taking longer/ });
  if (await longer.isVisible().catch(() => false)) await longer.click();
  await page.getByRole('button', { name: 'Find a way forward' }).click();
  await expect(page.getByRole('heading', { name: 'Here is a way forward' })).toBeVisible();
}

test('welcomes a new person, starts a sample day, and persists it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'When plans change, find your next step.' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip introduction' }).click();
  await expect(page.getByText('Nothing is planned yet.')).toBeVisible();

  await loadSampleDay(page);
  await expect(page.getByText(/example time/)).toBeVisible();
  const heading = await page.getByRole('heading', { level: 1 }).first().textContent();
  await page.reload();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  await expect(page.getByText('Example day — not your real schedule')).toBeVisible();
  expect(await page.getByRole('heading', { level: 1 }).first().textContent()).toBe(heading);
});

test('guided recovery shows one plan, applies it, and can be undone', async ({ page }) => {
  await openToday(page);
  await startSample(page);
  await toReview(page);

  await expect(page.getByText('Recommended plan')).toBeVisible();
  await expect(page.getByText('Show other options', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What changes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stays unchanged' })).toBeVisible();

  const use = page.getByRole('button', { name: /Use this (partial )?plan/ });
  await expect(use).toBeEnabled();
  await use.click();
  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your next step' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('Plan updated', { exact: true })).toHaveCount(0);
});

test('unknown duration shows guidance instead of invented times', async ({ page }) => {
  await openToday(page);
  await startSample(page);
  const longer = page.getByRole('button', { name: /This is taking longer/ });
  if (await longer.isVisible().catch(() => false)) await longer.click();
  await page.getByRole('button', { name: "I don't know yet" }).click();
  await page.getByRole('button', { name: 'Find a way forward' }).click();
  await expect(page.getByRole('heading', { name: 'What we know' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /still in progress/ })).toBeVisible();
  await expect(page.getByText('save and check later', { exact: false })).toBeVisible();
  await expect(page.getByText('Here is a way forward')).toHaveCount(0);
});

test('one-step gives one main action and no countdown', async ({ page }) => {
  await openToday(page);
  await loadSampleDay(page);
  await page.getByRole('button', { name: 'One step' }).click();
  await expect(page.getByText('One step at a time', { exact: true })).toBeVisible();
  const primary = page.locator('.one-step-primary');
  await expect(primary).toHaveText(/Mark as done/);
  await primary.click();
  await expect(page.locator('.one-step-primary')).not.toHaveText(/Mark as done/);
  await expect(page.getByText(/countdown/)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
});

test('calm mode turns off decoration and persists', async ({ page }) => {
  await openToday(page);
  await page.getByRole('button', { name: 'Calm off' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-calm', 'true');
  await expect(page.locator('.bg-deco')).toBeHidden();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-calm', 'true');
  await expect(page.getByRole('button', { name: 'Calm on' })).toBeVisible();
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
  await openToday(page);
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
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  await expect(page.getByText('Example day — not your real schedule')).toBeVisible();
  await context.setOffline(false);
});

test('shows history with the recovery revision', async ({ page }) => {
  await openToday(page);
  await startSample(page);
  await toReview(page);
  await page.getByRole('button', { name: /Use this (partial )?plan/ }).click();
  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await page.goto('/history');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/History/i);
  await expect(page.getByText(/Recovery|recovery/).first()).toBeVisible();
});

for (const width of [320, 390, 430, 768, 1280]) {
  test(`fits a ${width}px wide screen without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await openToday(page);
    await loadSampleDay(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test('has no serious automated accessibility violations on main screens', async ({ page }) => {
  await openToday(page);
  await loadSampleDay(page);
  const scan = async () => {
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  };

  expect(await scan(), 'Today').toEqual([]);
  await startSample(page);
  expect(await scan(), 'Recovery').toEqual([]);
  await toReview(page);
  expect(await scan(), 'Review').toEqual([]);
  await page.goto('/settings');
  expect(await scan(), 'Settings').toEqual([]);
});
