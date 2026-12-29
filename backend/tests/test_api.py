from fastapi.testclient import TestClient
from app.main import app, demo_data, validate_frame, analyze

client = TestClient(app)

def test_health():
    assert client.get("/api/health").json()["status"] == "healthy"

def test_demo_load_and_overview():
    loaded = client.post("/api/demo/load")
    assert loaded.status_code == 200
    assert loaded.json()["rows"] > 1000
    data = client.get("/api/analytics/overview").json()
    assert data["kpis"]["electricity_kwh"] > 0
    assert "alerts" in data

def test_demo_contains_idle_energy_signal():
    result = analyze(demo_data(5))
    assert any(a["category"] == "Idle energy" for a in result["alerts"])

def test_simulation_rejects_invalid_percent():
    assert client.post("/api/simulate?electricity_reduction_percent=90").status_code == 400

def test_validation_flags_negative_consumption():
    frame = demo_data(1)
    frame.loc[0, "electricity_kwh"] = -2
    assert any("negative" in e for e in validate_frame(frame))


def test_investigation_returns_explainable_hypotheses():
    client.post("/api/demo/load")
    result = client.get("/api/intelligence/investigate?machine=Compressor%2001")
    assert result.status_code == 200
    assert result.json()["status"] == "review"
    assert result.json()["hypotheses"]
    assert "not confirmed faults" in result.json()["summary"]


def test_investigation_rejects_unknown_machine():
    client.post("/api/demo/load")
    assert client.get("/api/intelligence/investigate?machine=Unknown").status_code == 404


def test_recommendations_are_linked_to_alert_evidence():
    client.post("/api/demo/load")
    result = client.get("/api/recommendations").json()
    assert result["count"] == len(result["items"])
    assert all(item["evidence"] and item["action"] for item in result["items"])


def test_validation_rejects_non_numeric_resource_value():
    frame = demo_data(1)
    frame.loc[0, "water_liters"] = "not-a-number"
    assert any("non-numeric" in error for error in validate_frame(frame))



def test_verification_baseline_and_comparison_workflow():
    client.post("/api/demo/load")
    baseline = client.post("/api/verification/baselines?label=Initial%20baseline")
    assert baseline.status_code == 200
    baseline_id = baseline.json()["id"]
    assert baseline.json()["label"] == "Initial baseline"
    comparison = client.post(f"/api/verification/compare/{baseline_id}")
    assert comparison.status_code == 200
    assert comparison.json()["status"] == "no_comparable_sec" or comparison.json()["status"] in {"improved", "declined"}
    assert "not proof" in comparison.json()["interpretation"]


def test_verification_rejects_unknown_baseline():
    assert client.post("/api/verification/compare/not-a-real-id").status_code == 404


def test_verification_history_contains_saved_records():
    client.post("/api/demo/load")
    baseline = client.post("/api/verification/baselines?label=History%20test").json()
    client.post(f"/api/verification/compare/{baseline['id']}")
    history = client.get("/api/verification/history").json()
    assert any(item["id"] == baseline["id"] for item in history["baselines"])
    assert any(item["baseline_id"] == baseline["id"] for item in history["comparisons"])



def test_thermal_screening_detects_machine_relative_variations():
    result = analyze(demo_data(30))
    thermal_machines = {alert["machine"] for alert in result["alerts"] if alert["category"] == "Thermal deviation"}
    assert "Furnace A" in thermal_machines
    assert "Oven 01" in thermal_machines


def test_validation_rejects_infinite_resource_values():
    frame = demo_data(1)
    frame.loc[0, "fuel_kg"] = float("inf")
    assert any("non-finite" in error for error in validate_frame(frame))
