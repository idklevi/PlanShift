#!/usr/bin/env python3
"""Preserve the 2.4 defect register and record 2.5 fixes and open items."""
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "artifacts" / "planshift-2.5" / "defect-register-2.5.csv"
rows = list(csv.DictReader((ROOT / "artifacts" / "planshift-2.4" / "defect-register-2.4.csv").open(encoding="utf-8")))
fields = list(rows[0].keys())

for row in rows:
    if row["defect_id"] == "D-003":
        row["status"] = "MITIGATED"
        row["actual"] = (
            "RailRadar remains unconfigured and optional. Loko now backs dated search, missed-train recovery and live status "
            "through the deployed browser UI; three live Loko checks pass. Broad RailRadar-only coverage still requires a key."
        )
        row["evidence"] = "qa/artifacts/planshift-2.5/live-loko-dated-search.json; live-loko-missed-recovery.json; live-loko-status.json"
        row["recommended_fix"] = "Keep the gateway contract; configure RailRadar only if broader rail coverage is required."
        row["release_impact"] = "Not a blocker for Loko-supported user journeys."
    if row["defect_id"] == "D-018":
        row["status"] = "FIXED"
        row["actual"] = (
            "Check live status is now a user-initiated production action on saved railway journeys. It shows scheduled, expected and actual "
            "times, delay, last/next station, source/retrieval timestamps, freshness and provider, and keeps boarding unknown unless proven."
        )
        row["evidence"] = "qa/artifacts/planshift-2.5/live-loko-status.json; tests/e2e/transport-2.5.spec.ts"
        row["recommended_fix"] = "CheckinCard live-status action through providerManager; explicit uncertainty copy."
        row["regression_test"] = "live-status action performs one permitted Loko status lookup; transport-2.5 live-status UI test"
        row["release_impact"] = "None; verified on the deployed app."

new = [
    ("D-021", "P1", "FIXED", "Missed-train recovery", "Missed-train recovery depended on the unavailable RailRadar key",
     "Deployed app with no RailRadar key", "Miss a saved railway journey", "Report I missed it and request alternatives",
     "Permitted Loko replacement search without reconstructing the journey", "Deployed recovery returned real Loko replacements and committed only after approval",
     "qa/artifacts/planshift-2.5/live-loko-missed-recovery.json", "Recovery panel called the RailRadar-only path", "Route recovery through the shared capability-aware provider manager", "tests/unit/providerManager.test.ts; tests/e2e/transport-2.5.spec.ts; live gate", "None"),
    ("D-022", "P1", "FIXED", "Provider parity", "Transport callers used different provider paths and fallback semantics",
     "RailRadar absent; Loko available", "Search identities, dated journeys, replacements and status", "Use one facade and inspect attribution/fallback",
     "Consistent provider choice, attribution and freshness", "Successful Loko results no longer set degraded; degraded means a configured RailRadar fell back",
     "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml", "Provider logic duplicated across components", "Add src/integrations/providerManager.ts and migrate callers", "providerManager tests", "None"),
    ("D-023", "P1", "FIXED", "Live status", "Loko live status adapter had no production interface",
     "Saved railway journey", "Open check-in", "Check live status", "Show provider status or explicit unknown, never invented boarding",
     "Deployed UI performed one Loko POST and displayed a verified state", "qa/artifacts/planshift-2.5/live-loko-status.json", "Adapter was not wired to the UI", "Wire CheckinCard through providerManager and persist status metadata", "transport-2.5 live-status UI test; live gate", "None"),
    ("D-024", "P2", "FIXED", "Cache provenance", "Cached Loko responses could lose their original retrieval timestamp and be presented as fresh",
     "Repeated dated search within cache lifetime", "Search, select and stage a cached candidate", "Retain retrieval time, cache age, expiry, provider, quality and uncertainty",
     "Cache metadata survives selection, persistence, staging and review", "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml", "Freshness reset during staging", "Preserve meta in manager and store; display cache provenance", "preserves the original retrieval timestamp and cache age on a cache hit; keeps cached results conditional", "None"),
    ("D-025", "P2", "FIXED", "Service date", "Service-origin date was assumed equal to boarding date",
     "Overnight or previous-day-origin service", "Validate candidates across midnight, month and year boundaries", "Derive origin from provider day semantics or retain uncertainty",
     "Previous-day origins and boundaries are handled explicitly", "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml", "Same-day assumption in candidate construction", "Use from_stop.day_num and provider dates; expose derived/uncertain origin", "derives a previous-day origin for a day-2 boarding; handles month and year boundaries", "None"),
    ("D-026", "P1", "FIXED", "Candidate validation", "Alternative feasibility was optimistic and coupled to the recovery UI",
     "Missed train; multiple candidate journeys", "Validate identity, direction, time, access, buffer, cancellation and deadline", "Four explicit outcomes and no guaranteed catch from a timetable",
     "Independent validator returns feasible, conditional, uncertain or infeasible", "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml", "Validation embedded in presentation logic", "Add src/domain/railCandidates.ts with explicit evidence inputs", "tests/unit/railCandidates.test.ts (13 tests)", "None"),
    ("D-027", "P2", "FIXED", "Multimodal recovery", "Unknown transfer duration was treated as zero in some multimodal paths",
     "Missed metro or delayed railway arrival", "Assess walking, metro, Water Metro and railway transfers", "Unknown stays unknown; completed legs are preserved; later legs recalculate",
     "17 multimodal tests pass including unknown walking/transfer durations", "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml", "Optional durations defaulted to zero", "Distinguish missing from zero and preserve uncertainty", "tests/unit/transit.test.ts (5 new 2.5 scenarios)", "None"),
    ("D-028", "P2", "FIXED", "Provider labels", "Fresh Loko results were labelled saved/non-live because RailRadar was absent",
     "No RailRadar key", "Inspect planner and check-in provenance", "Provider-aware labels only", "Fresh Loko data is presented as fresh Loko data; cached data retains cache labels",
     "qa/artifacts/planshift-2.5/e2e-results-2.5.json", "Fallback flag conflated with data freshness", "Separate fallback from cache/live state and correct copy", "transport-2.5 E2E tests", "None"),
    ("D-029", "P2", "FIXED", "Search ambiguity", "Ambiguous railway queries could silently select a service or route",
     "Actual production planner", "Enter 13 ambiguous queries", "No silent identity/route selection", "0 wrong silent selections across 13 measured queries",
     "qa/artifacts/planshift-2.5/ui-silent-selection-2.5.json", "Selection state could be inferred from the first result", "Measure and assert no implicit selection; keep ambiguity visible", "tests/e2e/silent-selection-2.5.spec.ts", "None"),
    ("D-030", "P2", "FIXED", "Benchmark reporting", "Search identity statistics were mixed with live timetable claims",
     "Frozen corpus and deployed live checks", "Read benchmark report", "Separate identity, UI and live workflow metrics with shared sources", "2.5 report has one metric table sourced from CSV/JSON; live checks are separate",
     "qa/artifacts/planshift-2.5/benchmark-2.5-report.json", "Historical identity accuracy presented as live accuracy", "Reconcile every metric from machine-readable results", "qa/build_benchmark_2_5.py; benchmark-2.5 tests", "None"),
    ("D-031", "P2", "FIXED", "Boarding workflow", "Boarding question lacked all five explicit choices at departure",
     "Activity at/past departure", "Open check-in", "Ask Were you able to board? with five choices", "Yes/boarded, missed, still waiting, on my way and answer later are available",
     "qa/artifacts/planshift-2.5/e2e-results-2.5.json", "Attention model did not distinguish all boarding states", "Extend attention actions and store responses", "transport-2.5 E2E; attention unit tests", "None"),
    ("D-032", "P2", "FIXED", "Delayed-train choices", "Delayed-train recovery lacked waiting, aboard, unable and unknown-delay paths",
     "Delayed service", "Open check-in", "Offer wait, find another, adjust downstream and unknown delay", "All paths are present and do not auto-mark the train missed",
     "qa/artifacts/planshift-2.5/e2e-results-2.5.json", "Single generic delay action", "Expand context actions and preserve unknown delay", "attention/transport tests", "None"),
    ("D-033", "P3", "FIXED", "Test determinism", "Proactive check-in test assumed the browser clock matched IST",
     "CI browsers in UTC", "Add activity at 12:00 with a fixed clock", "Deterministic across Chromium, Firefox and WebKit", "Fixed browser-local clock five minutes before the activity; 3/3 pass",
     "qa/artifacts/planshift-2.5/firefox-e2e-run-2.5.txt; webkit-e2e-run-2.5.txt", "Clock epoch and browser timezone differed", "Use browser-local wall-clock fixture", "app.spec.ts proactive check-in", "None"),
]

for item in new:
    did, sev, status, area, title, env, pre, steps, expected, actual, evidence, source, root, fix = item[:14]
    regression = item[13] if len(item) == 15 else fix
    impact = item[-1]
    rows.append({
        "defect_id": did, "severity": sev, "status": status, "area": area, "title": title,
        "environment": env, "preconditions": pre, "steps": steps, "expected": expected,
        "actual": actual, "evidence": evidence, "source_reference": source,
        "root_cause": root, "recommended_fix": fix, "regression_test": regression,
        "release_impact": impact,
    })

with OUT.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=fields)
    w.writeheader()
    for row in rows:
        w.writerow({k: row.get(k, "") for k in fields})
print(f"wrote {len(rows)} defects to {OUT}")
