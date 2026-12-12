#!/usr/bin/env python3
"""Build the PlanShift 2.3 register from the immutable 474-case baseline.

Original rows are preserved in order. Statuses are refreshed only where fresh
evidence exists; unmatched original tests become NOT TESTED, never inferred.
New implementation tests are appended with NEW-* IDs.
"""
import csv
import json
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ART = ROOT / "artifacts"
OUT = ART / "planshift-2.3" / "test-case-register-2.3.csv"
SUMMARY = ART / "planshift-2.3" / "test-register-summary-2.3.json"
EVIDENCE = "qa/artifacts/planshift-2.3/vitest-junit-2.3.xml; qa/artifacts/planshift-2.3/e2e-results-2.3.json; qa/artifacts/planshift-2.3/qa-results-2.3.json; qa/artifacts/planshift-2.3/search-benchmark-2.3.csv; qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv"


def read_csv(path):
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def playwright_specs(report):
    found = []

    def walk(suite):
        for spec in suite.get("specs", []):
            statuses = [t.get("status") for t in spec.get("tests", [])]
            found.append((spec.get("title", ""), bool(spec.get("ok")), statuses, suite.get("title", "")))
        for child in suite.get("suites", []):
            walk(child)

    for suite in report.get("suites", []):
        walk(suite)
    return found


baseline = read_csv(ART / "test-case-register.csv")
assert len(baseline) == 474, len(baseline)

vitest = {}
for tc in ET.parse(ART / "planshift-2.3" / "vitest-junit-2.3.xml").getroot().findall(".//testcase"):
    name = tc.get("name", "")
    passed = tc.find("failure") is None and tc.find("error") is None
    vitest[name] = passed

e2e = {title: ok for title, ok, _statuses, _suite in playwright_specs(json.loads((ART / "planshift-2.3" / "e2e-results-2.3.json").read_text()))}
qa = {title.split(" ")[0]: ok for title, ok, _statuses, _suite in playwright_specs(json.loads((ART / "planshift-2.3" / "qa-results-2.3.json").read_text()))}
benchmark = {r["case_id"]: r for r in read_csv(ART / "planshift-2.3" / "search-benchmark-2.3.csv")}
probes = {r["test_id"]: r for r in read_csv(ART / "planshift-2.3" / "southern-railway-probes-2.3.csv")}

used_ut, used_e2e, used_qa = set(), set(), set()
rows = []
for original in baseline:
    row = dict(original)
    layer = row["layer"]
    if layer == "Unit/integration/gateway":
        passed = vitest.get(row["title"])
        if passed is None:
            row["status"] = "NOT TESTED"
            row["notes"] = "Original test title is not present in the 2.3 Vitest run; retained for traceability, not inferred as passing."
        else:
            used_ut.add(row["title"])
            row["status"] = "PASS" if passed else "FAIL"
            row["notes"] = "Re-executed in PlanShift 2.3; fixture/provider-key limits still apply."
        row["evidence"] = "qa/artifacts/planshift-2.3/vitest-junit-2.3.xml"
    elif layer == "End-to-end implementation":
        passed = e2e.get(row["title"])
        if passed is None:
            row["status"] = "NOT TESTED"
            row["notes"] = "Original E2E title is not present in the 2.3 suite; retained for traceability."
        else:
            used_e2e.add(row["title"])
            row["status"] = "PASS" if passed else "FAIL"
            row["notes"] = "Re-executed on Chromium against the rebuilt production preview."
        row["evidence"] = "qa/artifacts/planshift-2.3/e2e-results-2.3.json"
    elif layer == "Independent QA audit":
        test_id = row["test_id"]
        passed = qa.get(test_id)
        if passed is None:
            row["status"] = "NOT TESTED"
            row["notes"] = "Original QA case not present in the 2.3 audit run; retained for traceability."
        else:
            used_qa.add(test_id)
            row["status"] = "PASS" if passed else "FAIL"
            row["notes"] = "Re-executed against the production-shaped local server; this is not live-provider verification."
        row["evidence"] = "qa/artifacts/planshift-2.3/qa-results-2.3.json"
    elif layer == "Search benchmark":
        result = benchmark.get(row["test_id"])
        if result:
            row["status"] = result["status"]
            row["notes"] = result["actual_result"]
            row["evidence"] = "qa/artifacts/planshift-2.3/search-benchmark-2.3.csv"
    elif layer == "Southern Railway probe":
        result = probes.get(row["test_id"])
        if result:
            row["status"] = result["status"]
            row["notes"] = result["actual"]
            row["root_cause"] = result.get("root_cause", "")
            row["evidence"] = result["evidence"]
    rows.append(row)

new_rows = []
for title, passed in vitest.items():
    if title not in used_ut:
        new_rows.append({
            "test_id": f"NEW-UT-{len([r for r in new_rows if r['layer'] == 'Unit/integration/gateway']) + 1:03d}",
            "layer": "Unit/integration/gateway", "area": "new 2.3 test", "title": title,
            "environment": "Node 22 / Vitest", "status": "PASS" if passed else "FAIL",
            "evidence": "qa/artifacts/planshift-2.3/vitest-junit-2.3.xml",
            "notes": "Added in 2.3 for provider, transit, search, background or regression coverage.",
        })
for title, passed in e2e.items():
    if title not in used_e2e:
        new_rows.append({
            "test_id": f"NEW-E2E-{len([r for r in new_rows if r['layer'] == 'End-to-end implementation']) + 1:03d}",
            "layer": "End-to-end implementation", "area": "new 2.3 E2E", "title": title,
            "environment": "Chromium headless / rebuilt preview", "status": "PASS" if passed else "FAIL",
            "evidence": "qa/artifacts/planshift-2.3/e2e-results-2.3.json",
            "notes": "Added in 2.3 for official Kochi transit and provider identity hydration.",
        })
for test_id, passed in qa.items():
    if test_id not in used_qa:
        new_rows.append({
            "test_id": f"NEW-{test_id}", "layer": "Independent QA audit", "area": "new 2.3 QA", "title": test_id,
            "environment": "Chromium headless / production-shaped local server", "status": "PASS" if passed else "FAIL",
            "evidence": "qa/artifacts/planshift-2.3/qa-results-2.3.json",
            "notes": "Added in 2.3 for atomic approval and 200% reflow.",
        })
for test_id in ["TR-031", "TR-032"]:
    p = probes[test_id]
    new_rows.append({
        "test_id": f"NEW-{test_id}", "layer": "Southern Railway probe", "area": p["case_class"], "title": p["input"],
        "environment": "Local identity index; provider unauthenticated", "status": p["status"],
        "evidence": p["evidence"], "notes": p["actual"],
    })

all_rows = rows + new_rows
headers = list(baseline[0].keys())
with OUT.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=headers)
    w.writeheader()
    for row in all_rows:
        w.writerow({k: row.get(k, "") for k in headers})

counts = Counter(r["status"] for r in all_rows)
by_layer = defaultdict(Counter)
for r in all_rows:
    by_layer[r["layer"]][r["status"]] += 1

bench_by_type = defaultdict(Counter)
for r in benchmark.values():
    bench_by_type[r["query_type"]][r["status"]] += 1

summary = {
    "generated_at": "2026-12-12T22:20+05:30",
    "baseline_total": len(baseline),
    "new_cases": len(new_rows),
    "total_cases": len(all_rows),
    "original_rows_preserved": all_rows[:len(baseline)][0]["test_id"] == baseline[0]["test_id"],
    "status_counts": dict(counts),
    "by_layer": {k: dict(v) for k, v in by_layer.items()},
    "executions": {"vitest": len(vitest), "playwright_e2e": len(e2e), "qa_audit": len(qa), "search_queries": len(benchmark), "railway_probes": len(probes)},
    "search_by_query_type": {k: dict(v) for k, v in bench_by_type.items()},
    "evidence": EVIDENCE,
}
SUMMARY.write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps(summary, indent=2))
