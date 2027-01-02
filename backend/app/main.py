from __future__ import annotations
from io import BytesIO
import hmac
from typing import Any
import os
import threading
from datetime import datetime, timezone
import numpy as np
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from app.intelligence import investigate, recommendations
from app.detective_demo import build_accuracy_proof, explain_investigation
from app.verification import create_baseline, compare_with_baseline, verification_history
from app.auth import AuthMiddleware, router as auth_router
from app.database import session as db_session, USE_POSTGRES
from app.demo_store import ensure_seed as ensure_synthetic_seed, load_frame as _load_synthetic_frame, get_updated_at as get_synthetic_updated_at
from app.uploaded_store import (replace_dataset as persist_uploaded_dataset,
                                load_frame as load_uploaded_frame, page_readings, metadata as uploaded_metadata)
from app.analytics_store import aggregate_overview
from app.background_jobs import enqueue_upload, get_job, start_worker

app = FastAPI(title="PRAVAHA NEXUS API", version="1.0.0",
              description="Industrial resource intelligence and optimization decision support.")
app.add_middleware(AuthMiddleware)
_origins = [value.strip().rstrip("/") for value in os.getenv("CORS_ORIGINS", "").split(",") if value.strip()]
if not _origins:
    _origins = [os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/"), "http://127.0.0.1:5173"]
app.add_middleware(CORSMiddleware, allow_origins=list(dict.fromkeys(_origins)),
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
app.include_router(auth_router)

@app.on_event("startup")
def _start_upload_worker():
    start_worker()

REQUIRED = {"timestamp", "department", "machine", "electricity_kwh", "water_liters",
            "fuel_kg", "production_output", "operating_status", "temperature_c"}
DATA: pd.DataFrame | None = None
DATA_SOURCE = "synthetic demo"
_DEMO_CACHE_UPDATED_AT: str | None = None
_UPLOAD_CACHE_UPDATED_AT: str | None = None
# Per-process caches: avoid re-reading and JSON-decoding the full dataset from Neon
# and re-running the complete pandas analysis for every dashboard/API request.
_OVERVIEW_CACHE: dict[str, Any] | None = None
# A single-process lock prevents concurrent requests from duplicating expensive
# cache refreshes or observing a half-replaced in-memory dataset.
_DATA_LOCK = threading.RLock()
ELECTRICITY_RATE = 8.0
DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024
DEFAULT_MAX_UPLOAD_ROWS = 250_000

def load_synthetic_frame():
    """Return a bounded dashboard window; full synthetic history remains stored in the DB."""
    try:
        days = int(os.getenv("PRAVAHA_ANALYTICS_LOOKBACK_DAYS", "90"))
    except ValueError as exc:
        raise RuntimeError("PRAVAHA_ANALYTICS_LOOKBACK_DAYS must be an integer.") from exc
    if days < 1:
        raise RuntimeError("PRAVAHA_ANALYTICS_LOOKBACK_DAYS must be at least 1.")
    return _load_synthetic_frame(lookback_days=days)

def _upload_limits() -> tuple[int, int]:
    try:
        max_bytes = int(os.getenv("PRAVAHA_MAX_UPLOAD_BYTES", str(DEFAULT_MAX_UPLOAD_BYTES)))
        max_rows = int(os.getenv("PRAVAHA_MAX_UPLOAD_ROWS", str(DEFAULT_MAX_UPLOAD_ROWS)))
    except ValueError as exc:
        raise HTTPException(500, "Upload limits are misconfigured.") from exc
    if max_bytes < 1024 or max_rows < 1:
        raise HTTPException(500, "Upload limits must be positive and at least 1 KB.")
    return max_bytes, max_rows

def _analytics_lookback_days() -> int:
    try:
        days = int(os.getenv("PRAVAHA_ANALYTICS_LOOKBACK_DAYS", "90"))
    except ValueError as exc:
        raise HTTPException(500, "PRAVAHA_ANALYTICS_LOOKBACK_DAYS must be an integer.") from exc
    if days < 1:
        raise HTTPException(500, "PRAVAHA_ANALYTICS_LOOKBACK_DAYS must be at least 1.")
    return days

def _init_dataset_table() -> None:
    # Retained only for one-time migration from the legacy single-JSON upload format.
    with db_session() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS factory_dataset (
            id INTEGER PRIMARY KEY, data_json TEXT NOT NULL, source TEXT NOT NULL,
            updated_at TEXT NOT NULL)""")

def _persist_dataset(frame: pd.DataFrame, source: str) -> dict[str, Any]:
    return persist_uploaded_dataset(frame, source)

def _restore_dataset() -> bool:
    global DATA, DATA_SOURCE, _UPLOAD_CACHE_UPDATED_AT
    frame, version = load_uploaded_frame(lookback_days=_analytics_lookback_days())
    if frame is not None:
        DATA, DATA_SOURCE, _UPLOAD_CACHE_UPDATED_AT = frame, "uploaded", version
        return True

    # Backward-compatible one-time migration for installations that still have
    # the previous JSON blob. New uploads never write this table.
    _init_dataset_table()
    with db_session() as db:
        row = db.execute("SELECT data_json,source FROM factory_dataset WHERE id=1").fetchone()
    if not row:
        return False
    import json
    legacy = pd.DataFrame(json.loads(row["data_json"]))
    _persist_dataset(legacy, row["source"])
    with db_session() as db:
        db.execute("DELETE FROM factory_dataset WHERE id=1")
    DATA, DATA_SOURCE = load_uploaded_frame(lookback_days=_analytics_lookback_days())[0], row["source"]
    return DATA is not None

def _active_data() -> pd.DataFrame:
    global DATA, DATA_SOURCE, _DEMO_CACHE_UPDATED_AT, _UPLOAD_CACHE_UPDATED_AT, _OVERVIEW_CACHE
    meta = uploaded_metadata()
    version = meta["updated_at"] if meta else None
    if version and version != _UPLOAD_CACHE_UPDATED_AT:
        DATA, _UPLOAD_CACHE_UPDATED_AT = load_uploaded_frame(lookback_days=_analytics_lookback_days())
        DATA_SOURCE = "uploaded"
        _OVERVIEW_CACHE = None
        return DATA
    if DATA is not None and DATA_SOURCE == "uploaded":
        return DATA
    if DATA is not None and DATA_SOURCE.startswith("synthetic demo"):
        updated_at = get_synthetic_updated_at()
        if updated_at and updated_at != _DEMO_CACHE_UPDATED_AT:
            fresh, updated_at = load_synthetic_frame()
            if fresh is not None:
                DATA, _DEMO_CACHE_UPDATED_AT = fresh, updated_at
                DATA_SOURCE = "synthetic demo (daily auto-refresh)"
        return DATA
    if _restore_dataset() and DATA_SOURCE == "uploaded":
        return DATA
    fresh, updated_at = load_synthetic_frame()
    if fresh is not None:
        DATA, DATA_SOURCE, _DEMO_CACHE_UPDATED_AT = fresh, "synthetic demo (daily auto-refresh)", updated_at
        return DATA
    load_demo()
    return DATA

def demo_data(days: int = 30) -> pd.DataFrame:
    rng = np.random.default_rng(42)
    rows = []
    machines = [
        ("Furnace A", "Furnace", "furnace"), ("Furnace B", "Furnace", "furnace"),
        ("Boiler 01", "Utilities", "boiler"), ("Compressor 01", "Utilities", "compressor"),
        ("Cooling 01", "Cooling", "cooling"), ("Wash Line 01", "Washing", "washing"),
        ("Wash Line 02", "Washing", "washing"), ("Oven 01", "Heat Treatment", "oven"),
    ]
    stamps = pd.date_range(end=pd.Timestamp.now().floor("h"), periods=days * 24, freq="h")
    for i, ts in enumerate(stamps):
        hour = ts.hour
        active = 7 <= hour <= 21
        for name, dept, kind in machines:
            status = "RUNNING" if active else "IDLE"
            production = float(max(0, rng.normal(18, 3))) if active else 0.0
            elec = float(rng.normal(24 if active else 2.2, 1.4))
            water = float(max(0, rng.normal(90 if kind == "washing" and active else 7, 5)))
            fuel = float(max(0, rng.normal(16 if kind in ("furnace", "boiler", "oven") and active else 1, .8)))
            temp = float(rng.normal({"furnace": 780, "boiler": 165, "oven": 210}.get(kind, 30), 5))
            if name == "Compressor 01" and i % 173 in (0, 1, 2):
                status, production, elec = "OFF", 0.0, 19.0
            if name == "Wash Line 01" and i % 211 == 0:
                water *= 3.2
            if name == "Furnace A" and i % 257 == 0:
                temp += 105
            if name == "Boiler 01" and i % 191 == 0:
                fuel *= 2.8
            if name == "Oven 01" and i % 149 == 0:
                temp -= 75
            rows.append({"timestamp": ts.isoformat(), "department": dept, "machine": name,
                         "electricity_kwh": round(max(0, elec), 2), "water_liters": round(water, 2),
                         "fuel_kg": round(fuel, 2), "production_output": round(production, 2),
                         "operating_status": status, "temperature_c": round(temp, 2)})
    return pd.DataFrame(rows)

def validate_frame(frame: pd.DataFrame) -> list[str]:
    errors = []
    missing = REQUIRED - set(frame.columns)
    if missing:
        errors.append("Missing columns: " + ", ".join(sorted(missing)))
        return errors
    if frame.empty:
        errors.append("The uploaded file has no data rows.")
    for col in ["electricity_kwh", "water_liters", "fuel_kg", "production_output", "temperature_c"]:
        values = pd.to_numeric(frame[col], errors="coerce")
        if (values.dropna() < 0).any():
            errors.append(f"{col} contains negative values.")
    if pd.to_datetime(frame["timestamp"], errors="coerce").isna().any():
        errors.append("Some timestamp values are invalid.")
    if frame[["timestamp", "machine"]].duplicated().any():
        errors.append("Duplicate machine/timestamp readings found.")
    numeric_cols = ["electricity_kwh", "water_liters", "fuel_kg", "production_output", "temperature_c"]
    for col in numeric_cols:
        numeric_values = pd.to_numeric(frame[col], errors="coerce")
        if numeric_values.isna().any() or not np.isfinite(numeric_values.to_numpy(dtype=float)).all():
            errors.append(f"{col} contains missing, non-numeric or non-finite values.")
    statuses = frame["operating_status"].dropna().astype(str).str.upper()
    if frame["operating_status"].isna().any() or not set(statuses).issubset({"RUNNING", "IDLE", "OFF", "MAINTENANCE"}):
        errors.append("operating_status must be RUNNING, IDLE, OFF, or MAINTENANCE.")
    if frame[["machine", "department"]].isna().any().any():
        errors.append("machine and department values are required.")
    return errors

def analyze(frame: pd.DataFrame) -> dict[str, Any]:
    df = frame.copy()
    for col in ["electricity_kwh", "water_liters", "fuel_kg", "production_output", "temperature_c"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df["operating_status"] = df["operating_status"].fillna("").astype(str).str.upper()
    machine_groups = df.groupby("machine", sort=False)
    energy = float(df["electricity_kwh"].sum())
    water = float(df["water_liters"].sum())
    fuel = float(df["fuel_kg"].sum())
    output = float(df["production_output"].sum())
    sec = energy / output if output > 0 else None
    grouped = df.groupby(["department", "machine"], dropna=False).agg(
        electricity_kwh=("electricity_kwh", "sum"), water_liters=("water_liters", "sum"),
        fuel_kg=("fuel_kg", "sum"), production_output=("production_output", "sum"),
        readings=("machine", "size")).reset_index()
    grouped["sec_kwh_per_unit"] = np.where(
        grouped["production_output"] > 0,
        (grouped["electricity_kwh"] / grouped["production_output"]).round(3),
        np.nan,
    )
    alerts = []
    for machine, g in machine_groups:
        run = g[g["operating_status"].str.upper() == "RUNNING"]
        idle = g[g["operating_status"].str.upper().isin(["IDLE", "OFF"])]
        if len(idle) and float(idle["electricity_kwh"].max()) > max(5, float(run["electricity_kwh"].median()) * .35 if len(run) else 5):
            alerts.append({"id": f"idle-{machine}", "severity": "high", "category": "Idle energy",
                           "machine": machine, "message": f"{machine} draws material electricity while marked idle/off.",
                           "evidence": f"Peak idle/off draw: {idle['electricity_kwh'].max():.1f} kWh per reading.",
                           "recommendation": "Check standby loads, unloading sequence, auxiliary circuits and meter mapping.",
                           "potential_saving_kwh": round(float(idle["electricity_kwh"].sum()) * .5, 1)})
    for _, r in grouped.iterrows():
        if r.sec_kwh_per_unit is not None and r.sec_kwh_per_unit > 2.0:
            alerts.append({"id": f"sec-{r.machine}", "severity": "medium", "category": "SEC review",
                           "machine": r.machine, "message": f"{r.machine} has a high observed electricity SEC.",
                           "evidence": f"Observed SEC: {r.sec_kwh_per_unit:.2f} kWh/unit; validate product mix and baseline.",
                           "recommendation": "Compare against a production- and product-adjusted baseline before intervention.",
                           "potential_saving_kwh": 0})
    for machine, g in df.groupby("machine"):
        temps = g["temperature_c"].dropna()
        if len(temps) >= 8:
            median_temp = float(temps.median())
            mad_temp = float((temps - median_temp).abs().median())
            thermal_band = max(4.5 * 1.4826 * mad_temp, abs(median_temp) * 0.12, 20.0)
            if float(temps.max()) > median_temp + thermal_band or float(temps.min()) < median_temp - thermal_band:
                alerts.append({"id": f"thermal-{machine}", "severity": "high", "category": "Thermal deviation",
                               "machine": machine, "message": f"Temperature variation outside the machine's robust operating band was detected for {machine}.",
                               "evidence": f"Median {median_temp:.1f} °C; observed range {temps.min():.1f} to {temps.max():.1f} °C; screening band ±{thermal_band:.1f} °C.",
                               "recommendation": "Check sensor calibration, setpoint, burner/element control and process recipe against the approved operating envelope.",
                               "potential_saving_kwh": 0})
    # Robust per-machine spike screening for each resource stream.
    for machine, g in df.groupby("machine"):
        for column, label, unit in [
            ("electricity_kwh", "Electricity spike", "kWh"),
            ("water_liters", "Water spike", "litres"),
            ("fuel_kg", "Fuel spike", "kg"),
        ]:
            values = g[column].dropna()
            if len(values) < 8:
                continue
            median = float(values.median())
            mad = float((values - median).abs().median())
            threshold = median + max(4.5 * 1.4826 * mad, median * 1.5, 5.0)
            peak = float(values.max())
            if peak > threshold:
                alerts.append({"id": f"spike-{column}-{machine}", "severity": "medium",
                               "category": label, "machine": machine,
                               "message": f"An unusually high {label.lower()} reading was found for {machine}.",
                               "evidence": f"Peak {peak:.1f} {unit}; robust screening threshold {threshold:.1f} {unit}.",
                               "recommendation": "Confirm meter quality, operating context, batch/shift effects and recent maintenance before action.",
                               "potential_saving_kwh": 0})
    alerts = sorted(alerts, key=lambda a: {"high": 0, "medium": 1, "low": 2}[a["severity"]])
    parsed_timestamps = pd.to_datetime(df["timestamp"], errors="coerce")
    hourly = df.assign(hour=parsed_timestamps.dt.strftime("%d %b %H:00")).groupby("hour").agg(
        electricity_kwh=("electricity_kwh", "sum"),
        water_liters=("water_liters", "sum"),
    ).reset_index().tail(72)
    return {"kpis": {"electricity_kwh": round(energy, 1), "water_liters": round(water, 1),
                     "fuel_kg": round(fuel, 1), "production_units": round(output, 1),
                     "sec_kwh_per_unit": round(sec, 3) if sec is not None else None,
                     "estimated_electricity_cost_inr": round(energy * ELECTRICITY_RATE, 2)},
            "machine_summary": grouped.replace({np.nan: None}).to_dict(orient="records"),
            "alerts": alerts, "rows": len(df), "source": DATA_SOURCE,
            "analysis_window": {"start": str(parsed_timestamps.min()), "end": str(parsed_timestamps.max())},
            "hourly": hourly.to_dict(orient="records")}

@app.get("/")
def root():
    return {"project": "PRAVAHA NEXUS", "status": "online", "version": app.version}

@app.get("/api/health")
def health():
    """Lightweight liveness endpoint for Render; do not open a Neon connection every probe."""
    return {
        "status": "healthy",
        "database": "postgres-configured" if USE_POSTGRES else "local",
        "service": "pravaha-nexus-api",
    }


@app.get("/api/ready")
def readiness():
    """Explicit database readiness check for diagnostics and deployment verification."""
    try:
        with db_session() as db:
            db.execute("SELECT 1").fetchone()
        return {"status": "ready", "database": "connected", "service": "pravaha-nexus-api"}
    except Exception as exc:
        raise HTTPException(503, "Database connection is unavailable.") from exc

@app.post("/api/demo/load")
def load_demo():
    global DATA, DATA_SOURCE, _OVERVIEW_CACHE, _DEMO_CACHE_UPDATED_AT
    with _DATA_LOCK:
        ensure_synthetic_seed(days=90)
        DATA, _DEMO_CACHE_UPDATED_AT = load_synthetic_frame()
        DATA_SOURCE = "synthetic demo (daily auto-refresh)"
        _OVERVIEW_CACHE = None
        return {"message": "Synthetic demo dataset activated. Scheduled readings are stored separately from uploads.",
                "rows": len(DATA), "source": DATA_SOURCE}

@app.post("/api/demo/activate")
def activate_demo():
    return load_demo()

@app.post("/api/demo/cron")
def advance_demo_data(request: Request):
    """Secret-authenticated GitHub Actions hook; never modifies uploaded datasets."""
    expected = os.getenv("PRAVAHA_DEMO_CRON_TOKEN", "").strip()
    supplied = request.headers.get("X-PRAVAHA-Cron-Token", "")
    if len(expected) < 32 or not supplied or not hmac.compare_digest(expected, supplied):
        raise HTTPException(404, "Scheduled data endpoint is unavailable.")
    global _OVERVIEW_CACHE
    with _DATA_LOCK:
        inserted = ensure_synthetic_seed(days=90)
        _OVERVIEW_CACHE = None
    return {"message": "Synthetic demo readings advanced.", "inserted_rows": inserted,
            "dataset": demo_status()}

@app.get("/api/demo/status")
def demo_status():
    from app.demo_store import status as get_synthetic_status
    return get_synthetic_status()

@app.post("/api/data/upload")
async def upload_data(file: UploadFile = File(...)):
    name = (file.filename or "").lower()
    if not name.endswith((".csv", ".xlsx")):
        raise HTTPException(415, "Upload a .csv or .xlsx file.")
    max_bytes, max_rows = _upload_limits()
    raw = await file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(413, f"Upload exceeds the {max_bytes // (1024 * 1024)} MB limit. Split the dataset into smaller files.")
    try:
        frame = pd.read_excel(BytesIO(raw)) if name.endswith(".xlsx") else pd.read_csv(BytesIO(raw))
    except Exception as exc:
        raise HTTPException(400, "Could not read the uploaded file. Check that it is a valid CSV or XLSX.") from exc
    if len(frame) > max_rows:
        raise HTTPException(413, f"Upload contains {len(frame):,} rows; the current limit is {max_rows:,}. Split the dataset into smaller files.")
    errors = validate_frame(frame)
    if errors:
        raise HTTPException(422, detail={"errors": errors})
    queued = enqueue_upload(frame, "uploaded")
    return JSONResponse(status_code=202, content={
        "message": "Upload validated and queued for background activation.",
        "job_id": queued["job_id"], "rows": queued["rows"], "status": "queued",
        "source": "uploaded"
    })


@app.get("/api/jobs/{job_id}")
def get_background_job(job_id: str):
    job = get_job(job_id)
    if job is None:
        raise HTTPException(404, "Background job not found.")
    return job


@app.get("/api/data/readings")
def get_uploaded_readings(start: str | None = None, end: str | None = None,
                          limit: int = 500, offset: int = 0):
    """Paginated access to normalized uploaded readings; maximum page size is 5,000."""
    if limit < 1 or limit > 5000 or offset < 0:
        raise HTTPException(400, "limit must be 1-5000 and offset must be non-negative.")
    if start and end and start > end:
        raise HTTPException(400, "start must be earlier than or equal to end.")
    return page_readings(start=start, end=end, limit=limit, offset=offset)

@app.get("/api/analytics/overview")
def overview():
    global _OVERVIEW_CACHE, DATA, DATA_SOURCE, _DEMO_CACHE_UPDATED_AT
    with _DATA_LOCK:
        frame = _active_data()  # Restore an uploaded dataset before considering demo refreshes.
        if DATA_SOURCE.startswith("synthetic demo"):
            latest_version = get_synthetic_updated_at()
            if latest_version and latest_version != _DEMO_CACHE_UPDATED_AT:
                DATA, _DEMO_CACHE_UPDATED_AT = load_synthetic_frame()
                DATA_SOURCE = "synthetic demo (daily auto-refresh)"
                frame = DATA
                _OVERVIEW_CACHE = None
        if _OVERVIEW_CACHE is None:
            result = analyze(frame)
            source_table = "factory_uploaded_readings" if DATA_SOURCE == "uploaded" else "factory_demo_readings"
            result.update(aggregate_overview(source_table, _analytics_lookback_days()))
            _OVERVIEW_CACHE = result
        return _OVERVIEW_CACHE

@app.get("/api/alerts")
def alerts():
    return overview()["alerts"]

@app.post("/api/simulate")
def simulate(electricity_reduction_percent: float = 10, water_reduction_percent: float = 8,
             fuel_reduction_percent: float = 5):
    if any(v < 0 or v > 50 for v in (electricity_reduction_percent, water_reduction_percent, fuel_reduction_percent)):
        raise HTTPException(400, "Reduction assumptions must be between 0 and 50 percent.")
    base = overview()["kpis"]
    e = base["electricity_kwh"] * electricity_reduction_percent / 100
    w = base["water_liters"] * water_reduction_percent / 100
    f = base["fuel_kg"] * fuel_reduction_percent / 100
    return {"assumption": "User-entered reduction scenario; not a measured or verified saving.",
            "electricity_saved_kwh": round(e, 1), "water_saved_liters": round(w, 1),
            "fuel_saved_kg": round(f, 1), "electricity_cost_avoided_inr": round(e * ELECTRICITY_RATE, 2)}

@app.get("/api/template")
def template():
    return {"columns": sorted(REQUIRED), "example": {"timestamp": "2026-12-01T08:00:00",
            "department": "Utilities", "machine": "Compressor 01", "electricity_kwh": 12.5,
            "water_liters": 0, "fuel_kg": 0, "production_output": 0,
            "operating_status": "IDLE", "temperature_c": 30}}


@app.get("/api/intelligence/investigate")
def intelligence_investigate(machine: str | None = None):
    """Return evidence-backed rule hypotheses; not an autonomous fault diagnosis."""
    frame = _active_data()
    available = set(frame["machine"].astype(str).unique())
    if machine and machine not in available:
        raise HTTPException(404, f"Machine '{machine}' was not found in the active dataset.")
    return explain_investigation(investigate(frame, machine))


@app.get("/api/demo/detective-proof")
def detective_accuracy_proof():
    """Return reproducible labelled synthetic fault-detection metrics and demo story."""
    return build_accuracy_proof()


@app.get("/api/recommendations")
def get_recommendations():
    """Return ranked engineering checks linked to current alert evidence."""
    result = overview()
    items = recommendations(result)
    return {"items": items, "count": len(items)}


@app.post("/api/verification/baselines")
def save_verification_baseline(label: str = "Engineering baseline"):
    """Capture current dataset KPIs as a comparison baseline persistently in the connected database."""
    current = overview()
    return create_baseline(label=label, kpis=current["kpis"], rows=current["rows"], source=current["source"])


@app.get("/api/verification/baselines")
def list_verification_baselines():
    return {"items": verification_history()["baselines"]}


@app.post("/api/verification/compare/{baseline_id}")
def compare_verification(baseline_id: str):
    """Compare active readings with a saved baseline; reports observed deltas, not causal proof."""
    current = overview()
    try:
        return compare_with_baseline(baseline_id, current["kpis"], current["rows"], current["source"])
    except KeyError as exc:
        raise HTTPException(404, "Baseline not found. Capture a baseline first.") from exc


@app.get("/api/verification/history")
def get_verification_history():
    return verification_history()
