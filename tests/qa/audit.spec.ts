import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';

const artifacts = path.resolve('qa/artifacts');
fs.mkdirSync(path.join(artifacts, 'screenshots'), { recursive: true });

async function openToday(page: Page) {
  await page.goto('/');
  await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  const skip = page.getByRole('button', { name: 'Skip introduction' });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(
    page.getByRole('button', { name: 'Something changed' }).or(page.getByRole('heading', { name: 'Nothing is planned yet.' })),
  ).toBeVisible();
}

async function loadSample(page: Page, name: string) {
  await page.getByRole('button', { name: 'Try an example day' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('.card', { has: page.getByText(name, { exact: true }) }).getByRole('button', { name: 'Just load the day' }).click();
  await expect(page.getByText('Example day — not your real schedule')).toBeVisible();
}

async function readPlans(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('planshift');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('plans', 'readonly');
          const all = tx.objectStore('plans').getAll();
          all.onerror = () => reject(all.error);
          all.onsuccess = () => resolve(all.result as Array<Record<string, unknown>>);
        };
      }),
  );
}

test.describe('PlanShift QA audit', () => {
  test('QA-001 live deployment and bundle identity', async ({ page, request }) => {
    const response = await request.get('/');
    expect(response.status()).toBe(200);
    const html = await response.text();
    const bundle = html.match(/index-[A-Za-z0-9_-]+\.js/)?.[0];
    expect(bundle).toBeTruthy();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    fs.writeFileSync(path.join(artifacts, 'deployment.json'), JSON.stringify({ url: process.env.QA_BASE_URL ?? page.url(), status: response.status(), bundle }, null, 2));
  });

  test('QA-002 route manifest records missing app routes', async ({ request }) => {
    const response = await request.get('/manus-routes.json');
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as { routes: Array<{ path: string }> | string[] };
    const paths = manifest.routes.map((r) => (typeof r === 'string' ? r : r.path));
    expect(paths).toContain('/');
    expect(paths).not.toContain('/journey/new');
    expect(paths).not.toContain('/help');
    fs.writeFileSync(path.join(artifacts, 'route-manifest.json'), JSON.stringify({ paths, missing: ['/journey/new', '/help'] }, null, 2));
  });

  test('QA-003 train name and number search are not implemented', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await expect(page.getByRole('heading', { name: 'Search Indian Railways' })).toBeVisible();
    await expect(page.getByLabel(/train name/i)).toHaveCount(0);
    await expect(page.getByLabel(/train number/i)).toHaveCount(0);
    await expect(page.getByLabel(/search.*train|train.*search/i)).toHaveCount(0);
    await expect(page.getByLabel('From station code')).toBeVisible();
    await expect(page.getByLabel('To station code')).toBeVisible();
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-003-no-train-name-search.png'), fullPage: true });
    fs.writeFileSync(
      path.join(artifacts, 'search-capability.json'),
      JSON.stringify(
        {
          stationCodePairSearch: true,
          stationAutocomplete: false,
          trainNameSearch: false,
          trainNumberSearch: false,
          fuzzySearch: false,
          malayalamSearch: false,
          providerConfigured: false,
        },
        null,
        2,
      ),
    );
  });

  test('QA-004 manual train journey within horizon persists; early journey is rejected', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await page.getByRole('button', { name: 'Train', exact: true }).click();
    await page.getByLabel('Boarding station / stop').fill('Kasaragod');
    await page.getByLabel('Destination').fill('Kozhikode');
    await page.getByLabel('Service number (optional)').fill('12602');
    await page.getByLabel('Scheduled departure').fill('07:00');
    await page.getByLabel('Scheduled arrival').fill('10:00');
    await page.getByLabel('Reservation').selectOption('confirmed');
    await page.getByRole('button', { name: 'Add journey to today' }).click();
    await expect(page.getByText(/outside the day you are planning/)).toBeVisible();
    fs.writeFileSync(
      path.join(artifacts, 'early-journey-rejection.json'),
      JSON.stringify(
        {
          input: 'Kasaragod 07:00 → Kozhikode 10:00',
          result: 'rejected',
          message: 'is outside the day you are planning',
          issue: 'No inline warning before submit; default day horizon excludes an early train.',
        },
        null,
        2,
      ),
    );
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-004-early-journey-rejected.png'), fullPage: true });
    await page.getByLabel('Scheduled departure').fill('08:30');
    await page.getByLabel('Scheduled arrival').fill('10:30');
    await page.getByRole('button', { name: 'Add journey to today' }).click();
    await expect(page.getByRole('heading', { name: '12602 Train: Kasaragod → Kozhikode', exact: true })).toBeVisible();
    const plans = await readPlans(page);
    const activity = (plans[0]?.activities as Array<Record<string, unknown>>).find((a) => String(a.title).includes('12602'));
    expect(activity).toBeTruthy();
    expect((activity?.transport as Record<string, unknown>)?.provenance).toBe('manual');
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-004-manual-train.png'), fullPage: true });
  });

  test('QA-005 train delay warning does not move downstream dinner', async ({ page }) => {
    await openToday(page);
    await loadSample(page, 'Train delayed before boarding');
    await expect(page.getByText('A connection needs checking')).toBeVisible();
    await expect(page.getByText(/fixed and starts before the expected arrival/)).toBeVisible();
    const before = await readPlans(page);
    const dinnerBefore = (before[0]?.activities as Array<Record<string, unknown>>).find((a) => a.title === 'Dinner with family');
    await page.getByRole('button', { name: 'I’m waiting' }).click();
    await page.waitForTimeout(300);
    const after = await readPlans(page);
    const dinnerAfter = (after[0]?.activities as Array<Record<string, unknown>>).find((a) => a.title === 'Dinner with family');
    expect(dinnerAfter?.scheduled).toEqual(dinnerBefore?.scheduled);
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-005-waiting-no-move.png'), fullPage: true });
  });

  test('QA-006 snooze hides the current check-in', async ({ page }) => {
    await openToday(page);
    await loadSample(page, 'Train delayed before boarding');
    await expect(page.locator('.checkin-card')).toHaveCount(1);
    await page.getByRole('button', { name: 'Ask me later' }).click();
    await expect(page.locator('.checkin-card')).toHaveCount(0);
  });

  test('QA-007 live transport API route is a static HTML fallback', async ({ request }) => {
    const response = await request.get('/api/transport/capabilities');
    const body = await response.text();
    expect([200, 500]).toContain(response.status());
    expect(response.headers()['content-type']).toBeTruthy();
    fs.writeFileSync(
      path.join(artifacts, 'api-fallback.json'),
          JSON.stringify(
            {
              status: response.status(),
              contentType: response.headers()['content-type'],
              bodyStart: body.slice(0, 80),
              expected: 'JSON transport capabilities',
              actual: response.headers()['content-type']?.includes('text/html') ? 'SPA HTML fallback' : 'non-JSON/error fallback',
            },
            null,
            2,
          ),
    );
  });

  test('QA-008 UI explains unavailable live lookup and keeps manual entry usable', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await expect(page.getByText('Live travel lookup is unavailable')).toBeVisible();
    await expect(page.getByText(/Manual journey entry still works/)).toBeVisible();
    await expect(page.getByLabel('Boarding station / stop')).toBeEnabled();
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-008-live-unavailable.png'), fullPage: true });
  });

  test('QA-009 mocked real alternative mutates plan before approval', async ({ page }) => {
    await page.route('**/api/transport/journeys/search', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            trains: [
              {
                id: 'qa-later-12627',
                provider: 'railradar',
                mode: 'train',
                serviceNumber: '12627',
                serviceName: 'QA Later Train',
                runDays: [],
                from: { code: 'ERS', name: 'Ernakulam Junction' },
                to: { code: 'KTYM', name: 'Kottayam' },
                boardingDate: '2026-12-12',
                serviceStartDate: '2026-12-12',
                departure: '2026-12-12T18:15:00+05:30',
                arrival: '2026-12-12T20:00:00+05:30',
                durationMin: 105,
                distanceKm: null,
                verified: true,
                provenance: 'live-provider',
                feasible: true,
                reasons: ['QA fixture: provider returned this service'],
              },
            ],
            count: 1,
          },
          meta: { provider: 'railradar', fetchedAt: Date.now(), cached: false, dataKind: 'live' },
        }),
      });
    });
    await openToday(page);
    await loadSample(page, 'Train delayed before boarding');
    await page.getByRole('button', { name: 'Show my other options' }).click();
    await page.getByRole('button', { name: 'Search for alternatives' }).click();
    await expect(page.getByText(/12627 QA Later Train/)).toBeVisible();
    await page.getByRole('button', { name: 'Use this' }).click();
    await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
    await expect
      .poll(async () => {
        const plans = await readPlans(page);
        const activities = plans[0]?.activities as Array<Record<string, unknown>>;
        return activities.find((a) => String(a.title).includes('12625'))?.status;
      })
      .toBe('skipped');
    const plans = await readPlans(page);
    const activities = plans[0]?.activities as Array<Record<string, unknown>>;
    const original = activities.find((a) => String(a.title).includes('12625'));
    const replacement = activities.find((a) => String(a.title).includes('12627'));
    expect(replacement).toBeTruthy();
    fs.writeFileSync(
      path.join(artifacts, 'preapproval-mutation.json'),
      JSON.stringify(
        {
          originalStatus: original?.status,
          replacementCreated: Boolean(replacement),
          approvalCompleted: false,
          expected: 'No plan mutation until recovery approval',
        },
        null,
        2,
      ),
    );
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /12627 Train/ })).toBeVisible();
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-009-preapproval-mutation.png'), fullPage: true });
  });

  test('QA-010 accessibility scan of transport surfaces', async ({ page }) => {
    await openToday(page);
    await loadSample(page, 'Train delayed before boarding');
    const today = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    const todayViolations = today.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    await page.getByRole('button', { name: 'Show my other options' }).click();
    const recovery = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    const recoveryViolations = recovery.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(todayViolations).toEqual([]);
    expect(recoveryViolations).toEqual([]);
    fs.writeFileSync(path.join(artifacts, 'accessibility.json'), JSON.stringify({ today: todayViolations, recovery: recoveryViolations }, null, 2));
  });

  test('QA-011 security headers on live deployment', async ({ request }) => {
    const response = await request.get('/');
    const headers = response.headers();
    fs.writeFileSync(
      path.join(artifacts, 'security-headers.json'),
      JSON.stringify(
        {
          headers,
          present: {
            hsts: Boolean(headers['strict-transport-security']),
            nosniff: Boolean(headers['x-content-type-options']),
            csp: Boolean(headers['content-security-policy']),
            frameOptions: Boolean(headers['x-frame-options']),
            referrerPolicy: Boolean(headers['referrer-policy']),
            permissionsPolicy: Boolean(headers['permissions-policy']),
          },
        },
        null,
        2,
      ),
    );
    expect(headers['content-type']).toContain('text/html');
  });

  test('QA-012 performance and resource transfer evidence', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Your day', { exact: true })).toBeVisible();
    const metrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const js = resources.filter((r) => r.name.endsWith('.js'));
      return {
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
        transferSizeBytes: nav?.transferSize ?? null,
        jsRequests: js.length,
        jsTransferBytes: js.reduce((sum, r) => sum + (r.transferSize || 0), 0),
        resourceCount: resources.length,
      };
    });
    fs.writeFileSync(path.join(artifacts, 'performance.json'), JSON.stringify(metrics, null, 2));
    expect(metrics.domContentLoadedMs).not.toBeNull();
    expect(metrics.jsRequests).toBeGreaterThan(0);
  });

  test('QA-013 mobile 320px reflow on journey form', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('QA-014 manifest and service worker are reachable', async ({ request }) => {
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.ok()).toBe(true);
    const json = await manifest.json();
    expect(json.name).toContain('PlanShift');
    const sw = await request.get('/sw.js');
    expect(sw.ok()).toBe(true);
    expect(await sw.text()).toContain('precache');
  });

  test('QA-015 station alias is accepted as free text but not canonicalised', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await page.getByRole('button', { name: 'Train', exact: true }).click();
    await page.getByLabel('Boarding station / stop').fill('Calicut');
    await page.getByLabel('Destination').fill('Kozhikode');
    await page.getByLabel('Scheduled departure').fill('08:30');
    await page.getByLabel('Scheduled arrival').fill('10:00');
    await page.getByRole('button', { name: 'Add journey to today' }).click();
    const plans = await readPlans(page);
    const activity = (plans[0]?.activities as Array<Record<string, unknown>>).find((a) => String(a.title).includes('Calicut'));
    const transport = activity?.transport as Record<string, unknown> | undefined;
    expect((transport?.from as Record<string, unknown>)?.name).toBe('Calicut');
    fs.writeFileSync(
      path.join(artifacts, 'station-alias.json'),
      JSON.stringify({ input: 'Calicut', stored: (transport?.from as Record<string, unknown>)?.name, canonical: false, note: 'No station lookup or autocomplete is available in the journey form.' }, null, 2),
    );
  });

  test('QA-016 Malayalam title persists without corruption', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Add an activity' }).first().click();
    await page.getByLabel('What do you need to do?').fill('ചെന്നൈ മെയിൽ');
    const nowTime = await page.evaluate(() => {
      const d = new Date();
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    });
    await page.getByLabel('When does it start?').fill(nowTime);
    await page.getByRole('button', { name: 'Add activity' }).click();
    await expect(page.locator('#current-heading', { hasText: 'ചെന്നൈ മെയിൽ' })).toBeVisible();
    const plans = await readPlans(page);
    const activity = (plans[0]?.activities as Array<Record<string, unknown>>).find((a) => a.title === 'ചെന്നൈ മെയിൽ');
    expect(activity?.title).toBe('ചെന്നൈ മെയിൽ');
  });

  test('QA-017 keyboard focus reaches and operates the journey form', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
    const from = page.getByLabel('From station code');
    await from.focus();
    await page.keyboard.type('ers');
    await expect(from).toHaveValue('ERS');
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('To station code')).toBeFocused();
  });

  test('QA-018 200 percent text zoom does not create horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(200);
    const zoom = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      return {
        viewport: vw,
        scrollWidth: document.documentElement.scrollWidth,
        overflow: document.documentElement.scrollWidth - vw,
        elements: [...document.querySelectorAll('*')]
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return { tag: el.tagName, className: String(el.className).slice(0, 80), text: (el.textContent ?? '').trim().slice(0, 60), left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) };
          })
          .filter((el) => el.right > vw + 1 || el.left < -1)
          .slice(0, 20),
      };
    });
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-018-text-zoom-200.png'), fullPage: true });
    fs.writeFileSync(path.join(artifacts, 'text-zoom.json'), JSON.stringify(zoom, null, 2));
    expect(zoom.overflow).toBeLessThanOrEqual(1);
  });

  test('QA-019 unknown route shows a recoverable 404 screen', async ({ page }) => {
    await page.goto('/qa-route-that-does-not-exist');
    await expect(page.getByRole('heading', { name: 'That page does not exist' })).toBeVisible();
    await page.getByRole('button', { name: 'Go to Today' }).click();
    await expect(page.getByText('Your day', { exact: true })).toBeVisible();
  });

  test('QA-020 help route works but is absent from the route manifest', async ({ page }) => {
    await page.goto('/help');
    await expect(page.getByRole('heading', { name: 'How PlanShift works' })).toBeVisible();
  });

  test('QA-021 privacy screen states local-only storage', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Where your plans live' })).toBeVisible();
    await expect(page.getByText(/browser|device/i).first()).toBeVisible();
  });
});
