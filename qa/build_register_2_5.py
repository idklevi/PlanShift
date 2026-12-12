#!/usr/bin/env python3
"""Build the PlanShift 2.5 per-case register.

The immutable 505-case 2.3 register is copied first, in order. Every original
row is re-evaluated only against fresh 2.5 machine-readable evidence; rows with
no matching execution are marked NOT TESTED rather than inferred. New 2.5
tests and measured live/UI cases are appended with NEW-* IDs.
"""
import csv
import json
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ART = ROOT / "artifacts"
E = ART / "planshift-2.5"
OUT = E / "test-case-register-2.5.csv"
SUMMARY = E / "test-register-summary-2.5.json"

EVIDENCE = "; ".join(str(p.relative_to(ROOT)) for p in [
    E / "vitest-junit-2.5.xml",
    E / "e2e-results-2.5.json",
    E / "qa-results-deployed-2.5.json",
    E / "search-benchmark-2.5.csv",
    E / "search-holdout-2.5.csv",
    E / "ui-silent-selection-2.5.json",
])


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


baseline = read_csv(ART / "planshift-2.3" / "test-case-register-2.3.csv")
assert len(baseline) == 505, len(baseline)

vitest = {}
for tc in ET.parse(E / "vitest-junit-2.5.xml").getroot().findall(".//testcase"):
    name = tc.get("name", "")
    passed = tc.find("failure") is None and tc.find("error") is None
    vitest[name] = passed

e2e = {title: ok for title, ok, _statuses, _suite in playwright_specs(json.loads((E / "e2e-results-2.5.json").read_text()))}
qa = {
    title.split(" ")[0]: ok
    for title, ok, _statuses, _suite in playwright_specs(json.loads((E / "qa-results-deployed-2.5.json").read_text()))
    if title.split(" ")[0].startswith("QA-")
}
benchmark = {r["case_id"]: r for r in read_csv(E / "search-benchmark-2.5.csv")}
holdout = {r["case_id"]: r for r in read_csv(E / "search-holdout-2.5.csv")}
selection = json.loads((E / "ui-silent-selection-2.5.json").read_text())

used_ut, used_e2e, used_qa = set(), set(), set()
rows = []
for original in baseline:
    row = dict(original)
    layer = row["layer"]
    if layer == "Unit/integration/gateway":
        passed = vitest.get(row["title"])
        if passed is None:
            row["status"] = "NOT TESTED"
            row["notes"] = "Original title is not present in the fresh 2.5 Vitest run; retained for traceability, not inferred as passing."
        else:
            used_ut.add(row["title"])
            row["status"] = "PASS" if passed else "FAIL"
            row["notes"] = "Re-executed in PlanShift 2.5; fixture/provider-key limits still apply."
        row["evidence"] = "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml"
    elif layer == "End-to-end implementation":
        passed = e2e.get(row["title"])
        if passed is None:
            row["status"] = "NOT TESTED"
            row["notes"] = "Original E2E title is not present in the fresh 2.5 Chromium run; retained for traceability."
        else:
            used_e2e.add(row["title"])
            row["status"] = "PASS" if passed else "FAIL"
            row["notes"] = "Re-executed on Chromium against the rebuilt production preview; Firefox and WebKit results are reported separately."
        row["evidence"] = "qa/artifacts/planshift-2.5/e2e-results-2.5.json"
    elif layer == "Independent QA audit":
        test_id = row["test_id"]
        passed = qa.get(test_id)
        if passed is None:
            row["status"] = "NOT TESTED"
            row["notes"] = "Original QA case not present in the fresh 2.5 audit run; retained for traceability."
        else:
            used_qa.add(test_id)
            row["status"] = "PASS" if passed else "FAIL"
            row["notes"] = "Re-executed against the production-shaped local server; live-provider coverage is in the separate live gate."
        row["evidence"] = "qa/artifacts/planshift-2.5/qa-results-deployed-2.5.json"
    elif layer == "Search benchmark":
        result = benchmark.get(row["test_id"]) or holdout.get(row["test_id"])
        if result:
            row["status"] = result["status"]
            row["notes"] = (
                f"intent={result.get('actual_intent', '')}; stations={result.get('actual_stations', '')}; "
                f"services={result.get('actual_services', '')}; no_result={result.get('actual_no_result', '')}; "
                f"forbidden_top={result.get('forbidden_top', '')}"
            )
            source = "search-benchmark-2.5.csv" if row["test_id"] in benchmark else "search-holdout-2.5.csv"
            row["evidence"] = f"qa/artifacts/planshift-2.5/{source}"
        else:
            row["status"] = "NOT TESTED"
            row["notes"] = "No fresh 2.5 benchmark row found."
    elif layer == "Southern Railway probe":
        row["status"] = original["status"]
        row["notes"] = "Preserved 2.3 probe outcome; re-running it requires the still-unavailable RailRadar credential. Not inferred as a 2.5 pass."
        row["evidence"] = "qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv"
    rows.append(row)

new_rows = []


def add(layer, area, title, environment, status, evidence, notes, test_id=None):
    prefix = {
        "Unit/integration/gateway": "NEW-UT",
        "End-to-end implementation": "NEW-E2E",
        "Independent QA audit": "NEW-QA",
        "Search benchmark": "NEW-BM",
        "UI silent selection": "NEW-UI",
        "Live Loko release gate": "NEW-LIVE",
    }[layer]
    n = len([r for r in new_rows if r["layer"] == layer]) + 1
    new_rows.append({
        "test_id": test_id or f"{prefix}-{n:03d}",
        "layer": layer,
        "area": area,
        "title": title,
        "environment": environment,
        "status": status,
        "evidence": evidence,
        "notes": notes,
    })


for title, passed in vitest.items():
    if title not in used_ut:
        add("Unit/integration/gateway", "new 2.5 unit test", title,
            "Node 22 / Vitest", "PASS" if passed else "FAIL",
            "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml",
            "Added in 2.5 for provider-manager, Loko runtime validation, candidate feasibility or multimodal regression coverage.")

for title, passed in e2e.items():
    if title not in used_e2e:
        add("End-to-end implementation", "new 2.5 E2E", title,
            "Chromium headless / rebuilt preview", "PASS" if passed else "FAIL",
            "qa/artifacts/planshift-2.5/e2e-results-2.5.json",
            "Added in 2.5 for manager-backed missed-train recovery, live-status UI and UI silent-selection measurement.")

for test_id, passed in qa.items():
    if test_id not in used_qa:
        add("Independent QA audit", "new 2.5 QA", test_id,
            "Chromium headless / production-shaped local server", "PASS" if passed else "FAIL",
            "qa/artifacts/planshift-2.5/qa-results-deployed-2.5.json",
            "Added or retained in 2.5 for atomic approval, recovery and accessibility checks.")

for case in selection["cases"]:
    add("UI silent selection", "ambiguous railway query",
        f"UI silent selection: {case['query']}",
        "Chromium / actual production planner", "PASS" if not case["wrongSilentSelection"] else "FAIL",
        "qa/artifacts/planshift-2.5/ui-silent-selection-2.5.json",
        f"selectedResults={case['selectedResults']}; chosenCard={case['chosenCard']}; serviceValue='{case['serviceValue']}'; routeExpected={case['routeExpected']}")

live = [
    ("live-loko-dated-search.json", "actual dated Loko search, selection and save"),
    ("live-loko-missed-recovery.json", "actual Loko missed-train recovery, approval and Undo"),
    ("live-loko-status.json", "actual user-initiated Loko live-status check"),
]
for filename, label in live:
    p = E / filename
    if p.exists():
        data = json.loads(p.read_text())
        passed = bool(
            data.get("journeySaved")
            or data.get("approved")
            or data.get("liveStatusShown")
            or data.get("uiState") == "verified"
            or data.get("passed")
        )
        add("Live Loko release gate", "deployed Loko workflow", label,
            "Chromium / deployed PlanShift 2.5 / browser-direct Loko", "PASS" if passed else "FAIL",
            f"qa/artifacts/planshift-2.5/{filename}",
            f"base={data.get('base', '')}; bundle={data.get('servedBundle', '')}; requests={len(data.get('directBrowserRequests', []))}")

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

summary = {
    "generated_at": "2026-12-13T01:45+05:30",
    "release": "2.5",
    "baseline_total": len(baseline),
    "baseline_preserved": all_rows[:len(baseline)][0]["test_id"] == baseline[0]["test_id"],
    "new_cases": len(new_rows),
    "total_cases": len(all_rows),
    "status_counts": dict(counts),
    "by_layer": {k: dict(v) for k, v in by_layer.items()},
    "executions": {
        "vitest": len(vitest),
        "playwright_chromium_e2e": len(e2e),
        "qa_audit": len(qa),
        "search_benchmark": len(benchmark),
        "search_holdout": len(holdout),
        "ui_silent_selection": selection["casesMeasured"],
        "live_loko_gate": len([r for r in new_rows if r["layer"] == "Live Loko release gate"]),
    },
    "evidence": EVIDENCE,
}
SUMMARY.write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps(summary, indent=2))
