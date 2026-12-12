# AI gateway and providers

PlanShift's core never needs a network. AI is an optional interpretation layer behind a same-origin gateway. The browser has no provider key and no direct provider URL.

## Components

| Component | Purpose |
| --- | --- |
| `worker/gateway.mjs` | Shared implementation: Zod request/response schemas, prompt, provider call, validation, limits, error mapping. Plain ESM so it runs in Workers and Node. |
| `worker/index.ts` | Cloudflare Worker entry: routing, per-isolate limiter, JSON 404, security headers. |
| `server/demo-server.mjs` | Node server: serves `dist/`, exposes the same API, file-backed daily counter. |
| `src/integrations/ai.ts` | Browser client: capability check, projection, 20 s abort, one attempt, Zod validation. |

## API

### `GET /api/capabilities`

```json
{
  "aiEnabled": true,
  "aiAuthorized": false,
  "webSearchEnabled": false,
  "providers": [{ "id": "openai", "enabled": true }],
  "version": "1.0.0",
  "requiresDemoCode": true
}
```

`aiEnabled` requires `AI_ENABLED=true` and a key. `aiAuthorized` is false when a demo code is required, so the UI asks for it. `Cache-Control: no-store`.

### `POST /api/interpret`

Headers: `content-type: application/json`, optional `x-demo-code`.

Request (validated by `InterpretRequestSchema`):

```json
{
  "requestId": "uuid",
  "planId": "plan-id",
  "baseRevision": 3,
  "localNowIso": "2026-12-12T10:30:00+05:30",
  "timeZone": "Asia/Kolkata",
  "text": "The lecture ran 25 minutes over.",
  "selectedActivityIds": ["act-1"],
  "activities": [
    {
      "id": "act-1", "title": "Assignment", "status": "planned",
      "scheduledStart": "2026-12-12T07:30:00.000Z",
      "scheduledEnd": "2026-12-12T09:00:00.000Z",
      "durationMin": 90, "fixed": false, "priority": "essential",
      "resourceIds": [], "dependencyIds": []
    }
  ],
  "resources": [{ "id": "res-1", "name": "Laptop", "available": true }]
}
```

Success (200) returns the interpreted fields plus `requiresConfirmation: true` and a `usage` object (provider, model, latency, token counts). `requestId` and `baseRevision` are always overwritten with the request values; model-supplied IDs are rejected unless they exist in the request.

Errors are JSON with a stable code and no user text: `ai_disabled` (503), `unauthorized` (401), `too_large` (413), `invalid_json` / `invalid_request` (400), `quota_exceeded` (429, with `retry-after`), `provider_rate_limited` (429), `provider_error` / `provider_unreachable` / `invalid_model_output` (502), `timeout` (504), `not_found` (404).

## Limits

| Limit | Value |
| --- | --- |
| Request body | 32 KiB |
| Report text | 2,000 characters |
| Activities in projection | 50 (client also limits to 50) |
| Resources | 30 |
| Timeout | 20 s (client and gateway) |
| Output tokens | 4,000 (`AI_MAX_OUTPUT_TOKENS`) |
| Per IP | 20 per hour |
| Global | `AI_DAILY_CAP`, default 50 per UTC day |
| Retries | None |

## Configuration

| Variable | Where | Meaning |
| --- | --- | --- |
| `AI_ENABLED` | Worker var / demo env | `true` enables AI (a key is still required). |
| `OPENAI_API_KEY` | Worker secret / demo env | Provider key; never client-side. |
| `OPENAI_API_BASE` | Worker var / demo env | OpenAI-compatible base URL (default `https://api.openai.com/v1`). |
| `AI_MODEL` | Worker var / demo env | Model name (default `gpt-5-mini`). |
| `AI_DEMO_CODE` | Worker secret / demo env | Optional shared code required in `x-demo-code`. |
| `AI_DAILY_CAP` | Worker var / demo env | Global daily cap (demo server). |
| `AI_MAX_OUTPUT_TOKENS` | Worker var / demo env | Output token cap. |

## Local usage

```bash
cp .env.example .env   # edit AI_ENABLED, OPENAI_API_KEY, AI_MODEL, AI_DEMO_CODE
set -a; . ./.env; set +a
npm run demo:serve     # http://localhost:4173
```

For `npm run dev` (port 5173), Vite proxies `/api` to `http://127.0.0.1:8787`; run the Worker locally there:

```bash
cp .dev.vars.example .dev.vars   # fill in
npx wrangler dev --port 8787
```

## Cloudflare Worker deployment (not performed)

```bash
npx wrangler deploy
npx wrangler secret put OPENAI_API_KEY
# optionally: npx wrangler secret put AI_DEMO_CODE
```

`wrangler.jsonc` sets `AI_ENABLED=false` and `AI_MODEL=gpt-5-mini` as defaults. The Worker does not serve the static app; host `dist/` separately (Cloudflare Pages, any static host) and route `/api/*` to the Worker. Alternatively set up Workers Assets and point the Worker at `dist/`.

No Cloudflare account, API token or domain was available in this environment, so the Worker was **not deployed**. It was bundled with esbuild (750 KB including Zod) to confirm it compiles, and the shared gateway was exercised through the Node demo server with a real provider call.

## Models tested

| Model | Result |
| --- | --- |
| `gpt-5-mini` via the sandbox proxy | Works with `max_completion_tokens` ≥ 4,000; about 15 s for a realistic prompt, which exceeds the 20 s budget only occasionally; `max_tokens: 800` was consumed entirely by reasoning and produced no content. |
| `gemini-3.8-flash` via the sandbox proxy | Works, about 4–8 s, used for the public preview and the recorded real call. |

Model availability depends on your provider; if the model is unknown the gateway returns a provider error and the app falls back to manual entry. The separate transport gateway below documents rail integration; weather and map providers are not integrated.

## Security notes

The gateway validates input and output, rejects unknown IDs, forces `requiresConfirmation`, strips model-chosen request IDs and revisions, and never logs text or keys. It is not a substitute for authentication: the demo code is a shared rate-limit gate. For a real deployment, put the Worker behind Cloudflare Access or your own auth if the AI budget is sensitive, and keep `AI_DAILY_CAP` low.

## Transport gateway (PlanShift 2.1)

The transport gateway is a separate normalized facade. It shares the Worker/demo-server pattern but not the AI prompt or model code. The browser calls only `/api/transport/*`; `RAILRADAR_API_KEY` is server-only.

### Routes

| Method | Route | Result |
| --- | --- | --- |
| GET | `/api/transport/capabilities` | provider/mode availability, attribution, manual-entry guarantee |
| GET | `/api/transport/stations?q=` | station matches |
| POST | `/api/transport/journeys/search` | trains between two stations, with feasibility reasons |
| GET | `/api/transport/trains?from=&to=&date=` | normalized trains-between data |
| GET | `/api/transport/trains/:number/schedule?serviceDate=&from=&to=` | schedule and requested segment |
| GET | `/api/transport/trains/:number/status?date=&from=&to=` | running status and segment validity |

Successful responses use `{ success: true, data, meta }`. `meta.dataKind` is `live`, `cached` or `schedule`; `meta.cached` distinguishes a saved result. Errors use `{ success: false, error: { code, message } }`.

### Controls

- Methods are restricted per route; journey search requires POST.
- Station codes are 1–10 alphanumeric characters; train numbers are bounded; dates must be real `YYYY-MM-DD` values; request bodies are capped at 8 KiB.
- `TRANSPORT_ALLOWED_ORIGINS` is a comma-separated allowlist. Same-host browser origins are accepted; unrelated origins get 403.
- Per-IP hourly and global daily caps default to 30 and 150.
- Schedule/station cache TTL is capped at six hours; live status is cached for at most 90 seconds. Concurrent identical requests share one upstream call.
- Upstream failures map to safe codes and messages; raw provider bodies and credentials are not returned.
- `TRANSPORT_ENABLED=false` disables lookups while preserving capabilities and manual entry.

### Provider boundary

RailRadar is an independent aggregator, not IRCTC, CRIS or Indian Railways. The adapter normalizes documented live-status, schedule and trains-between fields, including IST and service-day offsets. Reservation data is not authoritative. The UI links to NTES and IRCTC for official verification.

No real key was available. The adapter and routes are fixture-tested only; the deployed static site reports live lookup as unavailable.

### Configuration

```bash
TRANSPORT_ENABLED=true
RAILRADAR_API_KEY=...
RAILRADAR_BASE_URL=https://api.railradar.in
RAILRADAR_TIMEOUT_MS=12000
TRANSPORT_CACHE_TTL_SEC=600
TRANSPORT_PER_IP_PER_HOUR=30
TRANSPORT_DAILY_CAP=150
TRANSPORT_ALLOWED_ORIGINS=https://your-app.example
```

The free provider plan is documented as 500 requests/month; the Developer plan as ₹999 + 18% GST for 30,000 requests. PlanShift's own caps are engineering defaults, not a guarantee of provider quota.
