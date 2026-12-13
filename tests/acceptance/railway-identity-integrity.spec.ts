import { expect, test, type Page } from '@playwright/test';

const DATE_TIME = '2026-12-13T09:50:00+05:30';

async function startClean(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date(DATE_TIME) });
  await page.goto('/');
  await page.getByText('Your day', { exact: true }).waitFor();
  const intro = page.getByRole('button', { name: 'Skip introduction' });
  if (await intro.isVisible().catch(() => false)) await intro.click();
  await expect(intro).toHaveCount(0);
}

async function addMeeting(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add an activity' }).first().click();
  await page.getByLabel('What do you need to do?').fill('Team meeting');
  await page.getByLabel('When does it start?').fill('12:00');
  await page.getByRole('button', { name: 'Add activity' }).click();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
}

async function openDisrupted(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-13T10:35:00+05:30'));
  await page.reload();
  await expect(page.locator('.checkin-card')).toBeVisible();
}

test('12602 cannot retain a manual Malabar Express name and discloses the conflict', async ({ page }) => {
  await startClean(page);
  await page.getByRole('button', { name: 'Plan a journey' }).click();
  await page.getByLabel('Boarding station / stop').fill('Kasaragod');
  await page.locator('#toName').fill('Kozhikode');
  await page.getByLabel('Service number (optional)').fill('12602');
  await page.getByLabel('Service name (optional)').fill('Malabar Express');

  await expect(page.getByText(/Verified identity: 12602 · Chennai Mail/)).toBeVisible();
  await expect(page.getByText(/Recorded name “Malabar Express” does not match verified train 12602/)).toBeVisible();
  await page.screenshot({ path: 'qa/artifacts/planshift-2.5.1/identity-conflict-planner-2.5.1.png', fullPage: true });

  await page.getByLabel('Scheduled departure').fill('10:00');
  await page.getByLabel('Scheduled arrival').fill('10:30');
  await page.getByLabel('Total time from station to final destination (min)').fill('10');
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();

  await openDisrupted(page);
  const card = page.locator('.checkin-card');
  await expect(card.getByRole('heading', { name: /12602 Chennai Mail train to Kozhikode/ })).toBeVisible();
  await expect(card.getByText(/Recorded name “Malabar Express” does not match verified train 12602/)).toBeVisible();
  await expect(card).not.toContainText('12602 Malabar Express');
  await card.screenshot({ path: 'qa/artifacts/planshift-2.5.1/identity-corrected-checkin-2.5.1.png' });

  await page.goto('/focus');
  await expect(page.getByText(/12602 · Chennai Mail/).first()).toBeVisible();
  await expect(page.getByText(/12602 Malabar Express/)).toHaveCount(0);
});

test('fuzzy Malabar results select 16629 and retain that explicit identity', async ({ page }) => {
  await startClean(page);
  await addMeeting(page);
  await page.getByRole('button', { name: 'Plan a journey' }).click();
  await page.getByLabel('Train number or name').fill('malbar');
  const identity = page.getByRole('button', { name: /16629 · Malabar Express/ }).first();
  await expect(identity).toBeVisible();
  await identity.click();
  await expect(page.getByText(/Chosen identity: 16629 Malabar Express/)).toBeVisible();

  await page.getByLabel('Boarding station on this route').selectOption('CLT');
  await page.getByLabel('Destination after boarding').selectOption('KGQ');
  await page.getByRole('button', { name: 'Use this identity and enter times' }).click();
  await expect(page.getByLabel('Service number (optional)')).toHaveValue('16629');
  await expect(page.getByLabel('Service name (optional)')).toHaveValue('Malabar Express');
  await expect(page.getByText(/Verified identity: 16629 · Malabar Express/)).toBeVisible();

  await page.getByLabel('Scheduled departure').fill('10:00');
  await page.getByLabel('Scheduled arrival').fill('10:30');
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  await openDisrupted(page);
  await expect(page.locator('.checkin-card').getByRole('heading', { name: /16629 Malabar Express train to/ })).toBeVisible();
});

test('a conflicting provider identity cannot display 12602 as Malabar Express', async ({ page }) => {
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
          version: 'identity-conflict-test',
        },
      }),
    });
  });
  await page.route('**/api/transport/trains/search?**', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: { trains: [{ number: '12602', name: 'Malabar Express', type: 'Superfast', source: { code: 'MAQ', name: 'Mangaluru Central' }, destination: { code: 'MAS', name: 'MGR Chennai Central' }, runDays: [], popularity: null, verifiedIdentity: true, provenance: 'live-provider' }] },
        meta: { provider: 'railradar', fetchedAt: Date.now(), cached: false, dataKind: 'schedule' },
      }),
    });
  });

  await startClean(page);
  await page.getByRole('button', { name: 'Plan a journey' }).click();
  await page.getByLabel('Train number or name').fill('12602');
  const providerIdentity = page.getByRole('button', { name: /12602 · Chennai Mail/ }).last();
  await expect(providerIdentity).toBeVisible();
  await expect(providerIdentity).toContainText('Mangaluru Central → MGR Chennai Central');
  await expect(page.getByRole('button', { name: /12602 · Malabar Express/ })).toHaveCount(0);
});
