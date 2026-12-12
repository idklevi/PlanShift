# Remediation Roadmap

The order is deliberate: fix plan integrity and accessibility before adding more data surfaces. A live provider on top of an unsafe approval flow would increase the damage radius.

## Phase 0 — Stop-ship fixes (before any beta)

| Priority | Defect | Action | Acceptance gate |
|---|---|---|---|
| P1 | D-002 pre-approval mutation | Stage the candidate in recovery state; perform `addActivity`, `recordCheckin` and dependency rewrites only in the approval commit; add cancel/rollback. | Abort at every review step leaves the plan byte-for-byte unchanged; approve produces one revision. |
| P1 | D-003 live gateway absent | Deploy the gateway behind HTTPS with a server-held key; return JSON 503 when unconfigured; stop SPA HTML fallback for `/api/*`. | Live capabilities is JSON; unconfigured is 503 JSON; configured fixture returns a dated service. |
| P2 | D-011 text-zoom overflow | Make grid tracks shrinkable (`minmax(0, 1fr)` or `minmax(min(100%, 16rem), 1fr)`), add `min-width: 0` to fields/inputs, use fluid padding. | 200% zoom at 320/390/768 has ≤1 px overflow on every form row. |
| P2 | D-006 missing headers | Add CSP, `frame-ancestors 'none'`, Referrer-Policy and Permissions-Policy. | Header assertions pass and the app/service worker still load. |
| P2 | D-005 manifest gaps | Add `/journey/new` and `/help`; add a router-to-manifest CI check. | Every public route appears in the manifest. |

## Phase 1 — Search foundation

Build a real search layer, not a hard-coded timetable. It needs train numbers, names, station codes/names, aliases, transliterations, typo tolerance, direction/date context, deterministic ranking, an ambiguity picker, a no-result state and cached/offline labeling.

**Acceptance:** at least 90% exact train-number resolution, at least 80% partial-name success, at least 80% typo tolerance, 100% correct direction on the 30 identity probes, no wrong auto-selection on ambiguous queries, and measurable latency. Run the 237-case benchmark and report actual numbers, including failures.

**Do not** mark search PASS because a provider returns something. A result must be relevant, dated, directionally correct and feasible.

## Phase 2 — Real rail data and recovery

Connect RailRadar (or another licensed provider) through the deployed gateway. Verify live status, delay, platform, cancellation/exception shapes, rate limits, stale cache and provider outage behavior. Add server-side monitoring and optional push only if the product can actually deliver it.

**Acceptance:** a live train journey can be created from provider data, refreshed, and recovered after a simulated delay; no plan mutation occurs before approval; every provider field has provenance and retrieval time; live tests are no longer BLOCKED.

## Phase 3 — Kochi multimodal

Start with a licensed Kochi Metro GTFS snapshot and a deterministic importer. Add Water Metro and KSRTC/bus feeds only after licence, freshness and coverage review. Compute connections with explicit walking/transfer buffers; label scheduled vs real-time and stale data.

**Acceptance:** fixture GTFS import, stop lookup, connection feasibility, service exceptions and stale-feed warnings pass. Do not claim live bus/water data without a live feed test.

## Phase 4 — Accessibility, security and release evidence

Commission a manual WCAG 2.2 AA audit with a screen-reader user and, separately, a neurodivergent participant study. Test Firefox, Safari, iOS and a physical Android device. Add slow-3G/Lighthouse, soak and multi-tab tests. Add CSP reporting and a dependency/security review.

**Acceptance:** no open P1/P2 accessibility defects; manual audit report; cross-browser matrix; CSP present; independent security review; performance budget met on a throttled mobile profile.

## Suggested sequencing

Phase 0 is days, not weeks. Phase 1 and Phase 2 should be separate releases: search without live data is still useful if it is honest about staleness; live data without search is not discoverable. Phase 3 is a distinct product bet and should not block the rail release. Phase 4 is the public-release gate.

Do not use the 52/100 score as a marketing number. Use it to show what is real: manual planning and deterministic recovery are credible; search, live rail data and public-release assurance are not.
