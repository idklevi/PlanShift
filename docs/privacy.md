# Privacy

PlanShift is designed so the core product needs no account, no analytics and no network. This document describes exactly what is stored, what leaves the device, and what controls you have.

## What is stored, and where

Everything you enter — plans, activities, resources, routines, reports, revisions, settings and AI consent state — is stored in your browser's IndexedDB for this origin. Nothing is uploaded by the core app. There is no server-side user database in this build.

The only files the app writes are local: an optional JSON backup you export, and an optional `.ics` file you export. Backup files contain your plans and history in readable JSON, so treat them like personal documents.

## What leaves the device

Without AI, nothing leaves the device except loading the app itself. The app does not call analytics, fonts, CDNs or third-party scripts at runtime.

With AI, one request is sent to the PlanShift gateway on the same origin, which forwards a prompt to the configured provider. The request contains only the projection built by `buildProjection`:

- your free-text report (up to 2,000 characters);
- the selected activities and activities scheduled within ±4 hours of now (up to 50), with IDs, titles, times, durations, status, fixed flag, priority and resource IDs;
- resource names and availability (up to 30);
- the current local time and IANA time zone;
- a random request ID and the plan revision.

It does **not** include history, revisions, backups, settings, other days, your name, contacts or location coordinates. There is no web search and no external data lookup.

The gateway sends the prompt to the configured provider (default: an OpenAI-compatible chat completions endpoint). The provider's own retention and training policies apply to that request; check them before sending sensitive text. PlanShift does not store the request or response server-side. The demo server keeps only an aggregate usage counter (date, count, hashed-by-IP counters) in a local file; it does not store report text.

## Consent

AI is off by default. The first time you tap "Interpret with AI", a consent sheet explains what will be sent and why. You can decline and use the manual form; the planner and all recovery features work identically without AI. Consent is recorded per plan in settings (`aiShareConsentVersion`) and can be withdrawn in Settings. Changing the consent text version requires consent again.

## Secrets

The provider API key exists only in the Worker secret store or the demo server's environment. It is never included in the client bundle, IndexedDB, URLs, logs or backups. The gateway never logs request bodies or model output. A test asserts that responses and headers do not contain the key.

The optional demo access code (`AI_DEMO_CODE`) is a shared secret sent in the `x-demo-code` header. It is a rate-limit gate, not user authentication; do not treat it as identity.

## Retention and deletion

Your data stays until you delete it. You can delete a day, clear all data in Settings, or clear site data in the browser. History is capped at 50 revisions per plan and is deleted with the plan. Backups you exported remain wherever you saved them and are outside the app's control.

## Security headers and transport

The demo server sends `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` and a restrictive permissions policy. The service worker caches only app assets, never API responses. AI requests are same-origin POSTs with `cache: 'no-store'`.

## Children and sensitive data

The app is a general planning tool. Do not enter medical, legal or financial details into AI reports; the AI prompt is not designed for professional advice and the provider will process whatever text you send. Use the manual form for anything sensitive.

## Contact

This is a hackathon build; there is no data controller organisation behind it. For a deployment, the operator of the gateway is responsible for provider terms, retention and any applicable privacy law.
