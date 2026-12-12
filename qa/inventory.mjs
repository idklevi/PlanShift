import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = process.env.QA_BASE_URL ?? 'http://127.0.0.1:4176';
const routes = ['/', '/activity/new', '/journey/new', '/focus', '/recovery', '/review', '/routines', '/history', '/settings', '/install', '/privacy', '/help', '/missing-route'];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const results = [];

await page.goto(base);
const skip = page.getByRole('button', { name: 'Skip introduction' });
if (await skip.isVisible().catch(() => false)) await skip.click();

for (const route of routes) {
  const errors = [];
  page.removeAllListeners('console');
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + route);
  await page.waitForTimeout(400);
  const data = await page.evaluate(() => ({
    path: location.pathname,
    title: document.title,
    h1: [...document.querySelectorAll('h1')].map((n) => n.textContent?.trim()),
    buttons: [...document.querySelectorAll('button')]
      .filter((b) => (b).offsetParent !== null)
      .map((b) => ({ text: b.textContent?.trim(), aria: b.getAttribute('aria-label'), disabled: (b).disabled })),
    inputs: [...document.querySelectorAll('input, select, textarea')].map((el) => ({
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type'),
      id: el.id,
      label: el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim() : null,
      placeholder: el.getAttribute('placeholder'),
    })),
    links: [...document.querySelectorAll('a')].filter((a) => (a).offsetParent !== null).map((a) => ({ text: a.textContent?.trim(), href: a.getAttribute('href') })),
  }));
  results.push({ ...data, requested: route, consoleErrors: errors });
}

fs.mkdirSync('qa/artifacts', { recursive: true });
fs.writeFileSync('qa/artifacts/controls.json', JSON.stringify({ base, capturedAt: new Date().toISOString(), routes: results }, null, 2));
console.log(JSON.stringify(results.map((r) => ({ requested: r.requested, path: r.path, h1: r.h1, buttons: r.buttons.length, inputs: r.inputs.length, errors: r.consoleErrors.length })), null, 2));
await browser.close();
