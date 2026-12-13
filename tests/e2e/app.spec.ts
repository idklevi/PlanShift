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

test('creates a manual metro journey without a provider key', async ({ page }) => {
  await openToday(page);
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
  await page.getByRole('button', { name: 'Metro', exact: true }).click();
  await page.getByLabel('Boarding station / stop').fill('Vyttila');
  await page.getByLabel('Destination', { exact: true }).fill('Maharajas College');
  await page.getByLabel('Scheduled departure').fill('09:00');
  await page.getByLabel('Scheduled arrival').fill('09:30');
  await page.getByLabel('Reservation').selectOption('not-required');
  const plannerScan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(
    plannerScan.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    'manual journey planner',
  ).toEqual([]);
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByRole('heading', { name: 'Metro: Vyttila → Maharajas College', exact: true }).first()).toBeVisible();
});

test('adds a Kochi Metro journey from the official timetable with ticket and source labels', async ({ page }) => {
  await openToday(page);
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await page.getByRole('button', { name: 'Metro', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kochi Metro timetable' })).toBeVisible();
  await page.getByLabel('Boarding station', { exact: true }).selectOption('ALVA');
  await page.getByLabel('Destination station').selectOption('EDAP');
  await page.getByLabel('Earliest departure (optional)').fill('09:00');
  await page.getByRole('button', { name: 'Find timetable departures' }).click();
  await expect(page.getByText(/timetable departures — choose one/)).toBeVisible();
  await page.locator('.identity-result').first().click();
  await expect(page.getByLabel('Scheduled departure')).not.toHaveValue('');
  await expect(page.getByText(/not a confirmed ticket|not a confirmed seat/).first()).toBeVisible();
  await expect(page.getByText(/Contains data provided by Kochi Metro Rail Limited/)).toBeVisible();
  await page.getByLabel('Reservation').selectOption('not-required');
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByRole('heading', { name: /Metro: Aluva → Edapally/ }).first()).toBeVisible();
});

test('provider identity search hydrates a dated schedule without committing a plan', async ({ page }) => {
  await page.route('**/api/transport/capabilities', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          transportEnabled: true,
          manualEntryAlwaysAvailable: true,
          providers: [{ id: 'railradar', configured: true, modes: ['train'], liveStatus: true, attribution: { name: 'RailRadar', url: 'https://railradar.in', note: 'Independent provider', officialLinks: [] }, limits: { note: 'quota' } }],
          modes: [{ id: 'train', available: true }],
          version: 'test',
        },
      }),
    });
  });
  await page.route('**/api/transport/trains/search?**', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { trains: [{ number: '12952', name: 'New Delhi - Mumbai Central Tejas Rajdhani Express', type: 'Rajdhani', source: { code: 'NDLS', name: 'New Delhi' }, destination: { code: 'MMCT', name: 'Mumbai Central' }, runDays: ['mon'], popularity: 100, verifiedIdentity: true, provenance: 'live-provider' }] },
        meta: { provider: 'railradar', fetchedAt: Date.now(), cached: false, dataKind: 'schedule' },
      }),
    });
  });
  await page.route('**/api/transport/trains/12952/schedule?**', async (route) => {
    const dep = Date.parse('2026-12-12T16:25:00+05:30');
    const arr = Date.parse('2026-12-13T08:35:00+05:30');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          provider: 'railradar', mode: 'train', serviceNumber: '12952', serviceName: 'New Delhi - Mumbai Central Tejas Rajdhani Express', serviceStartDate: '2026-12-12', runDays: ['mon'], classes: ['3A'],
          from: { code: 'NDLS', name: 'New Delhi' }, to: { code: 'MMCT', name: 'Mumbai Central' },
          stops: [{ id: 's1', mode: 'train', from: { code: 'NDLS', name: 'New Delhi' }, to: { code: 'NDLS', name: 'New Delhi' }, scheduledDeparture: dep, scheduledArrival: null }, { id: 's2', mode: 'train', from: { code: 'MMCT', name: 'Mumbai Central' }, to: { code: 'MMCT', name: 'Mumbai Central' }, scheduledDeparture: null, scheduledArrival: arr }],
          legs: [{ id: 's1', mode: 'train', from: { code: 'NDLS', name: 'New Delhi' }, to: { code: 'MMCT', name: 'Mumbai Central' }, scheduledDeparture: dep, scheduledArrival: arr }],
          segment: { valid: true, fromIndex: 0, toIndex: 1, from: { code: 'NDLS', name: 'New Delhi' }, to: { code: 'MMCT', name: 'Mumbai Central' }, scheduledDeparture: dep, scheduledArrival: arr },
          sourceUrl: 'https://railradar.in/trains/12952',
        },
        meta: { provider: 'railradar', fetchedAt: Date.now(), cached: false, dataKind: 'schedule' },
      }),
    });
  });
  await openToday(page);
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await page.getByLabel('Train number or name').fill('12952');
  await expect(page.getByText(/12952 · New Delhi/)).toBeVisible();
  await page.getByText(/12952 · New Delhi/).click();
  await expect(page.getByLabel('Boarding station / stop')).toHaveValue('New Delhi');
  await expect(page.getByText(/identity and dated schedule loaded/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add journey to today' })).toBeEnabled();
});

test('shows one proactive check-in for an activity starting now', async ({ page }) => {
  // The app stores wall-clock activity times; use a fixed browser-local clock
  // (UTC in CI) five minutes before the activity so every engine agrees.
  await page.clock.install({ time: new Date('2026-12-12T11:55:00Z') });
  await openToday(page);
  await page.getByRole('button', { name: 'Add an activity' }).first().click();
  await page.getByLabel('What do you need to do?').fill('Team meeting');
  await page.getByLabel('When does it start?').fill('12:00');
  await page.getByRole('button', { name: 'Add activity' }).click();
  await expect(page.getByText('Quick check-in · one question')).toBeVisible();
  await expect(page.getByRole('heading', { name: /meeting starting|Has the meeting started/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Join \/ start/ })).toBeVisible();
  await expect(page.locator('.checkin-card')).toHaveCount(1);
});

test('manual journey entry still works offline', async ({ page, context }) => {
  await openToday(page);
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Bus' }).click();
  await page.getByLabel('Boarding station / stop').fill('Kakkanad');
  await page.locator('#toName').fill('Infopark');
  await page.getByLabel('Scheduled departure').fill('10:00');
  await page.getByLabel('Scheduled arrival').fill('10:20');
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByRole('heading', { name: 'Bus: Kakkanad → Infopark', exact: true }).first()).toBeVisible();
  await context.setOffline(false);
});

test('train-delay demo shows a reported delay and a protected connection', async ({ page }) => {
  await openToday(page);
  await loadSampleDay(page, 'Train delayed before boarding');
  await expect(page.getByText('Quick check-in · one question')).toBeVisible();
  await expect(page.getByRole('heading', { name: /delayed by about 25 min/ })).toBeVisible();
  await expect(page.getByText(/expected 16:55/)).toBeVisible();
  await expect(page.getByText(/25 min late/)).toBeVisible();
  await expect(page.getByText('A connection needs checking')).toBeVisible();
  await expect(page.getByText(/fixed and starts before the expected arrival/)).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'), 'train delay check-in').toEqual([]);
});
