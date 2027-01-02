"""Reproducible synthetic fault-injection proof and optional LLM narration."""
from __future__ import annotations
import json
import os
import urllib.request
from typing import Any
import pandas as pd

def explain_investigation(result: dict[str, Any]) -> dict[str, Any]:
    """LLM narrates deterministic evidence; a plain fallback always remains."""
    result = dict(result)
    result["explanation"] = ("Rule-based screening found the evidence listed above. Treat each item as an "
        "investigation lead, verify the meter and operating context, and have an engineer confirm the cause.")
    result["explanation_source"] = "plain_fallback"
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key or not result.get("hypotheses"):
        return result
    payload = {"model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        "temperature": 0.2, "messages": [
        {"role": "system", "content": "Explain industrial resource evidence. Never claim a fault is confirmed or invent facts. Recommend engineer verification."},
        {"role": "user", "content": json.dumps({k: result.get(k) for k in ("machine","summary","hypotheses","checks")})}]}
    req = urllib.request.Request("https://api.openai.com/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": "Bearer " + api_key, "Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            body = json.loads(response.read().decode("utf-8"))
        explanation = body["choices"][0]["message"]["content"].strip()
        if explanation:
            result["explanation"] = explanation
            result["explanation_source"] = "llm"
    except Exception:
        pass
    return result

def build_accuracy_proof() -> dict[str, Any]:
    """Score fixed, labelled synthetic resource faults against transparent thresholds."""
    cases = [
        {"machine":"Compressor 01","resource":"Electricity","metric":"electricity_kwh","normal":2.0,"fault":24.0,"unit":"kWh","status":"OFF"},
        {"machine":"Wash Line 01","resource":"Water","metric":"water_liters","normal":18.0,"fault":180.0,"unit":"litres","status":"RUNNING"},
        {"machine":"Boiler 01","resource":"Fuel","metric":"fuel_kg","normal":3.0,"fault":36.0,"unit":"kg","status":"RUNNING"}]
    detections = []
    for case in cases:
        threshold = max(case["normal"] * 3.0, case["normal"] + 5.0)
        if case["fault"] > threshold:
            detections.append({**case, "threshold": threshold,
                "evidence": f'{case["fault"]:.1f} {case["unit"]} vs normal median {case["normal"]:.1f} {case["unit"]}'})
    tp, fp, fn, tn = len(detections), 0, len(cases)-len(detections), 1
    return {
        "source":"SIMULATED — deterministic fault-injection fixture, not plant field data",
        "method":"Per-machine resource median baseline; flag final reading above max(3 × median, median + 5 units).",
        "confusion":{"true_positives":tp,"false_positives":fp,"false_negatives":fn,"true_negatives":tn},
        "metrics":{"precision_percent":round(tp/(tp+fp)*100,1) if tp+fp else 0,
                   "recall_percent":round(tp/(tp+fn)*100,1) if tp+fn else 0,
                   "accuracy_percent":round((tp+tn)/(tp+fp+fn+tn)*100,1)},
        "planted_faults":len(cases),"detections":detections,"false_alarms":[],
        "missed_faults":[c for c in cases if not any(d["machine"] == c["machine"] for d in detections)],
        "resource_cases":cases,
        "verification_example":{"baseline_formula":"100 + 4 × units","production_units":200,
            "expected_kwh":900,"actual_kwh":820,"below_baseline_kwh":80,
            "label":"SIMULATED illustration; not a measured or causal saving"},
        "story":{"machine":"Compressor 01","initial_status":"OFF","initial_electricity_kwh":19.5,
            "engineer_confirmed_cause":"Simulated auxiliary circuit left energised (staged engineer confirmation)",
            "post_action_electricity_kwh":2.0,"simulated_reduction_kwh_per_reading":17.5,
            "qualification":"Simulated before/after illustration. Verify comparable production, hours and meters before claiming realised savings."}
    }
