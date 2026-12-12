import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('qa/artifacts/planshift-2.5');
const results: Array<Record<string, unknown>> = [];

const capabilities = {
  success: true,
  data: {
    transportEnabled: false,
    manualEntryAlwaysAvailable: true,
    providers: [
      { id: 'loko', configured: true, execution: 'browser-direct', modes: ['train'], liveStatus: true, attribution: { name: 'Loko', url: 'https://loko.devh.in', note: 'Direct browser request only after a person acts.', officialLinks: [] }, limits: { note: 'No proxy or polling.' } },
      { id: 'railradar', configured: false, execution: 'server', modes: ['train'], liveStatus: false, attribution: { name: 'RailRadar', url: 'https://railradar.in', note: 'Not configured.', officialLinks: [] }, limits: { note: 'Key required.' } },
    ],
    modes: [{ id: 'train', available: true }],
    version: 'acceptance-fixture',
  },
};

const routeFixture = {
  count: 2,
  trains: [
    {
      number: '16649', name: 'Parasuram Express', dep_time: '11:20', duration: '30m', runs_today: true,
      from_stop: { stn_code: 'KGQ', stn_name: 'Kasaragod', day_num: 1 },
      to_stop: { stn_code: 'CLT', stn_name: 'Kozhikode Main', day_num: 1 },
    },
    {
      number: '16650', name: 'Already Departed', dep_time: '00:10', duration: '2h 30m', runs_today: true,
      from_stop: { stn_code: 'KGQ', stn_name: 'Kasaragod', day_num: 1 },
      to_stop: { stn_code: 'CLT', stn_name: 'Kozhikode Main', day_num: 1 },
    },
  ],
  date: '2026-12-13',
};

async function mockProviders(page: Page) {
  await page.route('**/api/transport/capabilities', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(capabilities) });
  });
  await page.route('https://lokox.devh.in/api/v1/search/route', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(routeFixture) });
  });
}

async function measureFlow(page: Page, mode: 'standard' | 'calm' | 'one-step') {
  const metrics = { taps: 0, typingCharacters: 0, decisions: 0, repeatedQuestions: 0, navigation: 0, terminologyIssues: [] as string[] };
  const tap = async (locator: ReturnType<Page['locator']>) => { metrics.taps += 1; await locator.click(); };
  const type = async (locator: ReturnType<Page['locator']>, value: string) => { metrics.typingCharacters += value.length; await locator.fill(value); };

  await page.goto('/');
  metrics.navigation += 1;
  await expect(page.getByRole('heading', { name: 'When plans change, find your next step.' })).toBeVisible();
  const intro = page.getByRole('button', { name: 'Skip introduction' });
  if (await intro.isVisible().catch(() => false)) await tap(intro);

  if (mode === 'calm') {
    await tap(page.getByRole('button', { name: 'Calm off' }));
  }

  await tap(page.getByRole('button', { name: 'Add an activity' }).first());
  await type(page.getByLabel('What do you need to do?'), 'Team meeting');
  await type(page.getByLabel('When does it start?'), '12:00');
  await tap(page.getByRole('button', { name: 'Add activity' }));

  if (mode === 'one-step') {
    await tap(page.getByRole('button', { name: 'One step' }));
    metrics.navigation += 1;
    await tap(page.getByRole('button', { name: 'Back to the day' }));
  }

  if (!(await page.getByRole('button', { name: 'Plan a journey' }).first().isVisible().catch(() => false))) {
    await tap(page.getByText(/View full day \(\d+ activities?\)/).first());
    metrics.navigation += 1;
    metrics.terminologyIssues.push('After adding an activity, "Plan a journey" is hidden inside the collapsed "View full day" section; a first-time user must discover the disclosure to add a train.');
  }
  await tap(page.getByRole('button', { name: 'Plan a journey' }).first());
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
  await type(page.getByLabel('Train number or name'), 'Chennai');
  const identity = page.getByRole('button', { name: /12602 · Mangalore Mail/ }).first();
  await expect(identity).toBeVisible();
  metrics.decisions += 1;
  await tap(identity);
  await expect(page.getByText(/Chosen identity: 12602 Mangalore Mail/)).toBeVisible();
  await page.getByLabel('Boarding station on this route').selectOption('KGQ');
  await page.getByLabel('Destination after boarding').selectOption('CLT');
  await tap(page.getByRole('button', { name: 'Use this identity and enter times' }));
  await type(page.getByLabel('Scheduled departure'), '10:00');
  await type(page.getByLabel('Scheduled arrival'), '10:30');
  await page.getByLabel(/Team meeting/).check();
  await type(page.getByLabel('Station exit (min)'), '5');
  await type(page.getByLabel('Walking time (min)'), '5');
  await type(page.getByLabel('Road transfer (min)'), '0');
  await type(page.getByLabel('Accessibility / mobility buffer (min)'), '0');
  await tap(page.getByRole('button', { name: 'Add journey to today' }));
  await expect(page.getByRole('heading', { name: /12602 Train: Kasaragod/ }).last()).toBeVisible();

  await page.clock.setFixedTime(new Date('2026-12-13T10:35:00+05:30'));
  await page.reload();
  metrics.navigation += 1;
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const missed = page.getByRole('button', { name: 'I missed it' }).first();
  if (!(await missed.isVisible().catch(() => false))) {
    metrics.terminologyIssues.push('The missed-train action was not visible after departure without opening another surface.');
  }
  await tap(missed);
  await expect(page.getByRole('heading', { name: 'Find another train' })).toBeVisible();
  await expect(page.getByText(/Using Loko directly from this browser/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recommended replacement' })).toBeVisible();
  await expect(page.getByText(/16649 Parasuram Express/)).toBeVisible();
  metrics.decisions += 1;
  await tap(page.getByRole('button', { name: 'Review this replacement' }).first());
  await expect(page.getByRole('heading', { name: 'Here is a way forward' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What changes' })).toBeVisible();
  await expect(page.getByText(/12602 Train: Kasaragod/).first()).toBeVisible();
  await expect(page.getByText(/16649 Train: Kasaragod/).first()).toBeVisible();
  metrics.decisions += 1;
  await tap(page.getByRole('button', { name: /Use this (partial )?plan/ }));
  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your next step' })).toBeVisible();
  await tap(page.getByRole('button', { name: 'Undo', exact: true }));
  await expect(page.getByRole('heading', { name: /12602 Train: Kasaragod/ }).last()).toBeVisible();

  const repeated = await page.getByText(/Were you able to board|Is your meeting starting|What happened/).count();
  metrics.repeatedQuestions = Math.max(0, repeated - 1);
  if (await page.getByText(/Loko|provider|timetable/).count() > 8) {
    metrics.terminologyIssues.push('Provider/timetable terminology appears repeatedly during first-use recovery.');
  }

  results.push({ mode, completed: true, ...metrics, fixtureData: 'Loko route response mocked; identity, app state and recovery logic are real.' });
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'first-time-ux-2.5.json'), `${JSON.stringify({ release: '2.5', measuredAt: new Date().toISOString(), base: page.url(), note: 'Clean Playwright browser contexts; no saved storage. Loko route response mocked only to make the recovery fixture deterministic.', results }, null, 2)}\n`);
}

test.beforeEach(async ({ page }) => {
  await mockProviders(page);
  await page.clock.install({ time: new Date('2026-12-13T09:50:00+05:30') });
});

test('first-time Standard flow', async ({ page }) => { await measureFlow(page, 'standard'); });
test('first-time Calm flow', async ({ page }) => { await measureFlow(page, 'calm'); });
test('first-time One-Step flow', async ({ page }) => { await measureFlow(page, 'one-step'); });
