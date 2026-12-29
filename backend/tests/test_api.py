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
