# PRAVAHA NEXUS

**AI-Powered Industrial Resource Intelligence & Optimization Platform**

> See the invisible waste. Find the hidden cause. Optimize every resource. Prove every improvement.

PRAVAHA NEXUS is a hackathon-ready industrial resource intelligence MVP for electricity, water, fuel, production, machine status and thermal process readings. It turns factory readings into operational summaries, screening alerts and human-reviewed efficiency scenarios.

## Working workflow

**Collect → Detect → Investigate → Act → Verify**

- Load a reproducible 30-day synthetic factory dataset spanning eight machines.
- Import CSV/XLSX readings with schema and data-quality validation.
- Analyse electricity, water, fuel, production and electricity SEC (kWh/unit).
- Screen for idle/off energy, unusual resource spikes, high SEC and temperature outliers.
- Compare consumption machine-by-machine and process-by-process.
- Review evidence and recommended engineering checks for each signal.
- Run the explainable AI Detective to rank likely causes and return machine-specific engineering checks.
- Retrieve a recommendations feed where each action is linked to alert evidence.
- Capture a session baseline and compare later active readings with it using an observed-change verification ledger.
- Explore user-defined resource reduction scenarios in the what-if lab.

## PS10 / Q010 mapping

| Requirement | MVP capability |
|---|---|
| Electricity, water and fuel analysis | KPI totals and machine-level resource table |
| Abnormal consumption patterns | Robust per-machine resource spike screening |
| Idle energy waste | Operating-state-aware idle/off electricity screening |
| SEC | Electricity kWh divided by production units |
| Thermal deviations | Temperature outlier screening for monitored machines |
| Machine/process comparison | Department and machine aggregation |
| Alerts | Severity-ranked evidence cards |
| Efficiency recommendations | Rule-based checks and scenario impact estimates |

## Stack

- **Frontend:** React, TypeScript, Vite, Recharts, Lucide
- **Backend:** Python, FastAPI, Pandas, NumPy
- **Tests:** Pytest, FastAPI TestClient
- **CI:** GitHub Actions backend tests and frontend production build

## Quick start

See [docs/SETUP.md](docs/SETUP.md) for full Windows PowerShell instructions.

Backend (from repository root):
```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Frontend (second terminal):
```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. API documentation is at http://127.0.0.1:8000/docs.

## API endpoints

- `GET /api/health` — health check
- `POST /api/demo/load` — generate/load synthetic demo readings
- `POST /api/data/upload` — validate and load CSV/XLSX
- `GET /api/analytics/overview` — KPIs, machine summary, trends and alerts
- `GET /api/alerts` — screening alerts
- `GET /api/intelligence/investigate?machine=Compressor%2001` — explainable machine investigation hypotheses and checks
- `GET /api/recommendations` — evidence-linked engineering recommendations
- `POST /api/verification/baselines?label=...` — capture current KPI baseline
- `GET /api/verification/baselines` — list session baselines
- `POST /api/verification/compare/{baseline_id}` — compare active data with a baseline
- `GET /api/verification/history` — baseline and comparison history
- `POST /api/simulate` — what-if reduction scenario
- `GET /api/template` — expected upload schema

## AI Detective and explainability

The AI Detective is a deterministic, explainable investigation engine. It analyses operating state, resource outliers, thermal readings and electricity SEC, then returns candidate causes, confidence bands and engineering checks with the supporting evidence. It is not a generative LLM, a confirmed root-cause diagnosis or an autonomous control system. Engineers must validate each hypothesis against site context and approved procedures.

## Safety, assumptions and limitations

- This is decision support only. It does not connect to PLC/SCADA or control equipment.
- Alerts are screening signals, not proof of a fault. Engineers must inspect evidence and approve actions.
- Synthetic data is explicitly labelled. It must not be represented as real factory data.
- The demo electricity tariff is illustrative at ₹8/kWh.
- SEC is electricity kWh divided by production units; compare like products and production conditions.
- Thermal and anomaly thresholds are demonstration defaults, not universal engineering limits.
- Scenario outputs are estimates based on entered percentage assumptions, not measured or verified savings.
- Active data is held in backend memory and resets when the process restarts.
- User authentication, persistent production database, industrial connectors, configurable site baselines and validated predictive models are not included. The verification ledger is session-scoped and reports observed deltas; it is not causal proof of savings. The AI Detective uses transparent rule-based reasoning rather than a hosted LLM.

## Quality checks

From the repository root, run `powershell -ExecutionPolicy Bypass -File .\\test-all.ps1` to execute backend tests and the frontend production build in one command. The script assumes dependencies have already been installed.
