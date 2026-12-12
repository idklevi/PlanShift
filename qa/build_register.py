#!/usr/bin/env python3
"""Unify unit, E2E, QA, search-benchmark and rail-probe cases into one register."""
import csv
import json
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ART = ROOT / "artifacts"
OUT = ART / "test-case-register.csv"


def playwright_specs(report):
    found = []

    def walk(suite):
        for spec in suite.get("specs", []):
            statuses = [t.get("status") for t in spec.get("tests", [])]
            found.append((spec.get("title", ""), spec.get("ok", False), statuses, suite.get("title", "")))
        for child in suite.get("suites", []):
            walk(child)

    for suite in report.get("suites", []):
        walk(suite)
    return found


rows = []
xml = ET.parse(ART / "vitest-junit.xml").getroot()
for i, tc in enumerate(xml.findall(".//testcase"), 1):
    failure = tc.find("failure") is not None
    rows.append({
        "test_id": f"UT-{i:03d}", "layer": "Unit/integration/gateway",
        "area": tc.get("classname", "").split("/")[-1],
        "title": tc.get("name", ""), "environment": "Node 22 / Vitest / Chromium-unrelated",
        "status": "FAIL" if failure else "PASS",
        "evidence": "qa/artifacts/vitest-run.txt; qa/artifacts/vitest-junit.xml",
        "notes": "Existing implementation test; fixture-only provider coverage.",
    })

e2e = json.loads((ART / "e2e-results.json").read_text())
for i, (title, ok, statuses, suite) in enumerate(playwright_specs(e2e), 1):
    rows.append({
        "test_id": f"E2E-{i:03d}", "layer": "End-to-end implementation",
        "area": suite, "title": title, "environment": "Chromium headless / local preview 4176",
        "status": "PASS" if ok else "FAIL",
        "evidence": "qa/artifacts/e2e-run.txt; qa/artifacts/e2e-results.json",
        "notes": "Existing implementation E2E suite.",
    })

qa = json.loads((ART / "playwright-results.json").read_text())
for title, ok, statuses, suite in playwright_specs(qa):
    test_id = title.split(" ")[0]
    rows.append({
        "test_id": test_id, "layer": "Independent QA audit",
        "area": suite, "title": title, "environment": "Chromium headless / live deployment + local preview",
        "status": "PASS" if ok else "FAIL",
        "evidence": "qa/artifacts/live-qa-run.txt; qa/artifacts/local-qa-run.txt; qa/artifacts/playwright-results.json",
        "notes": "21 unique cases run locally and against live; QA-018 fails only on live at 200% text zoom.",
    })

with (ART / "search-benchmark.csv").open(encoding="utf-8") as f:
    for r in csv.DictReader(f):
        rows.append({
            "test_id": r["case_id"], "layer": "Search benchmark",
            "area": r["query_type"], "title": r["query"],
            "environment": "Live UI + source inspection",
            "status": r["status"], "evidence": "qa/artifacts/search-benchmark.csv",
            "notes": r["actual_result"],
        })

with (ART / "southern-railway-probes.csv").open(encoding="utf-8") as f:
    for r in csv.DictReader(f):
        rows.append({
            "test_id": r["test_id"], "layer": "Southern Railway probe",
            "area": r["case_class"], "title": r["input"],
            "environment": "Live UI + source inspection",
            "status": r["status"], "evidence": r["evidence"], "notes": r["actual"],
        })

with OUT.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)

counts = Counter(r["status"] for r in rows)
by_layer = {}
for r in rows:
    by_layer.setdefault(r["layer"], Counter())[r["status"]] += 1
summary = {
    "total_cases": len(rows),
    "status_counts": dict(counts),
    "by_layer": {k: dict(v) for k, v in by_layer.items()},
    "automated_unique": sum(1 for r in rows if r["layer"] in {"Unit/integration/gateway", "End-to-end implementation", "Independent QA audit"}),
    "automated_executions": 143 + 18 + 21 + 21,
}
(ART / "test-register-summary.json").write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps(summary, indent=2))
