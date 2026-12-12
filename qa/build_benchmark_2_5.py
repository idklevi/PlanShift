#!/usr/bin/env python3
"""Reconcile PlanShift 2.5 search, UI and live workflow statistics.

Every number below is read from one machine-readable result file. Identity
accuracy from the historical/frozen corpus is never presented as live
timetable accuracy.
"""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
E = ROOT / "artifacts" / "planshift-2.5"

bench = json.loads((E / "search-benchmark-2.5-summary.json").read_text())
holdout = json.loads((E / "search-holdout-2.5-summary.json").read_text())
ui = json.loads((E / "ui-silent-selection-2.5.json").read_text())


def live(name, predicate):
    path = E / name
    if not path.exists():
        return {"passed": 0, "denominator": 1, "source": str(path.relative_to(ROOT)), "note": "evidence missing"}
    data = json.loads(path.read_text())
    return {
        "passed": 1 if predicate(data) else 0,
        "denominator": 1,
        "source": f"qa/artifacts/planshift-2.5/{name}",
        "base": data.get("base"),
        "note": data.get("note", ""),
    }


metrics = [
    {"metric": "intent_classification", "passed": bench["intentAccuracy"]["correct"], "denominator": bench["intentAccuracy"]["denominator"], "scope": "frozen 237-case corpus", "source": "search-benchmark-2.5-summary.json", "claim": "Query-intent classification only."},
    {"metric": "train_identity_retrieval_top3", "passed": bench["serviceTop3"]["correct"], "denominator": bench["serviceTop3"]["denominator"], "scope": "frozen 237-case corpus", "source": "search-benchmark-2.5-summary.json", "claim": "Curated/national identity retrieval, not live timetable accuracy."},
    {"metric": "station_identification_top1", "passed": bench["stationTop1"]["correct"], "denominator": bench["stationTop1"]["denominator"], "scope": "frozen 237-case corpus", "source": "search-benchmark-2.5-summary.json", "claim": "Station identity and alias resolution."},
    {"metric": "positive_retrieval_case_pass", "passed": bench["pass"], "denominator": bench["denominator"], "scope": "frozen 237-case corpus", "source": "search-benchmark-2.5-summary.json", "claim": "All category-specific assertions for each frozen query."},
    {"metric": "negative_result_integrity", "passed": bench["noResultIntegrity"]["correct"], "denominator": bench["noResultIntegrity"]["denominator"], "scope": "frozen 237-case corpus", "source": "search-benchmark-2.5-summary.json", "claim": "Queries expected to produce no identity must not invent one."},
    {"metric": "holdout_case_pass", "passed": holdout["pass"], "denominator": holdout["denominator"], "scope": "independent 30-case holdout", "source": "search-holdout-2.5-summary.json", "claim": "Same rules, independent holdout."},
    {"metric": "holdout_intent_classification", "passed": holdout["intentAccuracy"]["correct"], "denominator": holdout["intentAccuracy"]["denominator"], "scope": "independent 30-case holdout", "source": "search-holdout-2.5-summary.json", "claim": "Holdout intent subset."},
    {"metric": "ui_silent_selection_safety", "passed": ui["casesMeasured"] - ui["wrongSilentSelections"], "denominator": ui["casesMeasured"], "scope": "13 ambiguous queries in the actual UI", "source": "ui-silent-selection-2.5.json", "claim": "No service or route may be silently selected from an ambiguous query."},
    {"metric": "actual_dated_journey_creation", **live("live-loko-dated-search.json", lambda d: bool(d.get("journeySaved"))), "scope": "deployed app, real Loko", "claim": "User-initiated dated search, selection and save."},
    {"metric": "actual_missed_train_recovery", **live("live-loko-missed-recovery.json", lambda d: bool(d.get("approved"))), "scope": "deployed app, real Loko", "claim": "Missed-train trigger, replacement staging, approval and Undo."},
    {"metric": "actual_live_status_check", **live("live-loko-status.json", lambda d: d.get("uiState") == "verified"), "scope": "deployed app, real Loko", "claim": "User-initiated status lookup; boarding remains explicit/unknown when not proven."},
]

report = {
    "release": "2.5",
    "generatedFrom": [
        "qa/artifacts/planshift-2.5/search-benchmark-2.5.csv",
        "qa/artifacts/planshift-2.5/search-benchmark-2.5-summary.json",
        "qa/artifacts/planshift-2.5/search-holdout-2.5.csv",
        "qa/artifacts/planshift-2.5/search-holdout-2.5-summary.json",
        "qa/artifacts/planshift-2.5/ui-silent-selection-2.5.json",
        "qa/artifacts/planshift-2.5/live-loko-dated-search.json",
        "qa/artifacts/planshift-2.5/live-loko-missed-recovery.json",
        "qa/artifacts/planshift-2.5/live-loko-status.json",
    ],
    "preservedCorpus": {"queries": 237, "holdouts": 30, "identityPass": bench["pass"], "holdoutPass": holdout["pass"]},
    "metrics": metrics,
    "byQueryType": bench["byType"],
    "interpretation": (
        "The 237 + 30 corpus measures identity, intent, station and negative-result behaviour. "
        "It does not measure live timetable accuracy. Live journey creation, recovery and status "
        "are separate one-case deployed checks backed by direct browser network evidence."
    ),
}
(E / "benchmark-2.5-report.json").write_text(json.dumps(report, indent=2) + "\n")

with (E / "benchmark-2.5-summary.csv").open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["metric", "passed", "denominator", "scope", "claim", "source"])
    for m in metrics:
        w.writerow([m["metric"], m["passed"], m["denominator"], m["scope"], m["claim"], m.get("source", "")])

print(json.dumps(report, indent=2))
