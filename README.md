# PlanShift

PlanShift 2.1 is an offline-first, mobile-first **proactive daily assistant and plan recovery PWA** built for cognitively accessible use. You keep the day you actually have: answer one contextual check-in, review one recommended plan, and approve it. Nothing changes until you approve it, completed work and protected commitments are never silently moved, and every accepted change can be undone or inspected in History.

Four experience options share the same data and engine: **Standard** (one clear recommendation), **Calm** (no decoration or progress counts), **One-Step** (one activity and one main button), and **Advanced** (scores and full search details). Recovery is guided, unknown durations and return times stay unknown, and unfinished reports are saved against the plan revision.

Built for the TechX CogniCraft 2026 solo hackathon. The app is a real installable PWA (not an APK or WebView), the scheduler is deterministic and local, and AI is an optional helper behind a server-side gateway.

- Live site (owner-only visibility): <https://planshift-aswqea7c.manus.space>
- Preview while the sandbox is running: <https://4173-iz2ouisjifv4nxnl1uren-57f66c5c.sg1.manus.computer>
- Source archive: `dist/planshift-source.zip` (created next to the project, excludes `node_modules`, `.git`, real `.env` files)

The 2.1 architecture, provider matrix, screenshots and verified results are in [`docs/planshift-2.1.md`](docs/planshift-2.1.md). The user guide is [`docs/user-guide-2.1.md`](docs/user-guide-2.1.md), and a seven-minute demo/presentation script is [`docs/planshift-2.1-demo.md`](docs/planshift-2.1-demo.md). The 2.0 feature matrix remains in [`docs/planshift-2.0.md`](docs/planshift-2.0.md).

## What works

| Area | Status |
| --- | --- |
| Day planning: add/edit/delete fixed or flexible activities, dependencies, buffers, resources, deadlines, allowed windows | Working |
| Today dashboard: current card, one primary action, next step, completion card, undo, full-day details | Working |
| Experience options: Standard, Calm, One-Step, Advanced on the same plans | Working |
| Guided recovery with presets, offline phrase checker, optional AI/voice, “I don’t know what to do” | Working |
| Unknown duration and unknown resource availability: conditional guidance, no invented values | Working |
| Persistent recovery drafts tied to plan and revision, with stale warnings | Working |
| Seven isolated example scenarios with consistent simulated clocks, including a delayed train | Working |
| Time-aware attention: one prioritized check-in on open/resume/date/revision/transport changes, with snooze and dismiss | Working |
| Structured journeys: train, metro, water metro, bus, walk, road and multimodal; legs, reservation, provenance and buffers | Working |
| RailRadar adapter and secure transport gateway with server-side key, validation, caching, limits and safe errors | Container gateway deployed; provider key not configured |
| Two-path train identity search: number/name/alias/typo/Malayalam and station/city route lookup | Working on a dated 36-service identity index; production index not configured |
| Manual journeys, unknown details, overnight arrivals and offline entry | Working |
| Missed/delayed train recovery, downstream connection warnings and real-alternative search when a provider is configured | Working; provider alternatives require a configured gateway |
| Live Indian Railways lookup on the deployed site | **Not configured** — no server provider key; JSON gateway returns a safe unavailable state |
| Onboarding, replayable welcome, Help screen, plain-language activity editor | Working |
| Recovery drafts, progress visibility, colour intensity and calm-mode settings | Working |
| Disruption reporting: 11 kinds (missed, delay, cancelled, rescheduled, overrun, resource unavailable, new commitment, reduced capacity, location change, interrupted, other) | Working |
| Deterministic local recovery engine with three strategies (Familiar, Protect what matters, Lighter day) | Working |
| Independent candidate validator (completed, locked, fixed, overlap, dependency, resource, horizon, past-move checks) | Working |
| Review → one recommended plan → approve → undo → revision history → restore | Working |
| IndexedDB persistence (Dexie), memory fallback that is clearly labelled | Working |
| Offline app shell and saved days (Workbox service worker, prompt-based updates) | Working |
| JSON backup export/import (replace or merge) | Working |
| Calendar `.ics` export and bounded import | Working |
| Optional AI interpretation of a free-text report (consent-gated, off by default, server-side key) | Gateway deployed and disabled by default; no AI key configured |
| Routines (save a set of activities, apply to another day) | Working |
| Activity splitting, automatic travel-time estimation, push notifications, cross-device sync, ticket booking | **Not implemented** — see `docs/limitations.md` |

## Requirements

- Node.js **>= 20.19** (tested with Node 22.23.4, npm 10.9.9)
- A modern Chromium-based browser for the tests. The app targets current Chrome/Edge/Safari/Firefox, but only Chromium was exercised here.

## Install and run

```bash
cd planshift
npm ci --legacy-peer-deps     # .npmrc already sets legacy-peer-deps=true
npm run dev                   # http://localhost:5173
```

`npm ci` uses the committed `package-lock.json`. The legacy peer-deps flag is needed because npm 10.9.9 hits an arborist `edgesOut` bug with vitest 4's peer dependencies; it does not change runtime behaviour.

Build and preview the production PWA:

```bash
npm run build                 # type-check + Vite build + service worker into dist/
npm run preview               # http://localhost:4173
```

The preview must be served over HTTPS (or localhost) for the service worker and install prompt to work. Behind a TLS terminator, `server/demo-server.mjs` can serve the same `dist/` and the AI and transport APIs:

```bash
AI_ENABLED=false npm run demo:serve            # static PWA + AI and transport routes
```

## Tests

```bash
npm run typecheck             # tsc -b, strict
npm test                      # Vitest: 143 unit, integration (fake IndexedDB) and gateway tests
npx playwright install chromium
npm run test:e2e              # builds, previews on 127.0.0.1:4175, runs 18 Chromium tests including axe
```

Latest measured results are recorded in `docs/evidence.md`. The mandatory-case matrix (D01–D45) is mapped to tests in `docs/validation.md`.

## Optional AI gateway

The browser never sees a provider key. It calls only `/api/capabilities` and `/api/interpret` on its own origin. The gateway:

- validates every request and model response with Zod,
- bounds body size (32 KiB), text (2,000 chars), activity projection (50 activities), timeouts (20 s) and output tokens,
- requires an optional shared demo code (`x-demo-code`) and applies per-IP and daily caps,
- never logs user text,
- returns a structured result that the user must confirm in the form before it is used.

Local demo gateway:

```bash
cp .env.example .env          # then edit: AI_ENABLED=true, OPENAI_API_KEY=..., AI_MODEL=..., AI_DEMO_CODE=...
set -a; . ./.env; set +a
npm run demo:serve            # http://localhost:4173
```

During `npm run dev`, Vite proxies `/api` to `http://127.0.0.1:8787`, so you can run the Cloudflare Worker locally:

```bash
cp .dev.vars.example .dev.vars   # fill in the same variables
npx wrangler dev --port 8787
```

Cloudflare Worker deployment (not performed here — no credentials were provided):

```bash
npx wrangler deploy
npx wrangler secret put OPENAI_API_KEY
```

See `docs/providers.md` for the API contract and `worker/gateway.mjs` for the shared implementation.

## Optional transport gateway

The browser never receives `RAILRADAR_API_KEY`. It calls normalized same-origin routes under `/api/transport/*`; `worker/transport-gateway.mjs` validates requests, restricts origins, applies per-IP/daily caps, caches, deduplicates and returns safe errors. `worker/providers/railradar.mjs` normalizes RailRadar schedules, trains-between results and live running status.

```bash
cp .env.example .env
# set RAILRADAR_API_KEY=... and TRANSPORT_ENABLED=true
set -a; . ./.env; set +a
npm run demo:serve
```

Without a key, the Journey Planner states that live lookup is unavailable and keeps manual entry and official NTES/IRCTC links working. The current owner-only static deployment has no provider key, so it does not claim live railway data. Endpoint contracts, costs and the provider matrix are in `docs/planshift-2.1.md`.

## Using the app

1. Open the app. Choose **Add activity** to build your day, or **Use a sample day** for a clearly labelled synthetic example.
2. When something changes, tap **Something changed**, choose what happened, pick the activity, and calculate options.
3. Review up to three options. Each shows the changes, what is kept, what is unresolved, and why. Accept one, or **Record the change only** to keep the schedule untouched.
4. **Undo** from the banner or History. History keeps every version; restoring an old version adds a new revision instead of deleting history.
5. Export a JSON backup or an `.ics` file from Settings / History. Import a backup from Settings.

Keyboard and screen-reader basics: all controls are native buttons/inputs, dialogs trap focus and restore it, toasts use a live region, and the layout works down to 320 px.

## Project structure

```
src/
  domain/        pure TypeScript: schemas (Zod), time (Luxon), planner, validator, attention,
                 transport rules, disruptions, dependencies, diff, ranking, explanations,
                 revisions, routines
  data/          Dexie database, transactional store abstraction (IndexedDB + memory),
                 repository (CAS commits, undo, backups), synthetic fixtures
  integrations/  ICS export/import (ical.js), AI client, transport client with cached/manual fallback
  app/           app store (useSyncExternalStore), router, PWA registration, App shell
  components/    timeline, activity cards, check-in card, transport recovery, sheet/dialog,
                 toasts, error boundary
  screens/       Today, Plan editor, Journey Planner, Recovery, Review, Focus, Routines,
                 History, Settings, Install help, Privacy
  styles/        design tokens and responsive styles
tests/
  unit/          time/DST, planner (D01–D45 subset), calendar/ICS
  integration/   repository with fake IndexedDB and memory store
  e2e/           Playwright: recovery flow, persistence, offline, manifest/SW, 320 px, history
worker/          Cloudflare Worker entry, AI gateway, secure transport gateway and RailRadar adapter
server/          local demo server (static dist + AI and transport API routes)
docs/            architecture, 2.1 capability matrix, validation, limitations, privacy,
                 providers, evidence, user guide, demo guide
```

## Data, privacy and backups

All plans, routines and history live in your browser's IndexedDB. There is no account, no analytics and no background upload. AI is off by default and only runs after explicit consent for that request. Read `docs/privacy.md` before using AI with sensitive text.

Browser storage can be evicted by the browser or the OS. Export a JSON backup regularly; import it on a new device or after clearing site data.

## Limitations

See `docs/limitations.md` for the full, honest list. The most important ones:

- Activity splitting is stored but not used by the planner.
- Automatic travel time is not estimated; structured journeys let you enter boarding and transfer buffers.
- The transport gateway is implemented and fixture-tested but **not live-configured** on the static deployment (no RailRadar key).
- The Cloudflare Worker is written and bundle-checked but **not deployed** (no credentials).
- The public preview runs the Node demo server with AI disabled unless configured; the demo rate limiter is per process and file-backed.
- Only Chromium E2E tests were run; no physical-device install or screen-reader audit was performed.
- The JS bundle is about 748 KB raw / ~225 KB gzip; code splitting is not implemented.

## License and third-party notices

Application code: MIT (see `LICENSE`). Dependency licenses and notices: `THIRD_PARTY_NOTICES.md`.
