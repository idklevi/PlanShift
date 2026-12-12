import { expect, test, type Page } from '@playwright/test';

test.use({ timezoneId: 'Asia/Kolkata' });

const LOKO_CAPABILITIES = {
  success: true,
  data: {
    transportEnabled: false,
    manualEntryAlwaysAvailable: true,
    providers: [
      {
        id: 'loko',
        configured: true,
        execution: 'browser-direct',
        modes: ['train'],
        liveStatus: true,
        attribution: { name: 'Loko', url: 'https://loko.devh.in', note: 'Direct browser request only after a person acts.', officialLinks: [] },
        limits: { note: 'No proxy or polling.' },
      },
      {
        id: 'railradar',
        configured: false,
        execution: 'server',
        modes: ['train'],
        liveStatus: false,
        attribution: { name: 'RailRadar', url: 'https://railradar.in', note: 'Not configured.', officialLinks: [] },
        limits: { note: 'Key required.' },
      },
    ],
    modes: [{ id: 'train', available: true }],
    version: 'test',
  },
};

async function openToday(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(
    page.getByRole('button', { name: 'Something changed' }).or(page.getByRole('heading', { name: 'Nothing is planned yet.' })),
  ).toBeVisible();
}

async function createManualTrain(page: Page) {
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
  await page.getByRole('tab', { name: 'Find a train' }).click();
  const from = page.getByRole('combobox', { name: 'From station or city' });
  await from.fill('Kasaragod');
  await page.getByRole('option', { name: /Kasaragod/ }).first().click();
  const to = page.getByRole('combobox', { name: 'To station or city' });
  await to.fill('Kozhikode');
  await page.getByRole('option', { name: /Kozhikode/ }).first().click();
  await page.getByLabel('Service number (optional)').fill('12602');
  await page.getByLabel('Service name (optional)').fill('Chennai Mail');
  await page.getByLabel('Scheduled departure').fill('19:00');
  await page.getByLabel('Scheduled arrival').fill('20:00');
  await page.getByLabel('Boarding buffer (min)').fill('10');
  await page.getByLabel('Total time from station to final destination (min)').fill('0');
  await page.getByLabel('Reservation').selectOption('not-required');
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByRole('heading', { name: /12602 Train: Kasaragod/ }).last()).toBeVisible();
}

test('missed-train recovery uses Loko when RailRadar is unavailable and stays atomic', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-12T13:35:00Z') });
  await page.route('**/api/transport/capabilities', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(LOKO_CAPABILITIES) });
  });
  const routeBodies: string[] = [];
  await page.route('https://lokox.devh.in/api/v1/search/route', async (route) => {
    routeBodies.push(route.request().postData() ?? '');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        count: 3,
        trains: [
          {
            number: '16649', name: 'Parasuram Express', dep_time: '19:50', duration: '2m', runs_today: true,
            from_stop: { stn_code: 'KGQ', stn_name: 'Kasaragod', day_num: 1 },
            to_stop: { stn_code: 'CLT', stn_name: 'Kozhikode Main', day_num: 1 },
          },
          {
            number: '12602', name: 'Chennai Mail', dep_time: '19:05', duration: '2m', runs_today: true,
            from_stop: { stn_code: 'KGQ', stn_name: 'Kasaragod', day_num: 1 },
            to_stop: { stn_code: 'CLT', stn_name: 'Kozhikode Main', day_num: 1 },
          },
          {
            number: '16650', name: 'Already Departed', dep_time: '00:10', duration: '2h 30m', runs_today: true,
            from_stop: { stn_code: 'KGQ', stn_name: 'Kasaragod', day_num: 1 },
            to_stop: { stn_code: 'CLT', stn_name: 'Kozhikode Main', day_num: 1 },
          },
        ],
        date: '2026-12-12',
      }),
    });
  });

  await openToday(page);
  await createManualTrain(page);
  await page.getByRole('button', { name: 'I missed it' }).first().click();
  await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Find another train' })).toBeVisible();
  await expect(page.getByText('Using Loko directly from this browser')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recommended replacement' })).toBeVisible();
  await expect(page.getByText(/16649 Parasuram Express/)).toBeVisible();
  await expect(page.getByText(/departed, unreachable or otherwise ineligible/)).toBeVisible();
  expect(routeBodies).toHaveLength(1);
  expect(routeBodies[0]).toContain('KGQ');
  expect(routeBodies[0]).toContain('CLT');

  await page.getByRole('button', { name: 'Review this replacement' }).click();
  await expect(page.getByRole('heading', { name: 'Here is a way forward' })).toBeVisible();
  await expect(page.getByText(/16649 Train: Kasaragod/).first()).toBeVisible();
  await page.getByRole('button', { name: /Use this (partial )?plan/ }).click();
  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await expect(page.getByText(/16649 Train: Kasaragod/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('heading', { name: /12602 Train: Kasaragod/ }).last()).toBeVisible();
});

test('live-status button uses Loko through the manager and shows explicit unknowns', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-12T10:30:00Z') });
  await page.route('**/api/transport/capabilities', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(LOKO_CAPABILITIES) });
  });
  await page.route('https://lokox.devh.in/api/v1/train/live/status', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        train_name: 'Kerala Express',
        start_date: '12-12-2026',
        lastUpdateIsoDate: '2026-12-12T16:10:00+05:30',
        curStn: 'ERS',
        eta: false,
        days_schedule: [
          {
            station_code: 'ERS', sch_departure_time: '16:30', sch_departure_tm: 1797073200,
            actual_departure_time: '16:55', actual_departure_tm: 1797074700, delay_in_departure: 25,
            departed: true, platform: '4', updated_at: '2026-12-12T16:50:00+05:30',
          },
          {
            station_code: 'KTYM', sch_arrival_time: '18:30', sch_arrival_tm: 1797080400,
            departed: false, platform: '1',
          },
        ],
      }),
    });
  });

  await openToday(page);
  await page.getByRole('button', { name: 'Try an example day' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const card = dialog.locator('.card', { has: page.getByText('Train delayed before boarding', { exact: true }) });
  await card.getByRole('button', { name: 'Just load the day' }).click();
  await expect(page.getByText('Example day — not your real schedule')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check live status' })).toBeVisible();
  await page.getByRole('button', { name: 'Check live status' }).click();
  await expect(page.getByText(/Live check:.*Loko/i)).toBeVisible();
  await expect(page.getByText(/boarding at Ernakulam Junction: departure reported/)).toBeVisible();
  await expect(page.getByText(/Last reported station ERS/)).toBeVisible();
  await expect(page.getByText(/Provider timestamp/)).toBeVisible();
  await expect(page.getByText(/Loko returned data PlanShift could not verify|Status check failed/)).toHaveCount(0);
});
