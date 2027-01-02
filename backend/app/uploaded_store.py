"""Normalized, indexed storage for customer-uploaded factory readings.

The active upload is replaced atomically in bounded batches. Historical browsing
uses SQL pagination, while dashboard callers request a bounded time window.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import pandas as pd

from app.database import session

COLUMNS = [
    "timestamp", "department", "machine", "electricity_kwh", "water_liters",
    "fuel_kg", "production_output", "operating_status", "temperature_c",
]
BATCH_SIZE = 1_000
INSERT_SQL = """INSERT INTO factory_uploaded_readings
    (timestamp,department,machine,electricity_kwh,water_liters,fuel_kg,
     production_output,operating_status,temperature_c)
    VALUES (?,?,?,?,?,?,?,?,?)"""


def ensure_tables() -> None:
    with session() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS factory_uploaded_meta (
            id INTEGER PRIMARY KEY, source TEXT NOT NULL, rows_count INTEGER NOT NULL,
            updated_at TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS factory_uploaded_readings (
            timestamp TEXT NOT NULL, department TEXT NOT NULL, machine TEXT NOT NULL,
            electricity_kwh REAL NOT NULL, water_liters REAL NOT NULL, fuel_kg REAL NOT NULL,
            production_output REAL NOT NULL, operating_status TEXT NOT NULL,
            temperature_c REAL NOT NULL, PRIMARY KEY(timestamp,machine))""")
        db.execute("""CREATE INDEX IF NOT EXISTS idx_uploaded_timestamp
            ON factory_uploaded_readings(timestamp)""")
        db.execute("""CREATE INDEX IF NOT EXISTS idx_uploaded_machine_timestamp
            ON factory_uploaded_readings(machine,timestamp)""")
        db.execute("""CREATE INDEX IF NOT EXISTS idx_uploaded_department_timestamp
            ON factory_uploaded_readings(department,timestamp)""")


def _values(frame: pd.DataFrame):
    selected = frame[COLUMNS]
    for row in selected.itertuples(index=False, name=None):
        timestamp, department, machine, electricity, water, fuel, output, status, temperature = row
        parsed = pd.Timestamp(timestamp)
        if parsed.tzinfo is None:
            parsed = parsed.tz_localize("UTC")
        else:
            parsed = parsed.tz_convert("UTC")
        yield (
            parsed.isoformat(), str(department), str(machine), float(electricity),
            float(water), float(fuel), float(output), str(status).upper(), float(temperature),
        )


def replace_dataset(frame: pd.DataFrame, source: str = "uploaded") -> dict[str, Any]:
    """Replace the active upload in one transaction using bounded executemany batches."""
    ensure_tables()
    count = 0
    batch: list[tuple[Any, ...]] = []
    updated_at = datetime.now(timezone.utc).isoformat()
    with session() as db:
        db.execute("DELETE FROM factory_uploaded_readings")
        db.execute("DELETE FROM factory_uploaded_meta")
        for values in _values(frame):
            batch.append(values)
            if len(batch) >= BATCH_SIZE:
                db.executemany(INSERT_SQL, batch)
                count += len(batch)
                batch.clear()
        if batch:
            db.executemany(INSERT_SQL, batch)
            count += len(batch)
        db.execute("""INSERT INTO factory_uploaded_meta(id,source,rows_count,updated_at)
            VALUES(1,?,?,?)""", (source, count, updated_at))
    return {"rows": count, "updated_at": updated_at, "source": source}


def metadata() -> dict[str, Any] | None:
    ensure_tables()
    with session() as db:
        row = db.execute("SELECT source,rows_count,updated_at FROM factory_uploaded_meta WHERE id=1").fetchone()
    return dict(row) if row else None


def load_frame(lookback_days: int | None = 90) -> tuple[pd.DataFrame | None, str | None]:
    """Load only the requested recent window; None explicitly requests all rows."""
    ensure_tables()
    sql = """SELECT timestamp,department,machine,electricity_kwh,water_liters,fuel_kg,
        production_output,operating_status,temperature_c FROM factory_uploaded_readings"""
    params: tuple[Any, ...] = ()
    if lookback_days is not None:
        if lookback_days < 1:
            raise ValueError("lookback_days must be at least 1")
        sql += " WHERE timestamp >= ?"
        cutoff = (datetime.now(timezone.utc).date() - timedelta(days=lookback_days - 1)).isoformat()
        params = (cutoff,)
    sql += " ORDER BY timestamp,machine"
    with session() as db:
        rows = db.execute(sql, params).fetchall()
        meta = db.execute("SELECT updated_at FROM factory_uploaded_meta WHERE id=1").fetchone()
    if not rows:
        if meta:
            return pd.DataFrame(columns=COLUMNS), meta["updated_at"]
        return None, None
    return pd.DataFrame.from_records((dict(row) for row in rows), columns=COLUMNS), (meta["updated_at"] if meta else None)


def page_readings(start: str | None = None, end: str | None = None,
                  limit: int = 500, offset: int = 0) -> dict[str, Any]:
    """Return a stable, bounded page of readings with total count and metadata."""
    ensure_tables()
    clauses: list[str] = []
    params: list[Any] = []
    if start:
        clauses.append("timestamp >= ?")
        params.append(start)
    if end:
        clauses.append("timestamp <= ?")
        params.append(end)
    where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
    with session() as db:
        total = db.execute("SELECT COUNT(*) AS total FROM factory_uploaded_readings" + where, tuple(params)).fetchone()["total"]
        rows = db.execute(
            "SELECT timestamp,department,machine,electricity_kwh,water_liters,fuel_kg,"
            "production_output,operating_status,temperature_c FROM factory_uploaded_readings"
            + where + " ORDER BY timestamp,machine LIMIT ? OFFSET ?",
            tuple(params + [limit, offset]),
        ).fetchall()
        meta = db.execute("SELECT source,rows_count,updated_at FROM factory_uploaded_meta WHERE id=1").fetchone()
    return {"items": [dict(row) for row in rows], "total": int(total),
            "limit": limit, "offset": offset, "dataset": dict(meta) if meta else None}
