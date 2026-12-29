# PRAVAHA NEXUS

**AI-Powered Industrial Resource Intelligence & Optimization Platform**

> See the invisible waste. Find the hidden cause. Optimize every resource. Prove every improvement.

PRAVAHA NEXUS helps industrial teams understand electricity, water, and fuel consumption; detect abnormal operating patterns; investigate likely causes; prioritize corrective actions; and verify improvements against production-adjusted baselines.

## Core workflow

**Collect → Detect → Investigate → Act → Verify**

1. Collect factory readings from CSV/XLSX uploads or clearly labelled synthetic demo data.
2. Validate units, timestamps, machine identities, operating states, and missing values.
3. Detect resource anomalies, idle-period consumption, specific energy consumption (SEC) changes, and thermal deviations.
4. Investigate ranked possible causes using traceable evidence and uncertainty.
5. Present human-reviewed recommendations with transparent cost and savings assumptions.
6. Verify improvements only after post-intervention readings are available.

## PS10 / Q010 coverage

- Electricity, water, and fuel consumption analysis.
- Abnormal resource-use pattern detection.
- Idle energy waste detection when machine-status data is available.
- SEC calculation and visualization.
- Furnace, oven, and boiler temperature deviation monitoring.
- Machine-wise and process-wise comparison.
- Prioritized alerts for resource and process deviations.
- Evidence-based resource-efficiency recommendations.

## Safety and data integrity

- The platform is decision support, not an autonomous industrial controller.
- Engineers approve operational actions; the application does not directly control equipment.
- Numerical calculations and detection results come from backend logic, not free-form LLM output.
- Missing readings remain missing; they are never silently converted to zero.
- Synthetic/demo data is labelled and must not be presented as real factory evidence.
- Savings are marked **verified** only when post-action measurements support the claim.

## Planned technology

- Frontend: React, TypeScript, Vite, Recharts, React Router, Lucide.
- Backend: Python, FastAPI, Pydantic, SQLAlchemy.
- Analytics: Pandas, NumPy, SciPy, scikit-learn.
- Initial database: SQLite, with a PostgreSQL-compatible data model.

## Development status

This repository is being built incrementally. Features are considered complete only after implementation and tests; model performance and savings claims will be reported only when supported by evaluation data.

## Local development

Setup and run instructions will be added alongside the application implementation.
