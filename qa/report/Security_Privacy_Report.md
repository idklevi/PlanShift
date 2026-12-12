# Security and Privacy Report

**Target:** live static PWA at <https://planshift-aswqea7c.manus.space>  
**Method:** response-header inspection, source review of data paths, privacy-screen check, provider boundary review. No penetration test or authenticated attack was possible because there are no accounts.

## 1. Headers

| Header | Present | Assessment |
|---|---|---|
| `Strict-Transport-Security` | Yes | `max-age=31536000; includeSubDomains; preload` |
| `X-Content-Type-Options` | Yes | `nosniff` |
| `Content-Security-Policy` | **No** | Missing; no script/style/frame restrictions |
| `X-Frame-Options` | **No** | No clickjacking protection |
| `Referrer-Policy` | **No** | Referrer behavior left to browser defaults |
| `Permissions-Policy` | **No** | Camera/microphone/geolocation not explicitly disabled |
| `Cache-Control` | Yes | HTML `no-cache, no-store, must-revalidate` |
| Hashed JS caching | Yes | 90 days, appropriate for immutable assets |

The missing four headers are D-006. For a local-first app with no third-party scripts, the practical risk is moderate, but a public release should add a restrictive CSP, `frame-ancestors 'none'`, `strict-origin-when-cross-origin`, and a minimal Permissions-Policy.

## 2. Data storage and privacy

Plans, routines, revisions, disruptions, drafts, settings and evidence are stored in IndexedDB database `planshift` in the browser profile. There are no accounts, cloud sync or multi-device merge. The privacy screen “Where your plans live” explains local storage. QA-021 passed.

Risks that remain explicit:

- Browser/OS storage eviction can delete data; users must export JSON backups.
- Private browsing or blocked IndexedDB falls back to memory; data is lost on reload.
- Two open tabs are not synchronized live; stale commits are rejected but the other tab does not update until reload.
- Backup import is limited to 5 MB and validated with Zod; duplicate plan IDs are rejected.
- No `navigator.storage.persist()` request is made.
- No structured logging, metrics or error reporting service is configured.

This is a reasonable privacy posture for a local-first demo. It is not a backup or multi-device guarantee.

## 3. Authentication and authorization

There is no login, no server-side user data and no multi-user authorization surface. The live site is owner-only. No credential or session attack surface exists in the deployed static app. The transport gateway, if deployed, would need a server-held provider key; the key must never be shipped to the browser.

## 4. Provider and AI boundaries

RailRadar is an independent aggregator, not an official Indian Railways/IRCTC/CRIS service. Its reservation data is not authoritative. Provider terms prohibit resale, bulk redistribution or building a competing data service. PlanShift does not currently call the provider, so no live key or provider data is exposed.

The AI gateway is optional and off by default. Existing tests cover refusal when AI is disabled, demo-code checks, malformed/oversized/schema-invalid bodies, prompt-injection mitigation and manual fallback. No live AI provider or Cloudflare Worker deployment was tested. AI is not allowed to invent transport facts.

## 5. Injection, XSS and supply chain

The app is React with schema validation and no `dangerouslySetInnerHTML` in the reviewed paths. Provider/AI output is normalized and schema-checked. The main residual risks are the missing CSP (defense in depth), third-party dependency compromise, and a future gateway that trusts unvalidated provider payloads. No SCA/dependency audit, CSP bypass test or penetration test was performed.

## 6. Privacy of test data

All QA contexts were fresh. Test plans and mocked provider responses were local to the test browser and discarded. No real user data, PNR or personal journey was used. The live site was not redeployed or modified.

## 7. Verdict

**CONDITIONAL GO for a private demo; NO-GO for public release until D-006 is fixed.** HSTS, nosniff, local-only storage, honest provider labeling and no-account architecture are strengths. Missing CSP/frame/referrer/permissions headers and the absence of an independent penetration test prevent a public security sign-off.
