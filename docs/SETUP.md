# Run PRAVAHA NEXUS locally

## Requirements
- Python 3.11 or newer (3.13 tested in the development environment)
- Node.js 20 or newer and npm

## 1. Backend

From the repository root:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

API docs: http://127.0.0.1:8000/docs

## 2. Frontend

Open a second terminal from the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies /api requests to the backend.

## 3. Tests and production build

Backend tests (from the backend directory):

```powershell
..\.venv\Scripts\python.exe -m pytest
```

Frontend production build (from the frontend directory):

```powershell
npm run build
```

## Data format

Upload CSV or XLSX with these columns:

- timestamp (ISO date/time)
- department
- machine
- electricity_kwh
- water_liters
- fuel_kg
- production_output
- operating_status (RUNNING, IDLE, OFF, MAINTENANCE)
- temperature_c

The upload endpoint validates required columns, timestamps, negative readings, status values, and duplicate machine/timestamp pairs. Missing numeric readings are retained as missing values.

## Demo and interpretation

Use **Load demo data** to generate a reproducible 30-day synthetic factory dataset across eight machines. The source label remains visible in the UI. Alerts are screening signals that require engineer investigation, not proof of equipment failure.

The what-if lab applies user-entered percentage assumptions to observed totals. It does not establish actual or verified savings. The illustrative electricity tariff defaults to INR 8/kWh in the API and must be changed to the site's approved tariff before operational use.

## Scope and limitations

This is a hackathon-ready decision-support MVP, not a certified industrial monitoring system. It currently uses in-memory active dataset storage; uploaded data resets when the backend process restarts. It does not connect to PLC/SCADA systems, operate equipment, authenticate users, or provide validated predictive maintenance. Thermal screening thresholds and SEC screening thresholds are demonstration defaults and must be configured against process-specific engineering limits before deployment.
