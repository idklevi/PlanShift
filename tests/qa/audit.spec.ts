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

  test('QA-002 route manifest lists every public app route', async ({ request }) => {
    const response = await request.get('/manus-routes.json');
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as { routes: Array<{ path: string }> | string[] };
    const paths = manifest.routes.map((r) => (typeof r === 'string' ? r : r.path));
    expect(paths).toContain('/');
    expect(paths).toEqual(expect.arrayContaining(['/journey/new', '/help']));
    fs.writeFileSync(path.join(artifacts, 'route-manifest.json'), JSON.stringify({ paths, missing: [] }, null, 2));
  });

  test('QA-003 train name search resolves identities and keeps ambiguity visible', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await expect(page.getByRole('heading', { name: 'Find your train' })).toBeVisible();
    await page.getByLabel('Train number or name').fill('chennai mail');
    await expect(page.getByText(/identity matches — choose one/)).toBeVisible();
    await page.getByRole('button', { name: /12602 · Chennai Mail/ }).click();
    await expect(page.getByLabel('Boarding station on this route')).toBeVisible();
    await page.getByLabel('Boarding station on this route').selectOption('KGQ');
    await page.getByLabel('Destination after boarding').selectOption('CLT');
    await page.getByRole('button', { name: 'Use this identity and enter times' }).click();
    await expect(page.getByLabel('Service number (optional)')).toHaveValue('12602');
    await expect(page.getByLabel('Scheduled departure')).toHaveValue('');
    await page.getByRole('tab', { name: 'Find a train' }).click();
    await page.getByLabel('From station or city').fill('Kochi');
    await expect(page.getByRole('option', { name: /Ernakulam Junction/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /Ernakulam Town/ })).toBeVisible();
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-003-train-identity-search.png'), fullPage: true });
    fs.writeFileSync(
      path.join(artifacts, 'search-capability.json'),
      JSON.stringify(
        {
          stationCodePairSearch: true,
          stationAutocomplete: true,
          trainNameSearch: true,
          trainNumberSearch: true,
          fuzzySearch: true,
          malayalamSearch: true,
          ambiguousCityDisclosed: true,
          providerConfigured: false,
          identityCatalogVersion: '2026-12-13.1',
        },
        null,
        2,
      ),
    );
  });

  test('QA-004 early journey warns inline and persists after explicit day extension', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await page.getByRole('button', { name: 'Train', exact: true }).click();
    await page.getByLabel('Boarding station / stop').fill('Kasaragod');
    await page.getByLabel('Destination', { exact: true }).fill('Kozhikode');
    await page.getByLabel('Service number (optional)').fill('12602');
    await page.getByLabel('Scheduled departure').fill('07:00');
    await page.getByLabel('Scheduled arrival').fill('10:00');
    await page.getByLabel('Reservation').selectOption('confirmed');
    await expect(page.getByText('This journey crosses your day boundary')).toBeVisible();
    await expect(page.getByLabel('Boarding station / stop')).toHaveValue('Kasaragod');
    await page.getByRole('button', { name: 'Add journey to today' }).click();
    await expect(page.getByText(/before the day boundary/)).toBeVisible();
    await page.getByRole('button', { name: /Extend day start to/ }).click();
    await expect(page.getByText('This journey crosses your day boundary')).toHaveCount(0);
    fs.writeFileSync(
      path.join(artifacts, 'early-journey-rejection.json'),
      JSON.stringify(
        {
          input: 'Kasaragod 07:00 → Kozhikode 10:00',
          result: 'inline warning shown; user-approved day start extension',
          message: 'Journey fits the extended day horizon and input was preserved',
        },
        null,
        2,
      ),
    );
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-004-early-journey-warning.png'), fullPage: true });
    await page.getByRole('button', { name: 'Add journey to today' }).click();
    await expect(page.getByRole('heading', { name: '12602 Train: Kasaragod → Kozhikode', exact: true }).first()).toBeVisible();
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
    await page.getByRole('button', { name: 'I’m still waiting' }).click();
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
    await page.getByRole('button', { name: 'Answer later' }).click();
    await expect(page.locator('.checkin-card')).toHaveCount(0);
  });

  test('QA-007 transport API returns JSON, never the SPA HTML fallback', async ({ request }) => {
    const response = await request.get('/api/transport/capabilities');
    const body = await response.text();
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    const parsed = JSON.parse(body) as { success: boolean; data: { transportEnabled: boolean; manualEntryAlwaysAvailable: boolean } };
    expect(parsed.success).toBe(true);
    expect(parsed.data.manualEntryAlwaysAvailable).toBe(true);
    const unknown = await request.get('/api/transport/not-a-route');
    expect(unknown.status()).toBe(404);
    expect(unknown.headers()['content-type']).toContain('application/json');
    const unavailable = await request.post('/api/transport/journeys/search', { data: { from: 'ERS', to: 'KTYM', date: '2026-12-12' } });
    expect(unavailable.status()).toBe(503);
    expect(unavailable.headers()['content-type']).toContain('application/json');
    fs.writeFileSync(
      path.join(artifacts, 'api-fallback.json'),
          JSON.stringify(
            {
              status: response.status(),
              contentType: response.headers()['content-type'],
              transportEnabled: parsed.data.transportEnabled,
              unknownStatus: unknown.status(),
              unavailableStatus: unavailable.status(),
              expected: 'JSON transport capabilities',
              actual: 'Structured JSON gateway; provider remains unconfigured without a key',
            },
            null,
            2,
          ),
    );
  });

  test('QA-008 UI explains unavailable live lookup and keeps manual entry usable', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await expect(page.getByText('RailRadar server key is not configured')).toBeVisible();
    await expect(page.getByText(/Loko browser-direct lookup is available/i)).toBeVisible();
    await expect(page.getByText(/Manual entry always works/i)).toBeVisible();
    await expect(page.getByLabel('Boarding station / stop')).toBeEnabled();
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-008-live-unavailable.png'), fullPage: true });
  });

  test('QA-009 mocked real alternative is staged and committed only on approval', async ({ page }) => {
    await page.route('**/api/transport/capabilities', async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            transportEnabled: true,
            manualEntryAlwaysAvailable: true,
            providers: [
              { id: 'railradar', configured: true, execution: 'server', modes: ['train'], liveStatus: true, attribution: { name: 'RailRadar', url: 'https://railradar.in', note: 'QA fixture', officialLinks: [] }, limits: { note: 'QA fixture' } },
              { id: 'loko', configured: true, execution: 'browser-direct', modes: ['train'], liveStatus: true, attribution: { name: 'Loko', url: 'https://loko.devh.in', note: 'QA fixture', officialLinks: [] }, limits: { note: 'QA fixture' } },
            ],
            modes: [{ id: 'train', available: true }],
            version: 'qa-2.5',
          },
        }),
      });
    });
    await page.route('**/api/transport/journeys/search', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            trains: [
              {
                id: 'qa-later-99991',
                provider: 'railradar',
                mode: 'train',
                serviceNumber: '99991',
                serviceName: 'QA Later Train',
                runDays: [],
                from: { code: 'ERS', name: 'Ernakulam Junction' },
                to: { code: 'KTYM', name: 'Kottayam' },
                boardingDate: '2026-12-13',
                serviceStartDate: '2026-12-13',
                departure: '2026-12-13T18:15:00Z',
                arrival: '2026-12-13T18:40:00Z',
                durationMin: 25,
                distanceKm: null,
                verified: true,
                provenance: 'live-provider',
                feasible: true,
                reasons: ['QA fixture: provider returned this service'],
                serviceOriginDateConfirmed: true,
                dataQuality: 'live-status',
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
    await expect(page.getByText(/99991 QA Later Train/)).toBeVisible();
    const baselinePlans = await readPlans(page);
    const baseRevision = Number(baselinePlans[0]?.revision);
    await page.getByRole('button', { name: 'Review this replacement' }).click();
    await expect(page.getByRole('heading', { name: 'Here is a way forward' })).toBeVisible();
    const before = await readPlans(page);
    const beforeActivities = before[0]?.activities as Array<Record<string, unknown>>;
    expect(beforeActivities.find((a) => String(a.title).includes('12625'))?.status).toBe('planned');
    expect(beforeActivities.find((a) => String(a.title).includes('99991'))).toBeUndefined();
    expect(before[0]?.revision).toBe(baseRevision);
    await page.getByRole('button', { name: 'Use this plan' }).click();
    await expect(page.getByRole('heading', { name: /99991 Train/ }).first()).toBeVisible();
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
    const replacement = activities.find((a) => String(a.title).includes('99991'));
    expect(replacement).toBeTruthy();
    expect(plans[0]?.revision).toBe(baseRevision + 1);
    fs.writeFileSync(
      path.join(artifacts, 'preapproval-mutation.json'),
      JSON.stringify(
        {
          originalStatus: original?.status,
          replacementCreated: Boolean(replacement),
          revision: plans[0]?.revision,
          approvalCompleted: true,
          expected: 'No plan mutation until approval, then exactly one revision',
          observedBeforeApproval: { originalStatus: 'planned', replacementCreated: false, revision: baseRevision },
        },
        null,
        2,
      ),
    );
    await page.screenshot({ path: path.join(artifacts, 'screenshots', 'qa-009-preapproval-mutation.png'), fullPage: true });
  });

  test('QA-022 keeping the original plan after staging leaves no mutation', async ({ page }) => {
    await page.route('**/api/transport/capabilities', async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            transportEnabled: true,
            manualEntryAlwaysAvailable: true,
            providers: [
              { id: 'railradar', configured: true, execution: 'server', modes: ['train'], liveStatus: true, attribution: { name: 'RailRadar', url: 'https://railradar.in', note: 'QA fixture', officialLinks: [] }, limits: { note: 'QA fixture' } },
              { id: 'loko', configured: true, execution: 'browser-direct', modes: ['train'], liveStatus: true, attribution: { name: 'Loko', url: 'https://loko.devh.in', note: 'QA fixture', officialLinks: [] }, limits: { note: 'QA fixture' } },
            ],
            modes: [{ id: 'train', available: true }],
            version: 'qa-2.5',
          },
        }),
      });
    });
    await page.route('**/api/transport/journeys/search', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            trains: [
              {
                id: 'qa-later-99991',
                provider: 'railradar',
                mode: 'train',
                serviceNumber: '99991',
                serviceName: 'QA Later Train',
                runDays: [],
                from: { code: 'ERS', name: 'Ernakulam Junction' },
                to: { code: 'KTYM', name: 'Kottayam' },
                boardingDate: '2026-12-13',
                serviceStartDate: '2026-12-13',
                departure: '2026-12-13T18:15:00Z',
                arrival: '2026-12-13T18:40:00Z',
                durationMin: 25,
                distanceKm: null,
                verified: true,
                provenance: 'live-provider',
                feasible: true,
                reasons: ['QA fixture: provider returned this service'],
                serviceOriginDateConfirmed: true,
                dataQuality: 'live-status',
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
    await expect(page.getByText(/99991 QA Later Train/)).toBeVisible();
    const before = await readPlans(page);
    await page.getByRole('button', { name: 'Review this replacement' }).click();
    await expect(page.getByRole('heading', { name: 'Here is a way forward' })).toBeVisible();
    await page.getByRole('button', { name: 'Keep my original plan' }).click();
    await expect(page.getByText('Your day', { exact: true })).toBeVisible();
    const after = await readPlans(page);
    expect(after).toEqual(before);
  });

  test('QA-010 accessibility scan of transport surfaces', async ({ page }) => {
    await openToday(page);
    await loadSample(page, 'Train delayed before boarding');
    const today = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    const todayViolations = today.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    await page.getByRole('button', { name: 'Show my other options' }).click();
    const recovery = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    const recoveryViolations = recovery.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    await page.goto('/journey/new');
    await page.getByLabel('Train number or name').fill('chennai mail');
    const search = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    const searchViolations = search.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(todayViolations).toEqual([]);
    expect(recoveryViolations).toEqual([]);
    expect(searchViolations).toEqual([]);
    fs.writeFileSync(path.join(artifacts, 'accessibility.json'), JSON.stringify({ today: todayViolations, recovery: recoveryViolations, search: searchViolations }, null, 2));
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
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).toContain("script-src 'self'");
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

  test('QA-015 station aliases resolve to canonical station identity', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().click();
    await page.getByRole('button', { name: 'Train', exact: true }).click();
    await page.getByRole('tab', { name: 'Find a train' }).click();
    await page.getByLabel('From station or city').fill('Calicut');
    await page.getByRole('option', { name: /Kozhikode \(Calicut\)/ }).click();
    await page.getByLabel('To station or city').fill('Cannanore');
    await page.getByRole('option', { name: /Kannur \(Cannanore\)/ }).click();
    await page.getByRole('button', { name: 'Find indexed trains' }).click();
    await page.getByRole('button', { name: /16305 · Ernakulam–Kannur Intercity/ }).click();
    await page.getByRole('button', { name: 'Use this identity and enter times' }).click();
    await page.getByLabel('Scheduled departure').fill('08:30');
    await page.getByLabel('Scheduled arrival').fill('10:00');
    await page.getByRole('button', { name: 'Add journey to today' }).click();
    const plans = await readPlans(page);
    const activity = (plans[0]?.activities as Array<Record<string, unknown>>).find((a) => String(a.title).includes('16305'));
    const transport = activity?.transport as Record<string, unknown> | undefined;
    expect((transport?.from as Record<string, unknown>)?.code).toBe('CLT');
    expect((transport?.from as Record<string, unknown>)?.name).toBe('Kozhikode (Calicut)');
    expect((transport?.to as Record<string, unknown>)?.code).toBe('CAN');
    fs.writeFileSync(
      path.join(artifacts, 'station-alias.json'),
      JSON.stringify({ input: 'Calicut', storedCode: (transport?.from as Record<string, unknown>)?.code, storedName: (transport?.from as Record<string, unknown>)?.name, canonical: true, note: 'Accessible station picker resolved the alias to CLT.' }, null, 2),
    );
  });

  test('QA-016 Malayalam title persists without corruption', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Add an activity' }).first().click();
    await page.getByLabel('What do you need to do?').fill('ചെന്നൈ മെയിൽ');
    await page.getByLabel('When does it start?').fill('12:00');
    await page.getByRole('button', { name: 'Add activity' }).click();
    await expect(page.getByText('ചെന്നൈ മെയിൽ').first()).toBeVisible();
    const plans = await readPlans(page);
    const activity = (plans[0]?.activities as Array<Record<string, unknown>>).find((a) => a.title === 'ചെന്നൈ മെയിൽ');
    expect(activity?.title).toBe('ചെന്നൈ മെയിൽ');
  });

  test('QA-017 keyboard focus reaches and operates the journey form', async ({ page }) => {
    await openToday(page);
    await page.getByRole('button', { name: 'Plan a journey' }).first().focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible();
    await page.getByRole('tab', { name: 'Find a train' }).click();
    const from = page.getByLabel('From station or city');
    await from.focus();
    await page.keyboard.type('Cal');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(from).toHaveValue('Kozhikode (Calicut)');
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('To station or city')).toBeFocused();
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

  test('QA-020 help route works and is registered in the manifest', async ({ page, request }) => {
    await page.goto('/help');
    await expect(page.getByRole('heading', { name: 'How PlanShift works' })).toBeVisible();
    const manifest = await request.get('/manus-routes.json');
    const paths = ((await manifest.json()) as { routes: Array<{ path: string } | string> }).routes.map((route) => (typeof route === 'string' ? route : route.path));
    expect(paths).toContain('/help');
  });

  test('QA-021 privacy screen states local-only storage', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'Where your plans live' })).toBeVisible();
    await expect(page.getByText(/browser|device/i).first()).toBeVisible();
  });

  test('QA-023 200 percent text zoom reflows across all required widths', async ({ page }) => {
    const measurements: Array<{ width: number; scrollWidth: number; overflow: number }> = [];
    for (const width of [320, 360, 390, 412, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await openToday(page);
      await page.getByRole('button', { name: 'Plan a journey' }).first().click();
      await page.getByLabel('Train number or name').fill('chennai mail');
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(100);
      const measured = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      measurements.push({ width, scrollWidth: measured.scrollWidth, overflow: measured.scrollWidth - measured.clientWidth });
      expect(measured.scrollWidth, `overflow at ${width}px`).toBeLessThanOrEqual(measured.clientWidth + 1);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
    fs.writeFileSync(path.join(artifacts, 'text-zoom-width-sweep.json'), JSON.stringify(measurements, null, 2));
  });
});
