import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const out = '/home/ubuntu/planshift/docs/screenshots';
await mkdir(`${out}/before`, { recursive: true });
await mkdir(`${out}/after`, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await context.newPage();

// Before: previous release at 4180.
await page.goto('http://127.0.0.1:4180/');
await page.getByRole('button', { name: 'Use a sample day' }).click();
const oldDialog = page.getByRole('dialog');
const oldCard = oldDialog.locator('.card', { hasText: 'Lecture overrun' }).first();
await oldCard.getByRole('button', { name: 'Add' }).click();
await page.getByText('Synthetic sample day').waitFor();
await page.screenshot({ path: `${out}/before/today-before-2.0.png` });

// After: current release at 4175.
await page.goto('http://127.0.0.1:4175/');
const skip = page.getByRole('button', { name: 'Skip introduction' });
await skip.waitFor({ timeout: 5000 }).catch(() => {});
if (await skip.isVisible().catch(() => false)) await skip.click();
await page.getByRole('button', { name: 'Try an example day' }).click();
const dialog = page.getByRole('dialog');
await dialog.locator('.card', { has: page.getByText('Lecture runs 45 minutes over', { exact: true }) }).getByRole('button', { name: 'Start this example' }).click();
await page.getByRole('heading', { name: 'What happened?' }).waitFor();
const exampleToast = page.getByRole('button', { name: 'Dismiss message' });
await exampleToast.waitFor({ timeout: 3000 }).catch(() => {});
if (await exampleToast.isVisible().catch(() => false)) await exampleToast.click();
await page.screenshot({ path: `${out}/after/recovery-start.png` });

const longer = page.getByRole('button', { name: /This is taking longer/ });
if (await longer.isVisible().catch(() => false)) await longer.click();
await page.getByRole('button', { name: 'Find a way forward' }).click();
await page.getByRole('heading', { name: 'Here is a way forward' }).waitFor();
await page.screenshot({ path: `${out}/after/review-one-plan.png` });

await page.getByRole('button', { name: /Use this (partial )?plan/ }).click();
await page.getByText('Plan updated', { exact: true }).waitFor();
const closeToast = page.getByRole('button', { name: 'Dismiss message' });
await closeToast.waitFor({ timeout: 3000 }).catch(() => {});
if (await closeToast.isVisible().catch(() => false)) await closeToast.click();
await page.screenshot({ path: `${out}/after/today-completion.png` });

await page.getByRole('button', { name: 'One step' }).click();
await page.getByText('One step at a time', { exact: true }).waitFor();
await page.screenshot({ path: `${out}/after/one-step.png` });

await page.goto('http://127.0.0.1:4175/settings');
await page.getByRole('heading', { name: 'Settings' }).waitFor();
await page.screenshot({ path: `${out}/after/settings.png`, fullPage: false });

await page.goto('http://127.0.0.1:4175/help');
await page.getByRole('heading', { name: 'How PlanShift works' }).waitFor();
await page.screenshot({ path: `${out}/after/help.png`, fullPage: false });

await browser.close();
console.log('screenshots saved');
