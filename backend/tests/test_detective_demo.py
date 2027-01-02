from app.detective_demo import build_accuracy_proof, explain_investigation

def test_fault_injection_proof_covers_electricity_water_fuel_and_metrics():
    proof = build_accuracy_proof()
    assert proof["source"].startswith("SIMULATED")
    assert proof["planted_faults"] == 3
    assert proof["confusion"] == {"true_positives": 3, "false_positives": 0, "false_negatives": 0, "true_negatives": 1}
    assert proof["metrics"]["precision_percent"] == 100.0
    assert proof["metrics"]["recall_percent"] == 100.0
    assert {x["resource"] for x in proof["resource_cases"]} == {"Electricity", "Water", "Fuel"}
    assert proof["verification_example"]["expected_kwh"] == 900
    assert proof["verification_example"]["below_baseline_kwh"] == 80
    assert proof["story"]["simulated_reduction_kwh_per_reading"] == 17.5

def test_plain_fallback_is_available_without_llm_key(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    result = explain_investigation({"machine":"Compressor 01","hypotheses":[{"cause":"idle load"}]})
    assert result["explanation_source"] == "plain_fallback"
    assert "engineer" in result["explanation"].lower()

def test_plain_fallback_when_no_hypotheses():
    result = explain_investigation({"machine":"Compressor 01","hypotheses":[]})
    assert result["explanation_source"] == "plain_fallback"
