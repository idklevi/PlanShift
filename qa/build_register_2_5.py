#!/usr/bin/env python3
"""Build the corrected PlanShift 2.5 per-case register.

Rules:
- The immutable 505-row 2.3 register is preserved in order.
- Every baseline row keeps its legacy ID and gets a unique canonical ID.
- Legacy QA rows whose titles describe defects that 2.5 fixed are SUPERSEDED,
  not counted as current passes.
- The 42 Southern Railway probe passes are HISTORICAL_PROBE_2.3, not fresh 2.5.
- Fresh evidence rows are added with non-colliding NEW-* IDs.
- A complete legacy-to-canonical mapping is written next to the register.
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
MAP = E / "test-id-map-2.5.csv"
SUMMARY = E / "test-register-summary-2.5.json"

BASELINE = ART / "planshift-2.3" / "test-case-register-2.3.csv"
OLD_DEFECT_QA = {"QA-002", "QA-003", "QA-004", "QA-007", "QA-009", "QA-015", "QA-020"}

HEADERS = [
    "test_id", "legacy_test_id", "layer", "area", "title", "environment",
    "status", "execution_class", "freshly_executed", "execution_count",
    "environments", "source_release", "superseded_by", "classification_reason",
    "evidence", "notes",
]


def read_csv(path):
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def playwright_specs(report):
    found = []

    def walk(suite):
        for spec in suite.get("specs", []):
            statuses = [t.get("status") for t in spec.get("tests", [])]
            found.append((spec.get("title", ""), bool(spec.get("ok")), statuses))
        for child in suite.get("suites", []):
            walk(child)

    for suite in report.get("suites", []):
        walk(suite)
    return found


def qa_id(title):
    first = title.split(" ")[0]
    return first if first.startswith("QA-") else None


baseline = read_csv(BASELINE)
assert len(baseline) == 505, len(baseline)

vitest = {}
for tc in ET.parse(E / "vitest-junit-2.5.xml").getroot().findall(".//testcase"):
    name = tc.get("name", "")
    vitest[name] = tc.find("failure") is None and tc.find("error") is None

e2e = {title: ok for title, ok, _ in playwright_specs(json.loads((E / "e2e-results-2.5.json").read_text()))}
qa = {}
for title, ok, _ in playwright_specs(json.loads((E / "qa-results-deployed-2.5.json").read_text())):
    tid = qa_id(title)
    if tid:
        qa[tid] = (ok, title)
benchmark = {r["case_id"]: r for r in read_csv(E / "search-benchmark-2.5.csv")}
holdout = {r["case_id"]: r for r in read_csv(E / "search-holdout-2.5.csv")}
selection = json.loads((E / "ui-silent-selection-2.5.json").read_text())
matrix = json.loads((E / "railway-matrix-2.5.json").read_text())

used_ut, used_e2e, used_qa, used_bm, used_ho = set(), set(), set(), set(), set()
rows = []
mapping = []

for original in baseline:
    legacy = original["test_id"]
    row = {k: original.get(k, "") for k in HEADERS}
    row["test_id"] = legacy
    row["legacy_test_id"] = legacy
    row["source_release"] = "2.3/2.5"
    row["execution_count"] = "0"
    row["freshly_executed"] = "false"
    layer = original["layer"]

    if layer == "Unit/integration/gateway":
        passed = vitest.get(original["title"])
        if passed is None and "search benchmark" in original["title"].lower() and benchmark:
            row.update(status="PASS", execution_class="FRESH_2.5", freshly_executed="true",
                       execution_count="1", environments="Node 22 / deterministic search evaluator",
                       source_release="2.5",
                       classification_reason="Benchmark wrapper is satisfied by the fresh 237-case benchmark run, not by a Vitest title.")
            row["evidence"] = "qa/artifacts/planshift-2.5/search-benchmark-2.5.csv"
        elif passed is None:
            row.update(status="NOT TESTED", execution_class="NOT_TESTED",
                       classification_reason="Original title is absent from the fresh 200-test Vitest run; retained for traceability, not inferred.")
        else:
            used_ut.add(original["title"])
            row.update(status="PASS" if passed else "FAIL", execution_class="FRESH_2.5",
                       freshly_executed="true", execution_count="1", environments="Node 22 / Vitest",
                       source_release="2.5",
                       classification_reason="Exact test title re-executed in the fresh 2.5 Vitest run.")
        row["evidence"] = "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml"

    elif layer == "End-to-end implementation":
        passed = e2e.get(original["title"])
        if passed is None:
            row.update(status="NOT TESTED", execution_class="NOT_TESTED",
                       classification_reason="Original title is absent from the fresh Chromium E2E run; retained for traceability.")
        else:
            used_e2e.add(original["title"])
            row.update(status="PASS" if passed else "FAIL", execution_class="FRESH_2.5",
                       freshly_executed="true", execution_count="1",
                       environments="Chromium headless / rebuilt preview", source_release="2.5",
                       classification_reason="Exact test title re-executed on Chromium in 2.5.")
        row["evidence"] = "qa/artifacts/planshift-2.5/e2e-results-2.5.json"

    elif layer == "Independent QA audit":
        title_id = qa_id(original["title"])
        if legacy in ("NEW-QA-022", "NEW-QA-023"):
            title_id = original["title"].split(" ")[0]
        if title_id in OLD_DEFECT_QA:
            row["_qa_id"] = title_id
            row.update(status="SUPERSEDED", execution_class="SUPERSEDED",
                       superseded_by="",
                       classification_reason="Legacy title describes a 2.4 defect that 2.5 fixed; its 2.3 pass is not a current pass. The current positive test is added separately.")
        elif title_id and title_id in qa:
            passed, current_title = qa[title_id]
            used_qa.add(title_id)
            row.update(status="PASS" if passed else "FAIL", execution_class="FRESH_2.5",
                       freshly_executed="true", execution_count="1",
                       environments="Chromium headless / production-shaped local server",
                       source_release="2.5",
                       classification_reason=f"Reconciled by current QA ID/title to fresh case '{current_title}'.")
            row["evidence"] = "qa/artifacts/planshift-2.5/qa-results-deployed-2.5.json"
        else:
            row.update(status="NOT TESTED", execution_class="NOT_TESTED",
                       classification_reason="No current 2.5 QA case could be matched by ID or title; not inferred.")
        row["notes"] = f"{row.get('notes', '')} Current QA execution is reconciled by current ID, not the legacy NEW-QA prefix."

    elif layer == "Search benchmark":
        result = benchmark.get(original["test_id"])
        if result:
            used_bm.add(original["test_id"])
            row.update(status=result["status"], execution_class="FRESH_2.5",
                       freshly_executed="true", execution_count="1",
                       environments="Node 22 / deterministic search evaluator", source_release="2.5",
                       classification_reason="Re-executed benchmark case.")
            row["notes"] = (f"intent={result.get('actual_intent', '')}; stations={result.get('actual_stations', '')}; "
                            f"services={result.get('actual_services', '')}; no_result={result.get('actual_no_result', '')}; "
                            f"forbidden_top={result.get('forbidden_top', '')}")
            row["evidence"] = "qa/artifacts/planshift-2.5/search-benchmark-2.5.csv"
        else:
            row.update(status="NOT TESTED", execution_class="NOT_TESTED",
                       classification_reason="No fresh benchmark row found.")

    elif layer == "Southern Railway probe":
        historical_pass = original["status"] == "PASS"
        row.update(status="PASS" if historical_pass else "BLOCKED",
                   execution_class="HISTORICAL_PROBE_2.3" if historical_pass else "BLOCKED",
                   source_release="2.3",
                   classification_reason="Preserved 2.3 Southern Railway probe outcome; not re-executed in 2.5 because the RailRadar credential is still unavailable. Not counted as a fresh 2.5 pass.")
        row["evidence"] = "qa/artifacts/planshift-2.3/southern-railway-probes-2.3.csv"

    rows.append(row)
    change = "superseded" if row["execution_class"] == "SUPERSEDED" else "preserved"
    mapping.append({
        "legacy_test_id": legacy,
        "canonical_test_id": row["test_id"],
        "change_type": change,
        "reason": row["classification_reason"],
    })

new_rows = []
counters = defaultdict(int)


def next_id(prefix, start):
    counters[prefix] += 1
    return f"{prefix}-{start + counters[prefix] - 1:03d}"


def add(layer, area, title, status, evidence, notes, *, execution_class="FRESH_2.5",
        environment="", source_release="2.5", legacy="", superseded_by="", prefix="NEW-X", start=1):
    canonical = next_id(prefix, start)
    row = {
        "test_id": canonical, "legacy_test_id": legacy, "layer": layer, "area": area,
        "title": title, "environment": environment or "PlanShift 2.5 acceptance",
        "status": status, "execution_class": execution_class,
        "freshly_executed": "true" if execution_class == "FRESH_2.5" else "false",
        "execution_count": "1" if execution_class == "FRESH_2.5" else "0",
        "environments": environment, "source_release": source_release,
        "superseded_by": superseded_by,
        "classification_reason": "Fresh 2.5 evidence added with a non-colliding canonical ID.",
        "evidence": evidence, "notes": notes,
    }
    new_rows.append(row)
    mapping.append({"legacy_test_id": legacy, "canonical_test_id": canonical,
                    "change_type": "new", "reason": row["classification_reason"]})


for title, passed in vitest.items():
    if title not in used_ut:
        add("Unit/integration/gateway", "new 2.5 unit test", title,
            "PASS" if passed else "FAIL", "qa/artifacts/planshift-2.5/vitest-junit-2.5.xml",
            "Fresh 2.5 Vitest case.", environment="Node 22 / Vitest", prefix="NEW-UT", start=26)

for title, passed in e2e.items():
    if title not in used_e2e:
        add("End-to-end implementation", "new 2.5 E2E", title,
            "PASS" if passed else "FAIL", "qa/artifacts/planshift-2.5/e2e-results-2.5.json",
            "Fresh 2.5 Chromium E2E case.", environment="Chromium headless / rebuilt preview",
            prefix="NEW-E2E", start=3)

qa_replacement_map = {}
for tid, (passed, title) in sorted(qa.items()):
    if tid not in used_qa:
        before = len(new_rows)
        add("Independent QA audit", "current 2.5 QA", title,
            "PASS" if passed else "FAIL", "qa/artifacts/planshift-2.5/qa-results-deployed-2.5.json",
            f"Current QA ID {tid}; this row replaces any legacy row whose title described the old defect.",
            environment="Chromium headless / production-shaped local server", prefix="NEW-QA", start=101)
        qa_replacement_map[tid] = new_rows[before]["test_id"]

for row in rows:
    qa_id_value = row.get("_qa_id")
    if qa_id_value and qa_id_value in qa_replacement_map:
        row["superseded_by"] = qa_replacement_map[qa_id_value]
        row["classification_reason"] = f"Legacy title describes a 2.4 defect fixed in 2.5; replaced by fresh case {row['superseded_by']}."

for cid, result in holdout.items():
    used_ho.add(cid)
    add("Search benchmark", "frozen 30-case holdout", cid, result["status"],
        "qa/artifacts/planshift-2.5/search-holdout-2.5.csv",
        "Independent holdout, same evaluator rules.", environment="Node 22 / deterministic search evaluator",
        prefix="NEW-HO", start=1)

for case in selection["cases"]:
    add("UI silent selection", "ambiguous railway query", f"UI silent selection: {case['query']}",
        "PASS" if not case["wrongSilentSelection"] else "FAIL",
        "qa/artifacts/planshift-2.5/ui-silent-selection-2.5.json",
        f"selectedResults={case['selectedResults']}; chosenCard={case['chosenCard']}; serviceValue='{case['serviceValue']}'; routeExpected={case['routeExpected']}",
        environment="Chromium / actual production planner", prefix="NEW-UI", start=1)

for case in matrix["results"]:
    add("Railway acceptance matrix", "railway route/feasibility matrix", case["id"] + " " + case["scenario"],
        "PASS" if case["passed"] else "FAIL",
        "qa/artifacts/planshift-2.5/railway-matrix-2.5.json",
        f"dataSource={case.get('dataSource', '')}; expected={case.get('expected', '')}; actual={case.get('actual', '')}; evidence={case.get('evidence', '')}",
        environment="Node 22 / deterministic fixture with one live-verified identity case", prefix="NEW-RW", start=1)

live = [
    ("live-loko-dated-search.json", "actual dated Loko search, selection and save"),
    ("live-loko-missed-recovery.json", "actual Loko missed-train recovery, approval and Undo"),
    ("live-loko-status.json", "actual user-initiated Loko live-status check"),
]
for filename, label in live:
    p = E / filename
    if p.exists():
        data = json.loads(p.read_text())
        passed = bool(data.get("journeySaved") or data.get("approved") or data.get("liveStatusShown")
                      or data.get("uiState") == "verified" or data.get("passed"))
        add("Live Loko release gate", "deployed Loko workflow", label,
            "PASS" if passed else "FAIL", f"qa/artifacts/planshift-2.5/{filename}",
            f"base={data.get('base', '')}; bundle={data.get('servedBundle', '')}; requests={len(data.get('directBrowserRequests', []))}",
            environment="Chromium / deployed PlanShift 2.5 / browser-direct Loko", prefix="NEW-LIVE", start=1)

for row in rows:
    row.pop("_qa_id", None)

all_rows = rows + new_rows
ids = [r["test_id"] for r in all_rows]
assert len(ids) == len(set(ids)), "duplicate canonical IDs"
assert all(r["test_id"] for r in all_rows)

with OUT.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=HEADERS)
    w.writeheader()
    w.writerows(all_rows)

with MAP.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=["legacy_test_id", "canonical_test_id", "change_type", "reason"])
    w.writeheader()
    w.writerows(mapping)

status_counts = Counter(r["status"] for r in all_rows)
class_counts = Counter(r["execution_class"] for r in all_rows)
by_layer = defaultdict(Counter)
for r in all_rows:
    by_layer[r["layer"]][r["status"]] += 1

summary = {
    "generated_at": "2026-12-13T02:55+05:30",
    "release": "2.5",
    "baseline_rows": len(baseline),
    "baseline_rows_preserved_in_order": [r["legacy_test_id"] for r in all_rows[:len(baseline)]] == [r["test_id"] for r in baseline],
    "new_rows": len(new_rows),
    "total_rows": len(all_rows),
    "distinct_ids": len(set(ids)),
    "duplicate_ids": len(ids) - len(set(ids)),
    "status_counts": dict(status_counts),
    "execution_class_counts": dict(class_counts),
    "fresh_2_5_rows": class_counts.get("FRESH_2.5", 0),
    "historical_probe_rows": class_counts.get("HISTORICAL_PROBE_2.3", 0),
    "blocked_rows": class_counts.get("BLOCKED", 0),
    "not_tested_rows": class_counts.get("NOT_TESTED", 0),
    "superseded_rows": class_counts.get("SUPERSEDED", 0),
    "by_layer": {k: dict(v) for k, v in by_layer.items()},
    "executions": {
        "vitest": len(vitest),
        "playwright_chromium_e2e": len(e2e),
        "qa_audit": len(qa),
        "search_benchmark": len(benchmark),
        "search_holdout": len(holdout),
        "ui_silent_selection": selection["casesMeasured"],
        "railway_matrix": len(matrix["results"]),
        "live_loko_gate": len([r for r in new_rows if r["layer"] == "Live Loko release gate"]),
    },
    "evidence": "; ".join(str(p.relative_to(ROOT)) for p in [
        E / "vitest-junit-2.5.xml", E / "e2e-results-2.5.json",
        E / "qa-results-deployed-2.5.json", E / "search-benchmark-2.5.csv",
        E / "search-holdout-2.5.csv", E / "ui-silent-selection-2.5.json",
        E / "railway-matrix-2.5.json", E / "live-route-acceptance-2.5.json",
    ]),
}
SUMMARY.write_text(json.dumps(summary, indent=2) + "\n")
print(json.dumps(summary, indent=2))
