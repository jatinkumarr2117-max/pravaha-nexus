"""Explainable, deterministic investigation helpers for PRAVAHA NEXUS.

These are screening hypotheses derived from uploaded readings, not fault diagnoses.
"""
from __future__ import annotations

from typing import Any
import pandas as pd


def investigate(frame: pd.DataFrame, machine: str | None = None) -> dict[str, Any]:
    df = frame.copy()
    if machine:
        df = df[df["machine"].astype(str) == machine]
    if df.empty:
        return {"machine": machine, "status": "no_data", "summary": "No readings are available for this machine.", "hypotheses": [], "checks": []}

    for col in ("electricity_kwh", "water_liters", "fuel_kg", "production_output", "temperature_c"):
        df[col] = pd.to_numeric(df[col], errors="coerce")
    name = str(machine or "All machines")
    hypotheses: list[dict[str, Any]] = []
    checks: list[str] = []

    status = df["operating_status"].fillna("").astype(str).str.upper()
    idle = df[status.isin(["IDLE", "OFF"])]
    running = df[status.eq("RUNNING")]
    if not idle.empty:
        idle_peak = float(idle["electricity_kwh"].max())
        run_median = float(running["electricity_kwh"].median()) if not running.empty else 0.0
        if idle_peak > max(5.0, run_median * 0.35):
            hypotheses.append({
                "cause": "Standby or auxiliary load remains energised",
                "confidence": "medium",
                "why": f"Peak idle/off electricity is {idle_peak:.1f} kWh per reading, compared with running median {run_median:.1f} kWh.",
                "checks": ["Inspect auxiliary circuits and compressed-air leaks.", "Confirm shutdown sequencing and meter-to-machine mapping.", "Compare the reading with the machine's normal standby baseline."]
            })

    if len(df) >= 8:
        for col, label, cause, unit in [
            ("electricity_kwh", "electricity", "Unexpected electrical load or batch/shift effect", "kWh"),
            ("water_liters", "water", "Leak, rinse-cycle change or abnormal water demand", "litres"),
            ("fuel_kg", "fuel", "Combustion/control deviation or batch/shift effect", "kg"),
        ]:
            vals = df[col].dropna()
            if len(vals) < 8:
                continue
            med = float(vals.median())
            mad = float((vals - med).abs().median())
            threshold = med + max(4.5 * 1.4826 * mad, med * 1.5, 5.0)
            peak = float(vals.max())
            if peak > threshold:
                hypotheses.append({
                    "cause": cause,
                    "confidence": "medium",
                    "why": f"Peak {label} reading {peak:.1f} {unit} exceeds robust screening threshold {threshold:.1f} {unit}.",
                    "checks": ["Check meter validity and timestamps.", "Compare the affected shift, recipe and production batch.", "Review recent maintenance and operating changes."]
                })

    temps = df["temperature_c"].dropna()
    if len(temps) >= 8:
        temp_median = float(temps.median())
        temp_mad = float((temps - temp_median).abs().median())
        thermal_band = max(4.5 * 1.4826 * temp_mad, abs(temp_median) * 0.12, 20.0)
        if float(temps.max()) > temp_median + thermal_band or float(temps.min()) < temp_median - thermal_band:
            hypotheses.append({
                "cause": "Thermal sensor, setpoint or process-control deviation",
                "confidence": "medium",
                "why": f"Observed temperature range {float(temps.min()):.1f} to {float(temps.max()):.1f} °C exceeds the machine's robust screening band of ±{thermal_band:.1f} °C around median {temp_median:.1f} °C.",
                "checks": ["Verify sensor calibration and units.", "Compare setpoint with the approved process recipe.", "Inspect burner/element control and interlocks."]
            })

    output = float(df["production_output"].sum())
    electricity = float(df["electricity_kwh"].sum())
    if output > 0 and electricity / output > 2.0:
        hypotheses.append({
            "cause": "High observed electricity intensity (SEC)",
            "confidence": "low",
            "why": f"Observed electricity SEC is {electricity / output:.2f} kWh/unit; the 2.0 screening threshold is illustrative, not a site target.",
            "checks": ["Compare like-for-like product mix and production conditions.", "Check idle hours included in the reporting window.", "Establish a validated machine-specific baseline."]
        })

    if not hypotheses:
        summary = "No configured screening rule produced a strong investigation lead for this selection."
        checks = ["Confirm data coverage and meter mapping.", "Compare with a validated site baseline.", "Review operating context before concluding that performance is normal."]
        status_text = "no_signal"
    else:
        summary = f"{len(hypotheses)} explainable investigation lead(s) found for {name}. These are hypotheses for engineer review, not confirmed faults."
        checks = list(dict.fromkeys(check for item in hypotheses for check in item["checks"]))
        status_text = "review"

    return {"machine": machine, "status": status_text, "summary": summary, "hypotheses": hypotheses, "checks": checks}


def recommendations(overview: dict[str, Any]) -> list[dict[str, Any]]:
    items = []
    for alert in overview.get("alerts", []):
        items.append({
            "id": alert["id"], "priority": alert["severity"], "machine": alert["machine"],
            "signal": alert["category"], "action": alert["recommendation"],
            "evidence": alert["evidence"],
            "estimated_opportunity_kwh": alert.get("potential_saving_kwh", 0),
            "qualification": "Screening estimate only; validate against site baseline and engineering review."
        })
    return items
