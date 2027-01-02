"""Durable DB-backed upload queue and worker."""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from app.database import session
from app.uploaded_store import _values, BATCH_SIZE, ensure_tables as ensure_uploaded_tables

log = logging.getLogger("pravaha.upload_worker")
_started = False
_start_lock = threading.Lock()


def ensure_job_tables():
    ensure_uploaded_tables()
    with session() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS factory_upload_jobs (
            id TEXT PRIMARY KEY,status TEXT NOT NULL,source TEXT NOT NULL,
            rows_count INTEGER NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
            locked_at TEXT,error TEXT)""")
        db.execute("""CREATE TABLE IF NOT EXISTS factory_upload_staging (
            job_id TEXT NOT NULL,timestamp TEXT NOT NULL,department TEXT NOT NULL,
            machine TEXT NOT NULL,electricity_kwh REAL NOT NULL,water_liters REAL NOT NULL,
            fuel_kg REAL NOT NULL,production_output REAL NOT NULL,operating_status TEXT NOT NULL,
            temperature_c REAL NOT NULL,PRIMARY KEY(job_id,timestamp,machine))""")
        db.execute("CREATE INDEX IF NOT EXISTS idx_upload_jobs_status ON factory_upload_jobs(status,created_at)")


def enqueue_upload(frame, source="uploaded"):
    ensure_job_tables()
    job_id = str(uuid4())
    now = datetime.now(timezone.utc).isoformat()
    batch = []
    with session() as db:
        db.execute("""INSERT INTO factory_upload_jobs
            (id,status,source,rows_count,created_at,updated_at,locked_at,error)
            VALUES(?,?,?,?,?,?,NULL,NULL)""", (job_id,"queued",source,len(frame),now,now))
        for values in _values(frame):
            batch.append((job_id,*values))
            if len(batch) >= BATCH_SIZE:
                db.executemany("""INSERT INTO factory_upload_staging
                    (job_id,timestamp,department,machine,electricity_kwh,water_liters,
                    fuel_kg,production_output,operating_status,temperature_c)
                    VALUES(?,?,?,?,?,?,?,?,?,?)""", batch)
                batch.clear()
        if batch:
            db.executemany("""INSERT INTO factory_upload_staging
                (job_id,timestamp,department,machine,electricity_kwh,water_liters,
                fuel_kg,production_output,operating_status,temperature_c)
                VALUES(?,?,?,?,?,?,?,?,?,?)""", batch)
    return {"job_id":job_id,"rows":len(frame),"status":"queued"}


def get_job(job_id):
    ensure_job_tables()
    with session() as db:
        row = db.execute("""SELECT id,status,source,rows_count,created_at,updated_at,error
            FROM factory_upload_jobs WHERE id=?""", (job_id,)).fetchone()
    if not row:
        return None
    return {"job_id":row["id"],"status":row["status"],"source":row["source"],
        "rows":int(row["rows_count"]),"created_at":row["created_at"],
        "updated_at":row["updated_at"],"error":row["error"]}


def process_next_job():
    ensure_job_tables()
    now = datetime.now(timezone.utc)
    stale = (now - timedelta(minutes=10)).isoformat()
    with session() as db:
        row = db.execute("""SELECT id FROM factory_upload_jobs
            WHERE status='queued' OR (status='processing' AND locked_at < ?)
            ORDER BY created_at LIMIT 1""", (stale,)).fetchone()
        if not row:
            return False
        job_id = row["id"]
        changed = db.execute("""UPDATE factory_upload_jobs
            SET status='processing',locked_at=?,updated_at=?,error=NULL
            WHERE id=? AND (status='queued' OR (status='processing' AND locked_at < ?))""",
            (now.isoformat(),now.isoformat(),job_id,stale))
        if changed.rowcount != 1:
            return False
    try:
        with session() as db:
            job = db.execute("SELECT source,rows_count FROM factory_upload_jobs WHERE id=?", (job_id,)).fetchone()
            db.execute("DELETE FROM factory_uploaded_readings")
            db.execute("""INSERT INTO factory_uploaded_readings
                (timestamp,department,machine,electricity_kwh,water_liters,fuel_kg,
                 production_output,operating_status,temperature_c)
                SELECT timestamp,department,machine,electricity_kwh,water_liters,fuel_kg,
                       production_output,operating_status,temperature_c
                FROM factory_upload_staging WHERE job_id=?""", (job_id,))
            finished = datetime.now(timezone.utc).isoformat()
            db.execute("""INSERT INTO factory_uploaded_meta(id,source,rows_count,updated_at)
                VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET
                source=excluded.source,rows_count=excluded.rows_count,updated_at=excluded.updated_at""",
                (job["source"],int(job["rows_count"]),finished))
            db.execute("DELETE FROM factory_upload_staging WHERE job_id=?", (job_id,))
            db.execute("""UPDATE factory_upload_jobs SET status='completed',updated_at=?,locked_at=NULL
                WHERE id=?""", (finished,job_id))
    except Exception as exc:
        failed = datetime.now(timezone.utc).isoformat()
        with session() as db:
            db.execute("""UPDATE factory_upload_jobs SET status='failed',updated_at=?,
                locked_at=NULL,error=? WHERE id=?""", (failed,str(exc)[:1000],job_id))
            db.execute("DELETE FROM factory_upload_staging WHERE job_id=?", (job_id,))
        raise
    return True


def _poll():
    while True:
        try:
            if not process_next_job():
                time.sleep(1.5)
        except Exception:
            log.exception("Upload background worker failed")
            time.sleep(2)


def start_worker():
    global _started
    with _start_lock:
        if _started:
            return
        threading.Thread(target=_poll,name="pravaha-upload-worker",daemon=True).start()
        _started = True
