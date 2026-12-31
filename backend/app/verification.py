"""Persistent baseline comparison history.

Observed dataset changes are not causal proof of savings.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from uuid import uuid4
from typing import Any

from app.database import session

def _init_tables() -> None:
    with session() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS verification_baselines (
            id TEXT PRIMARY KEY, label TEXT NOT NULL, created_at TEXT NOT NULL,
            kpis_json TEXT NOT NULL, rows_count INTEGER NOT NULL, source TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS verification_comparisons (
            id TEXT PRIMARY KEY, baseline_id TEXT NOT NULL REFERENCES verification_baselines(id),
            compared_at TEXT NOT NULL, result_json TEXT NOT NULL)""")

def _baseline(row) -> dict[str, Any]:
    return {"id": row["id"], "label": row["label"], "created_at": row["created_at"],
            "kpis": json.loads(row["kpis_json"]), "rows": int(row["rows_count"]), "source": row["source"]}

def create_baseline(label: str, kpis: dict[str, Any], rows: int, source: str) -> dict[str, Any]:
    _init_tables()
    item = {"id": str(uuid4()), "label": (label or "Engineering baseline").strip()[:100],
            "created_at": datetime.now(timezone.utc).isoformat(), "kpis": dict(kpis),
            "rows": int(rows), "source": source}
    with session() as db:
        db.execute("""INSERT INTO verification_baselines
            (id,label,created_at,kpis_json,rows_count,source) VALUES (?,?,?,?,?,?)""",
            (item["id"], item["label"], item["created_at"], json.dumps(item["kpis"]), item["rows"], item["source"]))
    return item

def _reduction(baseline: float | None, current: float | None) -> dict[str, Any]:
    if baseline is None or current is None or baseline <= 0:
        return {"baseline": baseline, "current": current, "absolute_reduction": None, "reduction_percent": None}
    delta = baseline - current
    return {"baseline": round(float(baseline), 3), "current": round(float(current), 3),
            "absolute_reduction": round(float(delta), 3),
            "reduction_percent": round(float(delta / baseline * 100), 2)}

def compare_with_baseline(baseline_id: str, current_kpis: dict[str, Any],
                          current_rows: int, current_source: str) -> dict[str, Any]:
    _init_tables()
    with session() as db:
        row = db.execute("SELECT * FROM verification_baselines WHERE id=?", (baseline_id,)).fetchone()
    if not row:
        raise KeyError(baseline_id)
    baseline = _baseline(row)
    before = baseline["kpis"]
    metrics = {key: _reduction(before.get(key), current_kpis.get(key))
               for key in ("electricity_kwh", "water_liters", "fuel_kg", "sec_kwh_per_unit")}
    sec_change = metrics["sec_kwh_per_unit"]["reduction_percent"]
    status = "improved" if sec_change is not None and sec_change > 0 else (
        "declined" if sec_change is not None and sec_change < 0 else "no_comparable_sec")
    result = {"id": str(uuid4()), "baseline_id": baseline_id, "baseline_label": baseline["label"],
        "compared_at": datetime.now(timezone.utc).isoformat(), "status": status, "metrics": metrics,
        "baseline_rows": baseline["rows"], "current_rows": int(current_rows),
        "baseline_source": baseline["source"], "current_source": current_source,
        "interpretation": ("Observed dataset-to-dataset change only. It is not proof that an intervention caused the change. "
            "Validate comparable production mix, operating hours, metering coverage and process conditions.")}
    with session() as db:
        db.execute("INSERT INTO verification_comparisons (id,baseline_id,compared_at,result_json) VALUES (?,?,?,?)",
                   (result["id"], baseline_id, result["compared_at"], json.dumps(result)))
    return result

def verification_history() -> dict[str, Any]:
    _init_tables()
    with session() as db:
        baselines = db.execute("SELECT * FROM verification_baselines ORDER BY created_at DESC").fetchall()
        comparisons = db.execute("SELECT result_json FROM verification_comparisons ORDER BY compared_at DESC").fetchall()
    return {"baselines": [_baseline(row) for row in baselines],
            "comparisons": [json.loads(row["result_json"]) for row in comparisons]}
