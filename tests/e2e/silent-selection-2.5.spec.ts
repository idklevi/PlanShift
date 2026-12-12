import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const artifacts = path.resolve('qa/artifacts/planshift-2.5');

async function openPlanner(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await expect(page.getByRole('heading', { name: 'Find your train' })).toBeVisible();
}

async function measure(page: Page, query: string, routeExpected: boolean) {
  await openPlanner(page);
  await page.getByLabel('Describe the journey in your own words').fill(query);
  await page.getByRole('button', { name: 'Interpret description' }).click();
  await expect(page.getByText(/Understood:/)).toBeVisible();
  const selectedResults = await page.locator('.journey-result.is-selected').count();
  const chosenCard = await page.getByText(/^Chosen identity:/).count();
  const serviceValue = await page.getByLabel('Service number (optional)').inputValue();
  const fromValue = await page.getByLabel('Boarding station / stop').inputValue();
  const toValue = await page.getByLabel('Destination', { exact: true }).inputValue();
  const autoSelected = selectedResults > 0 || chosenCard > 0 || serviceValue.trim().length > 0;
  const unexpectedRoute = !routeExpected && (fromValue.trim().length > 0 || toValue.trim().length > 0);
  return { query, routeExpected, selectedResults, chosenCard, serviceValue, fromValue, toValue, wrongSilentSelection: autoSelected || unexpectedRoute };
}

test('measures silent selection from the production journey planner across ambiguous railway queries', async ({ page }) => {
  fs.mkdirSync(artifacts, { recursive: true });
  const queries: Array<[string, boolean]> = [
    ['I missed Chennai Mail.', false],
    ['Chennai', false],
    ['Kannur ninn Kozhikode', true],
    ['vande bharat', false],
    ['I don\'t remember the train name.', false],
    ['Malabar to Calicut', false],
    ['Jan Shatabdi', false],
    ['Mavli', false],
    ['parsuram', false],
    ['eranad', false],
    ['Kasaragod to Kozhikode', true],
    ['I missed my train from Ernakulam Junction', false],
    ['express', false],
  ];
  const cases = [];
  for (const [query, routeExpected] of queries) cases.push(await measure(page, query, routeExpected));
  const wrong = cases.filter((row) => row.wrongSilentSelection).length;
  const evidence = {
    measured: true,
    release: '2.5',
    measuredAt: new Date().toISOString(),
    source: 'tests/e2e/silent-selection-2.5.spec.ts driving the actual production UI',
    method: 'After Interpret description, no service row may be marked selected, no chosen-identity card may appear and the service-number field must stay empty. A route may only be prefilled when the query explicitly names both stations.',
    cases,
    casesMeasured: cases.length,
    wrongSilentSelections: wrong,
  };
  fs.writeFileSync(path.join(artifacts, 'ui-silent-selection-2.5.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  await page.screenshot({ path: path.join(artifacts, 'ui-silent-selection-2.5.png'), fullPage: true });
  expect(wrong).toBe(0);
});
