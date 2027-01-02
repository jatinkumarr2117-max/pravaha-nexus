"""Persistent synthetic factory readings with bounded-memory bulk ingestion.

The scheduled writer uses one transaction and bounded batches. Dataset uploads live
in a separate table and are never modified by this module.
"""
from __future__ import annotations

import random
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Iterator

import pandas as pd

from app.database import USE_POSTGRES, session as db_session

COLUMNS = ["timestamp", "department", "machine", "electricity_kwh", "water_liters",
           "fuel_kg", "production_output", "operating_status", "temperature_c"]
BATCH_SIZE = 1000
MACHINES = [
    ("Furnace A", "Furnace", "furnace"), ("Furnace B", "Furnace", "furnace"),
    ("Furnace C", "Furnace", "furnace"), ("Boiler 01", "Utilities", "boiler"),
    ("Boiler 02", "Utilities", "boiler"), ("Compressor 01", "Utilities", "compressor"),
    ("Compressor 02", "Utilities", "compressor"), ("Compressor 03", "Utilities", "compressor"),
    ("Cooling Tower 01", "Utilities", "cooling"), ("Cooling Tower 02", "Utilities", "cooling"),
    ("Pump 01", "Utilities", "pump"), ("Pump 02", "Utilities", "pump"),
    ("Wash Line 01", "Washing", "washing"), ("Wash Line 02", "Washing", "washing"),
    ("Wash Line 03", "Washing", "washing"), ("Oven 01", "Heat Treatment", "oven"),
    ("Oven 02", "Heat Treatment", "oven"), ("Oven 03", "Heat Treatment", "oven"),
    ("CNC 01", "Machining", "cnc"), ("CNC 02", "Machining", "cnc"),
    ("CNC 03", "Machining", "cnc"), ("CNC 04", "Machining", "cnc"),
    ("Press 01", "Forming", "press"), ("Press 02", "Forming", "press"),
    ("Press 03", "Forming", "press"), ("Conveyor 01", "Assembly", "conveyor"),
    ("Conveyor 02", "Assembly", "conveyor"), ("Conveyor 03", "Assembly", "conveyor"),
    ("Packaging 01", "Packaging", "packaging"), ("Packaging 02", "Packaging", "packaging"),
    ("Packaging 03", "Packaging", "packaging"), ("Paint Booth 01", "Finishing", "paint"),
    ("Paint Booth 02", "Finishing", "paint"), ("Chiller 01", "Facilities", "chiller"),
    ("Chiller 02", "Facilities", "chiller"), ("Air Handler 01", "Facilities", "air"),
]
BASE = {
    "furnace": (118, 4, 72, 0, 780), "boiler": (74, 12, 58, 0, 165),
    "compressor": (48, 1, 0, 0, 42), "cooling": (32, 18, 0, 0, 34),
    "pump": (19, 26, 0, 0, 31), "washing": (42, 185, 0, 22, 48),
    "oven": (83, 3, 28, 14, 215), "cnc": (26, 2, 0, 9, 39),
    "press": (38, 1, 0, 12, 36), "conveyor": (14, 0, 0, 18, 32),
    "packaging": (22, 1, 0, 16, 35), "paint": (36, 14, 0, 11, 46),
    "chiller": (55, 12, 0, 0, 8), "air": (17, 0, 0, 0, 29),
}
INSERT_SQL = """INSERT INTO factory_demo_readings
(timestamp,department,machine,electricity_kwh,water_liters,fuel_kg,production_output,operating_status,temperature_c)
VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(timestamp,machine) DO NOTHING"""


def ensure_tables() -> None:
    with db_session() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS factory_demo_readings (
            timestamp TEXT NOT NULL, department TEXT NOT NULL, machine TEXT NOT NULL,
            electricity_kwh DOUBLE PRECISION NOT NULL, water_liters DOUBLE PRECISION NOT NULL,
            fuel_kg DOUBLE PRECISION NOT NULL, production_output DOUBLE PRECISION NOT NULL,
            operating_status TEXT NOT NULL, temperature_c DOUBLE PRECISION NOT NULL,
            PRIMARY KEY(timestamp,machine))""")
        db.execute("""CREATE TABLE IF NOT EXISTS factory_demo_meta (
            id INTEGER PRIMARY KEY, updated_at TEXT NOT NULL, latest_date TEXT NOT NULL)""")


def _reading(day: date, hour: int, machine: tuple[str, str, str]) -> dict[str, Any]:
    name, dept, kind = machine
    rng = random.Random(int(day.strftime("%Y%m%d")) * 100 + hour * 7 + sum(map(ord, name)))
    e, w, f, p, t = BASE[kind]
    running = 6 <= hour < 22
    status = "RUNNING" if running else "IDLE"
    factor = 1.0 if running else .075
    output = max(0, rng.gauss(p, max(p * .12, .5))) if running else 0.0
    electricity = max(0, rng.gauss(e * factor, max(e * factor * .07, .15)))
    water = max(0, rng.gauss(w * factor, max(w * factor * .09, .2)))
    fuel = max(0, rng.gauss(f * factor, max(f * factor * .08, .15)))
    temperature = rng.gauss(t, max(abs(t) * .012, 1))
    if name == "Compressor 01" and hour in (9, 10) and day.day % 3 == 0:
        status, output, electricity = "OFF", 0.0, 19.5
    if name == "Wash Line 01" and hour == 11 and day.day % 4 == 0: water *= 3.1
    if name == "Furnace A" and hour == 14 and day.day % 5 == 0: temperature += 115
    if name == "Boiler 01" and hour == 8 and day.day % 6 == 0: fuel *= 2.7
    if name == "Oven 01" and hour == 16 and day.day % 7 == 0: temperature -= 82
    if name == "CNC 02" and hour in (13, 14) and day.day % 5 == 0: output *= .28
    return {
        "timestamp": datetime.combine(day, time(hour), tzinfo=timezone.utc).isoformat(),
        "department": dept, "machine": name, "electricity_kwh": round(electricity, 2),
        "water_liters": round(water, 2), "fuel_kg": round(fuel, 2),
        "production_output": round(output, 2), "operating_status": status,
        "temperature_c": round(temperature, 2),
    }


def _iter_day_values(day: date) -> Iterator[tuple[Any, ...]]:
    for hour in range(24):
        for machine in MACHINES:
            row = _reading(day, hour, machine)
            yield tuple(row[column] for column in COLUMNS)


def _bulk_insert(db, day: date) -> int:
    batch: list[tuple[Any, ...]] = []
    expected = 24 * len(MACHINES)
    for values in _iter_day_values(day):
        batch.append(values)
        if len(batch) >= BATCH_SIZE:
            db.executemany(INSERT_SQL, batch)
            batch.clear()
    if batch:
        db.executemany(INSERT_SQL, batch)
    return expected


def append_day(day: date) -> int:
    """Idempotently append one day in a single transaction."""
    ensure_tables()
    with db_session() as db:
        _bulk_insert(db, day)
        db.execute("""INSERT INTO factory_demo_meta(id,updated_at,latest_date) VALUES(1,?,?)
            ON CONFLICT(id) DO UPDATE SET
            updated_at=excluded.updated_at,
            latest_date=CASE WHEN excluded.latest_date > factory_demo_meta.latest_date
                THEN excluded.latest_date ELSE factory_demo_meta.latest_date END""",
            (datetime.now(timezone.utc).isoformat(), day.isoformat()))
    return 24 * len(MACHINES)


def _latest_date(db) -> date | None:
    row = db.execute("SELECT MAX(timestamp) AS latest FROM factory_demo_readings").fetchone()
    if not row or not row["latest"]:
        return None
    return datetime.fromisoformat(str(row["latest"]).replace("Z", "+00:00")).date()


def ensure_seed(days: int = 90, today: date | None = None) -> int:
    """Seed history once and append missing days with bounded memory and one transaction.

    A transaction-scoped PostgreSQL advisory lock prevents overlapping cron runs from
    racing. SQLite's write lock plus the unique key makes retries safe.
    """
    if days < 1:
        raise ValueError("days must be at least 1")
    today = today or datetime.now(timezone.utc).date()
    ensure_tables()
    inserted = 0
    with db_session() as db:
        if USE_POSTGRES:
            db.execute("SELECT pg_advisory_xact_lock(731904221)")
        latest = _latest_date(db)
        start = today - timedelta(days=days - 1) if latest is None else latest + timedelta(days=1)
        while start <= today:
            inserted += _bulk_insert(db, start)
            db.execute("""INSERT INTO factory_demo_meta(id,updated_at,latest_date) VALUES(1,?,?)
                ON CONFLICT(id) DO UPDATE SET
                updated_at=excluded.updated_at,
                latest_date=CASE WHEN excluded.latest_date > factory_demo_meta.latest_date
                    THEN excluded.latest_date ELSE factory_demo_meta.latest_date END""",
                (datetime.now(timezone.utc).isoformat(), start.isoformat()))
            start += timedelta(days=1)
    return inserted


def load_frame(lookback_days: int | None = None) -> tuple[pd.DataFrame | None, str | None]:
    """Load a bounded analytics window while retaining the complete history in PostgreSQL.

    Pass None only for explicit full-history exports/tests. Dashboard callers should
    supply a finite lookback so process memory does not grow with database age.
    """
    if lookback_days is not None and lookback_days < 1:
        raise ValueError("lookback_days must be at least 1")
    ensure_tables()
    with db_session() as db:
        query = """SELECT timestamp,department,machine,electricity_kwh,water_liters,fuel_kg,
            production_output,operating_status,temperature_c
            FROM factory_demo_readings"""
        params: tuple[Any, ...] = ()
        if lookback_days is not None:
            cutoff = (datetime.now(timezone.utc).date() - timedelta(days=lookback_days - 1)).isoformat()
            query += " WHERE timestamp >= ?"
            params = (cutoff,)
        query += " ORDER BY timestamp,machine"
        rows = db.execute(query, params).fetchall()
        meta = db.execute("SELECT updated_at FROM factory_demo_meta WHERE id=1").fetchone()
    if not rows:
        return None, None
    return pd.DataFrame.from_records((dict(row) for row in rows), columns=COLUMNS), (meta["updated_at"] if meta else None)

def status() -> dict[str, Any]:
    ensure_tables()
    with db_session() as db:
        row = db.execute("""SELECT COUNT(*) AS rows,COUNT(DISTINCT machine) AS machines,
            MIN(timestamp) AS first_reading,MAX(timestamp) AS last_reading
            FROM factory_demo_readings""").fetchone()
        meta = db.execute("SELECT updated_at FROM factory_demo_meta WHERE id=1").fetchone()
    return {**dict(row), "updated_at": meta["updated_at"] if meta else None,
            "daily_readings": len(MACHINES) * 24, "machines_expected": len(MACHINES)}


def get_updated_at() -> str | None:
    ensure_tables()
    with db_session() as db:
        row = db.execute("SELECT updated_at FROM factory_demo_meta WHERE id=1").fetchone()
    return row["updated_at"] if row else None
