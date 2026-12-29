"""Session-scoped baseline comparison and measured-change history.

The comparison records observed deltas only. They are not causal proof of savings.
All records reset when the API process restarts; use a persistent database for production.
"""
from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4
from typing import Any

_BASELINES: dict[str, dict[str, Any]] = {}
_COMPARISONS: list[dict[str, Any]] = []


def create_baseline(label: str, kpis: dict[str, Any], rows: int, source: str) -> dict[str, Any]:
    baseline_id = str(uuid4())
    item = {
        "id": baseline_id,
        "label": (label or "Engineering baseline").strip()[:100],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "kpis": dict(kpis),
        "rows": int(rows),
        "source": source,
    }
    _BASELINES[baseline_id] = item
    return item


def _reduction(baseline: float | None, current: float | None) -> dict[str, Any]:
    if baseline is None or current is None or baseline <= 0:
        return {"baseline": baseline, "current": current, "absolute_reduction": None, "reduction_percent": None}
    delta = baseline - current
    return {
        "baseline": round(float(baseline), 3),
        "current": round(float(current), 3),
        "absolute_reduction": round(float(delta), 3),
        "reduction_percent": round(float(delta / baseline * 100), 2),
    }


def compare_with_baseline(baseline_id: str, current_kpis: dict[str, Any],
                          current_rows: int, current_source: str) -> dict[str, Any]:
    if baseline_id not in _BASELINES:
        raise KeyError(baseline_id)
    baseline = _BASELINES[baseline_id]
    before = baseline["kpis"]
    metrics = {
        "electricity_kwh": _reduction(before.get("electricity_kwh"), current_kpis.get("electricity_kwh")),
        "water_liters": _reduction(before.get("water_liters"), current_kpis.get("water_liters")),
        "fuel_kg": _reduction(before.get("fuel_kg"), current_kpis.get("fuel_kg")),
        "sec_kwh_per_unit": _reduction(before.get("sec_kwh_per_unit"), current_kpis.get("sec_kwh_per_unit")),
    }
    sec_change = metrics["sec_kwh_per_unit"]["reduction_percent"]
    status = "improved" if sec_change is not None and sec_change > 0 else (
        "declined" if sec_change is not None and sec_change < 0 else "no_comparable_sec"
    )
    result = {
        "id": str(uuid4()),
        "baseline_id": baseline_id,
        "baseline_label": baseline["label"],
        "compared_at": datetime.now(timezone.utc).isoformat(),
        "status": status,
        "metrics": metrics,
        "baseline_rows": baseline["rows"],
        "current_rows": int(current_rows),
        "baseline_source": baseline["source"],
        "current_source": current_source,
        "interpretation": (
            "Observed dataset-to-dataset change only. It is not proof that an intervention caused the change. "
            "Validate comparable production mix, operating hours, metering coverage and process conditions."
        ),
    }
    _COMPARISONS.append(result)
    return result


def verification_history() -> dict[str, Any]:
    return {"baselines": list(_BASELINES.values()), "comparisons": list(_COMPARISONS)}
