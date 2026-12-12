# PlanShift — Architecture

React 19 + TypeScript (strict) + Vite 7 single-page PWA with a Node container for the transport gateway. The component-level description lives in `docs/architecture.md`.

## Layers

- **Domain** (`src/domain/`): pure TypeScript. Activity and day models, three recovery strategies, an independent validator, railway identity/intent parsing, transit assessment and ICS serialization. No framework.
- **Repository** (`src/data/`): Dexie/IndexedDB persistence with revisions, undo, JSON backup and lazy national-index cache. User plans stay on the device.
- **Integrations** (`src/integrations/`): typed RailRadar server-gateway client and the keyless, browser-direct Loko adapter. Loko is called only after an explicit user action.
- **National identity index** (`src/data/nationalIndex.ts`): a 3.98 MB gzip artifact generated from pinned DataMeet CC0 data. It is fetched only when nationwide search is opened, decompressed with `DecompressionStream`, validated for provenance and cached in IndexedDB.
- **UI** (`src/app/`, `src/screens/`, `src/components/`): Today, journey planner, disruption entry, recovery review, focus, routines, history, settings, install help and privacy.
- **Server** (`server/`, `worker/`): Node demo/production server and transport gateway. `/api/*` and `/health` are routed before the SPA. Unconfigured provider searches return explicit JSON errors, not HTML fallback.
- **PWA**: `vite-plugin-pwa` (Workbox) in prompt mode with an application-owned manifest and service worker.

## Hosting shape

The Webdev project publishes a container. The Docker image installs dependencies, builds the Vite application and starts `server/demo-server.mjs`. Published routes send `/api/*` and `/health` to the server, then all other paths to the server's static SPA handler. The health path is `/health`.

## Data flow

User input → deterministic domain engine → validator → review diff → explicit apply → repository revision. Natural-language input may prefill a journey form, but never commits a selection. Provider results are normalized and stored with provenance. Loko requests go directly from the browser under its client-only terms; RailRadar requests go through the server only when a secret is configured.

## Provenance

Journey records carry operator/provider, source, retrieval time, schedule version, service reference, exact-versus-frequency-derived status, expected windows, uncertainty, staleness and user-modified fields. The national index carries a pinned source commit, CC0 licence and `currentOperation: false`.
