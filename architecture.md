# PlanShift — Architecture

React 19 + TypeScript (strict) + Vite 7 single-page app, built as an offline-first PWA. The full component-level description lives in `docs/architecture.md`; this root file describes the structure the hosting workflow needs.

## Layers

- **Domain** (`src/domain/`): pure TypeScript. Activity and day models, three recovery strategies, an independent validator that checks every proposal, and ICS serialization. No I/O, no framework.
- **Repository** (`src/data/`): Dexie/IndexedDB persistence with revisions, undo, and JSON backup. All user data stays on the device.
- **Gateway client** (`src/gateway/`): optional, typed client for the AI worker. Fails gracefully with a clear "unavailable" state when no gateway exists — as on the static hosted site.
- **UI** (`src/app/`, `src/screens/`, `src/components/`): screens for Today, plan editing, disruption entry, recovery review, focus, routines, history, settings, install help, and privacy, plus a small custom history router.
- **PWA**: `vite-plugin-pwa` (Workbox) in prompt mode; generated manifest and service worker served from the site root; navigation fallback to `index.html` with `/api/` excluded.
- **Optional worker** (`worker/`): Cloudflare-style gateway source for self-hosting AI suggestions. Not deployed by this static publication.

## Hosting shape

Static build output in `dist/` (`index.html`, hashed assets, `icons/`, `manifest.webmanifest`, `sw.js`, `manus-routes.json`). The host serves it as a single-page app with fallback for the routes listed in `public/manus-routes.json`; there is no server runtime and no database. The app is PWA `application_owned`: it supplies its own manifest link, manifest, icons, and service worker.

## Data flow

User input → domain engine produces candidate plans → validator rejects invalid ones → review screen shows diffs → explicit apply → repository writes a new revision. AI suggestions, when a gateway is configured, are advisory only and pass through the same validator and explicit-apply path.
