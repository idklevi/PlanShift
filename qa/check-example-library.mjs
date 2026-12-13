import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:4176/';
const artifacts = '/home/ubuntu/planshift/qa/artifacts/planshift-2.5.1';
const examples = [
  { name: 'Train cancelled, replacement preloaded', reviewText: '16629', transport: true },
  { name: 'Dentist moved to 4:30 PM', reviewText: 'Dentist appointment' },
  { name: 'Urgent errand lands at 2:00 PM', reviewText: 'Urgent errand' },
  { name: 'Assignment stopped halfway', reviewText: 'Assignment' },
];
const out = { base, checks: {}, examples: [] };

const browser = await chromium.launch({ headless: true });
try {
  fs.mkdirSync(artifacts, { recursive: true });
  for (const example of examples) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata' });
    const page = await context.newPage();
    const result = { name: example.name, checks: {} };
    try {
      await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
      const skip = page.getByRole('button', { name: 'Skip introduction' });
      if (await skip.isVisible().catch(() => false)) await skip.click();
      await page.getByRole('button', { name: 'Try an example day' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      const card = dialog.locator('.card', { has: page.getByText(example.name, { exact: true }) });
      result.checks.pickerCard = await card.isVisible();
      await card.getByRole('button', { name: 'Start this example', exact: true }).click();
      await page.getByText('What happened?', { exact: false }).waitFor({ timeout: 20000 }).catch(() => {});
      result.checks.recoveryScreen = page.url().includes('/recovery');
      if (example.transport) {
        await page.getByText('Preloaded replacement', { exact: true }).waitFor({ timeout: 20000 });
        result.checks.preloadedReplacement = await page.getByText('16629 Malabar Express', { exact: false }).first().isVisible();
        await page.getByRole('button', { name: 'Review this replacement' }).click();
      } else {
        await page.getByRole('button', { name: 'Find a way forward' }).click();
      }
      await page.getByRole('heading', { name: 'Here is a way forward' }).waitFor({ timeout: 20000 });
      const body = await page.locator('body').innerText();
      result.checks.reviewOpened = true;
      result.checks.reviewHasExpectedText = body.includes(example.reviewText);
      result.checks.noPreparationError = !body.includes('could not be prepared');
      await page.screenshot({ path: `${artifacts}/example-${example.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, fullPage: true });
      result.ok = Object.values(result.checks).every(Boolean);
    } catch (error) {
      result.ok = false;
      result.error = String(error);
      await page.screenshot({ path: `${artifacts}/example-${example.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-error.png`, fullPage: true }).catch(() => {});
    } finally {
      out.examples.push(result);
      await context.close();
    }
  }
  out.ok = out.examples.every((example) => example.ok);
} finally {
  fs.writeFileSync(`${artifacts}/example-library-check.json`, `${JSON.stringify(out, null, 2)}\n`);
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  if (!out.ok) process.exit(1);
}
