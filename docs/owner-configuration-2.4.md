# PlanShift 2.4 owner configuration guide

The published application works without any provider key for local planning, manual journey entry, official Kochi static schedules and Loko browser-direct search. RailRadar and AI are optional server-side capabilities.

## Published runtime

| Setting | Value |
| --- | --- |
| Webdev project | `wdp_6fc3595d7165731764fec395` |
| Public URL | `https://planshift-aswqea7c.manus.space` |
| Build | `npm ci --legacy-peer-deps && npm run build` |
| Output | `dist` |
| Container | `Dockerfile` |
| Health path | `/health` |
| Routes | `/api/*` server, `/health` server, `/*` server |
| Auto-publish | Enabled by the project owner |

The container serves both the API and the static SPA. Do not replace it with static-only hosting; that would turn API requests into HTML fallbacks and break the JSON contracts.

## Optional RailRadar secret

Add `RAILRADAR_API_KEY` as a server-side secret in the Webdev project. Do not place it in a `VITE_` variable, source file or browser storage. After adding it, restart the container and check:

```bash
curl -sS https://planshift-aswqea7c.manus.space/api/transport/capabilities
curl -sS -X POST https://planshift-aswqea7c.manus.space/api/transport/journeys/search \
  -H 'content-type: application/json' \
  -d '{"from":"CLT","to":"TVC","date":"2026-12-15"}'
```

Capabilities must report the provider as enabled. A journey response must be JSON and must include provider provenance. Confirm the provider plan, quota and terms before enabling it for public use. PlanShift does not book, pay or query PNR.

## Loko

No key or environment variable is required. The browser calls `https://lokox.devh.in` only after an explicit search action. Keep the application CSP allowance to that origin. Public hosting may add its own analytics origin to the HTML response. Do not add a server proxy, scheduled polling, a scraper or a mirror. Do not run automated live batches against Loko; use the fixture suites for regression.

The client-side rate guard enforces at least 300 ms between calls. This is a client courtesy, not a server quota guarantee. If Loko changes its terms or origin, update `src/integrations/loko.ts`, the CSP and `docs/providers-loko.md` together.

## National identity index

The committed artifact is `public/data/railway-index.v1.json.gz`. It is a 2016 CC0 historical snapshot. To rebuild it:

```bash
npm run railway:build-index
```

Review `qa/artifacts/planshift-2.4/railway-index-quality.json`, update the SHA-256 and counts in the release documents, then run the national-index E2E test. Do not present the index as current operation. To update to a newer dataset, pin a new commit, verify its licence, rerun the quality checks and change the index version.

## Optional AI gateway

AI remains off by default. Configure the gateway credentials described in `docs/architecture.md` only if AI interpretation is wanted. The deterministic planner and manual journey paths do not depend on AI.

## Data and backup

Plans, revisions and settings live in IndexedDB in the user's browser profile. The server does not store them. Users should export JSON backups before clearing browser data. Replacing browser data requires the in-app confirmation.

## Health and release checks

```bash
curl -sS https://planshift-aswqea7c.manus.space/health
curl -sS https://planshift-aswqea7c.manus.space/api/transport/capabilities
curl -sSI https://planshift-aswqea7c.manus.space/data/railway-index.v1.json.gz
curl -sS https://planshift-aswqea7c.manus.space/api/unknown
```

Expected results: health JSON 200; capabilities JSON 200; index response with gzip content type; unknown API JSON 404. The unconfigured journey search returns JSON 503. A 200 HTML response from any API path is a routing failure.

## Accessibility and support boundaries

Automated axe and zoom checks pass. Human screen-reader testing, physical Android/iPhone testing and participant studies have not been performed. Do not advertise certified WCAG conformance or guaranteed background alarms. Calendar export remains the dependable reminder path.
