"""Database-side rollups for the bounded dashboard window."""
from datetime import datetime, timedelta, timezone

from app.database import session

_ALLOWED = {"factory_demo_readings", "factory_uploaded_readings"}


def aggregate_overview(table: str, lookback_days: int = 90) -> dict:
    if table not in _ALLOWED:
        raise ValueError("Unsupported analytics source")
    if lookback_days < 1:
        raise ValueError("lookback_days must be positive")
    cutoff = (datetime.now(timezone.utc).date() - timedelta(days=lookback_days - 1)).isoformat()
    with session() as db:
        totals = db.execute(
            f"""SELECT COALESCE(SUM(electricity_kwh),0) AS electricity_kwh,
            COALESCE(SUM(water_liters),0) AS water_liters,
            COALESCE(SUM(fuel_kg),0) AS fuel_kg,
            COALESCE(SUM(production_output),0) AS production_units, COUNT(*) AS rows
            FROM {table} WHERE timestamp >= ?""", (cutoff,)).fetchone()
        machines = db.execute(
            f"""SELECT department,machine,SUM(electricity_kwh) AS electricity_kwh,
            SUM(water_liters) AS water_liters,SUM(fuel_kg) AS fuel_kg,
            SUM(production_output) AS production_output,COUNT(*) AS readings
            FROM {table} WHERE timestamp >= ?
            GROUP BY department,machine ORDER BY department,machine""", (cutoff,)).fetchall()
        hourly = db.execute(
            f"""SELECT SUBSTR(timestamp,1,13) AS hour,SUM(electricity_kwh) AS electricity_kwh,
            SUM(water_liters) AS water_liters FROM {table} WHERE timestamp >= ?
            GROUP BY SUBSTR(timestamp,1,13) ORDER BY hour DESC LIMIT 72""", (cutoff,)).fetchall()
    energy, water, fuel, output = (float(totals[k]) for k in
        ("electricity_kwh", "water_liters", "fuel_kg", "production_units"))
    summary = []
    for row in machines:
        item = dict(row)
        item["sec_kwh_per_unit"] = round(float(item["electricity_kwh"]) / float(item["production_output"]), 3) if item["production_output"] else None
        for key in ("electricity_kwh", "water_liters", "fuel_kg", "production_output"):
            item[key] = round(float(item[key]), 3)
        item["readings"] = int(item["readings"])
        summary.append(item)
    return {
        "kpis": {"electricity_kwh": round(energy, 1), "water_liters": round(water, 1),
            "fuel_kg": round(fuel, 1), "production_units": round(output, 1),
            "sec_kwh_per_unit": round(energy / output, 3) if output > 0 else None,
            "estimated_electricity_cost_inr": round(energy * 8.0, 2)},
        "machine_summary": summary, "hourly": [dict(row) for row in reversed(hourly)],
        "rows": int(totals["rows"]),
    }
