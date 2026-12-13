import { expect, test, type Page } from '@playwright/test';

const DATE_TIME = '2026-12-13T09:50:00+05:30';

async function startClean(page: Page): Promise<void> {
  await page.clock.install({ time: new Date(DATE_TIME) });
  await page.goto('/');
  const intro = page.getByRole('button', { name: 'Skip introduction' });
  if (await intro.isVisible().catch(() => false)) await intro.click();
}

async function addMeeting(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add an activity' }).first().click();
  await page.getByLabel('What do you need to do?').fill('Team meeting');
  await page.getByLabel('When does it start?').fill('12:00');
  await page.getByRole('button', { name: 'Add activity' }).click();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
}

async function addManualTrain(page: Page, service: string, departure: string, arrival: string): Promise<void> {
  await page.getByRole('button', { name: 'Plan a journey' }).click();
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
  await page.getByLabel('Boarding station / stop').fill('Kasaragod');
  await page.locator('#toName').fill('Kozhikode');
  await page.getByLabel('Service number (optional)').fill(service);
  await page.getByLabel('Scheduled departure').fill(departure);
  await page.getByLabel('Scheduled arrival').fill(arrival);
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  await expect(page.getByText(new RegExp(`Added “${service} Train:`))).toBeVisible();
}

async function atTime(page: Page, time: string): Promise<void> {
  await page.clock.setFixedTime(new Date(`2026-12-13T${time}:00+05:30`));
  await page.reload();
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
}

async function expectJourneyActions(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'I boarded.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'I missed it.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'I’m still waiting.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'It is delayed.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Answer later.' })).toBeVisible();
}

test('D-037: Plan a journey stays on the primary Today surface for every presentation mode', async ({ page }) => {
  await startClean(page);
  await addMeeting(page);

  const create = page.locator('section[aria-label="Create"]');
  await expect(create.getByRole('button', { name: 'Plan a journey' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan a journey' })).toHaveCount(1);
  await expect(page.locator('details.full-day')).not.toHaveAttribute('open', '');

  await create.getByRole('button', { name: 'Plan a journey' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Calm off' }).click();
  await expect(page.getByRole('button', { name: 'Calm on' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan a journey' })).toBeVisible();

  await page.getByRole('button', { name: 'One step' }).click();
  await page.getByRole('button', { name: 'Back to the day' }).click();
  await expect(page.getByRole('button', { name: 'Plan a journey' })).toBeVisible();

  await page.goto('/settings');
  await page.getByText('Advanced', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /Advanced/ })).toBeChecked();
  await page.goto('/');
  await expect(page.locator('details.full-day')).toHaveAttribute('open', '');
  await expect(create.getByRole('button', { name: 'Plan a journey' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan a journey' })).toHaveCount(1);
});

test('D-037: two journeys can be added from Today without opening View full day', async ({ page }) => {
  await startClean(page);
  await addMeeting(page);
  await addManualTrain(page, '11111', '10:00', '10:30');
  await expect(page.getByRole('button', { name: 'Plan a journey' })).toBeVisible();
  await addManualTrain(page, '22222', '11:00', '11:30');
  await expect(page.locator('details.full-day summary')).toContainText('View full day (3 activities)');
  await expect(page.locator('.upcoming-row').filter({ hasText: '22222 Train:' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Plan a journey' })).toHaveCount(1);
  await expect(page.locator('details.full-day')).not.toHaveAttribute('open', '');
});

test('D-038: Calm shows the missed-train question and all four direct actions after departure', async ({ page }) => {
  await startClean(page);
  await page.getByRole('button', { name: 'Calm off' }).click();
  await addMeeting(page);
  await addManualTrain(page, '12602', '10:00', '10:30');
  await atTime(page, '10:35');
  await expect(page.getByRole('heading', { name: /What happened with your 12602(?: Chennai Mail)? train/ })).toBeVisible();
  await expectJourneyActions(page);
  await expect(page.getByText('The scheduled departure has passed. That does not prove you missed it.', { exact: true })).toBeVisible();
});

test('D-038: boarding and follow-up actions survive every presentation mode', async ({ page }) => {
  await startClean(page);
  await addMeeting(page);
  await addManualTrain(page, '12602', '10:00', '10:30');
  await atTime(page, '10:35');
  await expectJourneyActions(page);

  await page.getByRole('button', { name: 'Calm off' }).click();
  await expectJourneyActions(page);
  await page.getByRole('button', { name: 'One step' }).click();
  await page.getByRole('button', { name: 'Back to the day' }).click();
  await expectJourneyActions(page);
  await page.goto('/settings');
  await page.getByText('Advanced', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /Advanced/ })).toBeChecked();
  await page.goto('/');
  await expectJourneyActions(page);
});

test('D-038: exact, just-before and just-after departure never auto-mark the train missed', async ({ page }) => {
  await startClean(page);
  await addMeeting(page);
  await addManualTrain(page, '12602', '10:00', '10:30');
  for (const time of ['09:59', '10:00', '10:01', '10:31', '11:30']) {
    await atTime(page, time);
    await expectJourneyActions(page);
    await expect(page.getByText(/12602 · (?:Chennai Mail · )?Kasaragod → Kozhikode/).first()).toBeVisible();
  }
});

test('D-038: multiple unresolved journeys are answered one at a time without repeating a report', async ({ page }) => {
  await startClean(page);
  await addMeeting(page);
  await addManualTrain(page, '11111', '09:30', '09:50');
  await addManualTrain(page, '22222', '10:00', '10:30');
  await atTime(page, '10:35');

  await expect(page.getByRole('heading', { name: /What happened with your 11111 train/ })).toBeVisible();
  await page.getByRole('button', { name: 'I boarded.' }).click();
  await expect(page.getByRole('heading', { name: /What happened with your 11111 train/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /What happened with your 22222 train/ })).toBeVisible();
  await expectJourneyActions(page);
});

test('D-038: recovery remains available offline and after a background resume', async ({ page, context }) => {
  await startClean(page);
  await addMeeting(page);
  await addManualTrain(page, '12602', '10:00', '10:30');
  await atTime(page, '10:35');

  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await expectJourneyActions(page);

  await context.setOffline(true);
  await expectJourneyActions(page);
  await expect(page.getByText(/Offline: saved journey details and manual reports still work/)).toBeVisible();
  await context.setOffline(false);
});

test('D-039: Standard asks for one arrival total while Advanced retains the detailed breakdown', async ({ page }) => {
  await startClean(page);
  await addMeeting(page);
  await page.getByRole('button', { name: 'Plan a journey' }).click();
  await expect(page.getByLabel('Total time from station to final destination (min)')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /No transfer needed/ })).toBeVisible();
  await expect(page.getByLabel('Station exit (min)')).toHaveCount(0);
  await expect(page.getByLabel('Personal buffer after arrival (min)')).toHaveCount(0);

  await page.goto('/settings');
  await page.getByText('Advanced', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /Advanced/ })).toBeChecked();
  await page.goto('/journey/new');
  await expect(page.getByLabel('Total time from station to final destination (min)')).toHaveCount(0);
  await expect(page.getByLabel('Station exit (min)')).toBeVisible();
  await expect(page.getByLabel('Walking to destination (min)')).toBeVisible();
  await expect(page.getByLabel('Road transfer (min)')).toBeVisible();
  await expect(page.getByLabel('Accessibility / mobility buffer (min)')).toBeVisible();
  await expect(page.getByLabel('Personal buffer after arrival (min)')).toBeVisible();
});
