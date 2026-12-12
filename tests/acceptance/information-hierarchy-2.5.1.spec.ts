import { expect, test, type Page } from '@playwright/test';

const DATE_TIME = '2026-12-13T09:50:00+05:30';

async function startClean(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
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

async function addNamedTrain(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Plan a journey' }).click();
  await page.getByLabel('Boarding station / stop').fill('Kasaragod');
  await page.locator('#toName').fill('Kozhikode');
  await page.getByLabel('Service number (optional)').fill('12602');
  await page.getByLabel('Service name (optional)').fill('Malabar Express');
  await page.getByLabel('Scheduled departure').fill('10:00');
  await page.getByLabel('Scheduled arrival').fill('10:30');
  await page.getByLabel('Total time from station to final destination (min)').fill('10');
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
}

async function showDisruptedCalmDay(page: Page): Promise<void> {
  const calmOff = page.getByRole('button', { name: 'Calm off' });
  if (await calmOff.isVisible().catch(() => false)) await calmOff.click();
  await expect(page.getByRole('button', { name: 'Calm on' })).toBeVisible();
  await addMeeting(page);
  await addNamedTrain(page);
  await page.clock.setFixedTime(new Date('2026-12-13T10:35:00+05:30'));
  await page.reload();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  await expect(page.locator('.checkin-card')).toBeVisible();
}

for (const width of [390, 320]) {
  test(`final hierarchy at ${width}px: check-in first, one date control, equal factual actions`, async ({ page }) => {
    await startClean(page, width);
    await showDisruptedCalmDay(page);

    const geometry = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
      const rect = (r: DOMRect | null) => (r ? { top: r.top, bottom: r.bottom, width: r.width } : null);
      return {
        header: rect(box('.screen-header')),
        checkin: rect(box('.checkin-card')),
        create: rect(box('.today-create')),
        dateInputs: document.querySelectorAll('input[type="date"]').length,
        dateInStrip: Boolean(document.querySelector('.date-strip input[type="date"]')),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    expect(geometry.dateInputs).toBe(1);
    expect(geometry.dateInStrip).toBe(true);
    expect(geometry.checkin!.top).toBeGreaterThanOrEqual(geometry.header!.bottom - 1);
    expect(geometry.checkin!.top).toBeLessThan(geometry.create!.top);
    expect(geometry.overflow).toBeLessThanOrEqual(1);

    const card = page.locator('.checkin-card');
    await expect(card.getByRole('heading', { name: /12602 Malabar Express train to Kozhikode/ })).toBeVisible();
    await expect(card.getByText('The scheduled departure has passed. That does not prove you missed it.', { exact: true })).toBeVisible();
    await expect(card.getByText('Full detail')).toBeVisible();

    for (const label of ['I boarded.', 'I missed it.', 'I’m still waiting.', 'It is delayed.', 'Answer later.']) {
      const button = card.getByRole('button', { name: label });
      await expect(button).toBeVisible();
      await expect(button).toHaveClass(/btn-secondary/);
      const box = await button.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThan(0);
    }

    await expect(card.locator('button.btn-primary')).toHaveCount(0);
  });
}

test('notifications occupy their own in-flow row and never cover navigation', async ({ page }) => {
  await startClean(page, 390);
  await addMeeting(page);

  const toast = page.locator('.toast-region');
  await expect(toast).toBeVisible();
  const geometry = await toast.evaluate((element) => {
    const r = element.getBoundingClientRect();
    const nav = document.querySelector('.bottom-nav')!.getBoundingClientRect();
    return {
      position: getComputedStyle(element).position,
      inMain: Boolean(element.closest('main')),
      top: r.top,
      bottom: r.bottom,
      navTop: nav.top,
      scrollY: window.scrollY,
    };
  });

  expect(geometry.position).toBe('static');
  expect(geometry.inMain).toBe(true);
  expect(geometry.top).toBeGreaterThanOrEqual(0);
  expect(geometry.bottom).toBeLessThan(geometry.navTop);
  expect(geometry.scrollY).toBeLessThan(80);
});

test('Undo stays a compact action with safety details behind disclosure', async ({ page }) => {
  await startClean(page, 390);
  await page.getByRole('button', { name: 'Try an example day' }).click();
  const dialog = page.getByRole('dialog');
  const sample = dialog.locator('.card', { has: page.getByText('Lecture runs 45 minutes over', { exact: true }) });
  await sample.getByRole('button', { name: 'Start this example' }).click();

  const longer = page.getByRole('button', { name: /This is taking longer/ });
  if (await longer.isVisible().catch(() => false)) await longer.click();
  await page.getByRole('button', { name: 'Find a way forward' }).click();
  await page.getByRole('button', { name: /Use this (partial )?plan/ }).click();
  await expect(page.getByText('Plan updated', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View my updated day' }).click();

  const strip = page.locator('.undo-strip');
  await expect(strip).toBeVisible();
  await expect(strip.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  const summary = strip.getByLabel('What undo does');
  await expect(summary).toBeVisible();
  await summary.click();
  await expect(strip.getByText(/Your completed work is protected/)).toBeVisible();
  await strip.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(strip).toHaveCount(0);
});
