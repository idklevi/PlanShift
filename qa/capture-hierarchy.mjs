import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('qa/artifacts/planshift-2.5.1');
fs.mkdirSync(OUT, { recursive: true });

async function setup(page) {
  await page.clock.install({ time: new Date('2026-12-13T09:50:00+05:30') });
  await page.goto(process.env.BASE_URL, { waitUntil: 'networkidle' });
  const intro = page.getByRole('button', { name: 'Skip introduction' });
  if (await intro.isVisible().catch(() => false)) await intro.click();

  const calmOff = page.getByRole('button', { name: 'Calm off' });
  if (await calmOff.isVisible().catch(() => false)) await calmOff.click();

  await page.getByRole('button', { name: 'Add an activity' }).first().click();
  await page.getByLabel('What do you need to do?').fill('Team meeting');
  await page.getByLabel('When does it start?').fill('12:00');
  await page.getByRole('button', { name: 'Add activity' }).click();

  await page.getByRole('button', { name: 'Plan a journey' }).first().click();
  await page.getByLabel('Boarding station / stop').fill('Kasaragod');
  await page.locator('#toName').fill('Kozhikode');
  await page.getByLabel('Service number (optional)').fill('12602');
  await page.getByLabel('Service name (optional)').fill('Malabar Express');
  await page.getByLabel('Scheduled departure').fill('10:00');
  await page.getByLabel('Scheduled arrival').fill('10:30');
  const simpleTotal = page.getByLabel('Total time from station to final destination (min)');
  if (await simpleTotal.isVisible().catch(() => false)) {
    await simpleTotal.fill('10');
  } else {
    await page.getByLabel('Station exit (min)').fill('5');
    await page.getByLabel('Walking time (min)').fill('5');
  }
  await page.getByRole('button', { name: 'Add journey to today' }).click();
  await page.waitForTimeout(800);

  await page.clock.setFixedTime(new Date('2026-12-13T10:35:00+05:30'));
  await page.goto(process.env.BASE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.getByText('Your day', { exact: true }).waitFor();
}

async function capture(label) {
  for (const width of [390, 320]) {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: 'Asia/Kolkata', deviceScaleFactor: 1 });
    const page = await context.newPage();
    await setup(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(OUT, `${label}-hierarchy-${width}.png`) });
    await page.screenshot({ path: path.join(OUT, `${label}-hierarchy-${width}-full.png`), fullPage: true });

    const order = await page.evaluate(() => {
      const top = (sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? null;
      return {
        header: top('.screen-header'),
        checkin: top('.checkin-card'),
        undo: top('.undo-strip'),
        create: top('.today-create'),
        current: top('.current-card'),
      };
    });
    fs.writeFileSync(path.join(OUT, `${label}-order-${width}.json`), JSON.stringify(order, null, 2));
    console.log(label, width, order);
    await browser.close();
  }
}

await capture(process.env.LABEL);
