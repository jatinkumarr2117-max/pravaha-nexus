from fastapi.testclient import TestClient
from app.main import app, demo_data, validate_frame, analyze
from app.auth import create_user, get_user_by_email, issue_token
from app.background_jobs import process_next_job
import uuid

_test_user = get_user_by_email("ci-admin@example.com")
if _test_user is None:
    create_user("ci-admin@example.com", "CI-test-password-2026!", "CI Admin", "Admin")
    _test_user = get_user_by_email("ci-admin@example.com")
client = TestClient(app)
client.headers.update({"Authorization": "Bearer " + issue_token(_test_user)[0]})

def test_health():
    assert client.get("/api/health").json()["status"] == "healthy"

def test_upload_rejects_files_over_configured_byte_limit(monkeypatch):
    monkeypatch.setenv("PRAVAHA_MAX_UPLOAD_BYTES", "1024")
    response = client.post("/api/data/upload", files={
        "file": ("large.csv", b"x" * 1025, "text/csv")
    })
    assert response.status_code == 413


def test_upload_rejects_rows_over_configured_limit(monkeypatch):
    monkeypatch.setenv("PRAVAHA_MAX_UPLOAD_ROWS", "1")
    csv_data = demo_data(1).to_csv(index=False).encode("utf-8")
    response = client.post("/api/data/upload", files={
        "file": ("readings.csv", csv_data, "text/csv")
    })
    assert response.status_code == 413

def test_upload_uses_normalized_storage_and_readings_endpoint():
    csv_data = demo_data(1).to_csv(index=False).encode("utf-8")
    uploaded = client.post("/api/data/upload", files={
        "file": ("factory.csv", csv_data, "text/csv")
    })
    assert uploaded.status_code == 202
    assert uploaded.json()["rows"] == len(demo_data(1))
    job_id = uploaded.json()["job_id"]
    assert process_next_job() is True
    assert client.get(f"/api/jobs/{job_id}").json()["status"] == "completed"

    page = client.get("/api/data/readings?limit=25&offset=0")
    assert page.status_code == 200
    payload = page.json()
    assert payload["total"] == len(demo_data(1))
    assert len(payload["items"]) == 25
    assert payload["dataset"]["source"] == "uploaded"

def test_demo_load_and_overview():
    loaded = client.post("/api/demo/load")
    assert loaded.status_code == 200
    assert loaded.json()["rows"] > 1000
    data = client.get("/api/analytics/overview").json()
    assert data["kpis"]["electricity_kwh"] > 0
    assert "alerts" in data
    assert data["analysis_window"]["start"] <= data["analysis_window"]["end"]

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



def test_protected_api_rejects_anonymous_requests():
    anonymous = TestClient(app)
    response = anonymous.get("/api/analytics/overview")
    assert response.status_code == 401


def test_login_rejects_invalid_password():
    response = client.post("/api/auth/login", json={
        "email": "ci-admin@example.com", "password": "wrong-password"
    })
    assert response.status_code == 401


def test_login_returns_role_from_server_not_client_input():
    response = client.post("/api/auth/login", json={
        "email": "ci-admin@example.com",
        "password": "CI-test-password-2026!",
        "remember_me": False
    })
    assert response.status_code == 200
    assert response.json()["user"]["role"] == "Admin"
    assert response.json()["expires_in"] == 8 * 60 * 60


def test_admin_can_create_staff_accounts():
    response = client.post("/api/auth/users", json={
        "email": "operator-test@example.com",
        "full_name": "Operator Test",
        "role": "Operator",
        "password": "Operator-test-password-2026!"
    })
    assert response.status_code in {201, 400}
    if response.status_code == 201:
        assert response.json()["role"] == "Operator"


def test_admin_endpoints_are_not_available_to_engineers():
    from app.auth import create_user, get_user_by_email, issue_token
    email = "engineer-ci@example.com"
    if get_user_by_email(email) is None:
        create_user(email, "Engineer-test-password-2026!", "CI Engineer", "Engineer")
    engineer = get_user_by_email(email)
    engineer_client = TestClient(app)
    engineer_client.headers.update({"Authorization": "Bearer " + issue_token(engineer)[0]})
    assert engineer_client.get("/api/auth/users").status_code == 403


def test_public_signup_creates_signin_ready_email_password_account(monkeypatch):
    import app.auth as auth
    from uuid import uuid4

    # Public signup intentionally does not depend on Brevo or an email-verification
    # round trip. Use a unique address so repeated CI runs are isolated.
    email = f"signup-{uuid4().hex}@example.com"
    sent = []
    monkeypatch.setattr(auth, "_send_email", lambda *args, **kwargs: sent.append(args))

    response = TestClient(app).post("/api/auth/register", json={
        "email": email, "full_name": "Signup Flow", "password": "Signup-test-password-2026!"
    })
    assert response.status_code == 201
    assert response.json()["message"] == "Account created successfully. You can now sign in."
    assert sent == []

    login = TestClient(app).post("/api/auth/login", json={
        "email": email, "password": "Signup-test-password-2026!"
    })
    assert login.status_code == 200
    assert login.json()["access_token"]


def test_forgot_password_sends_single_use_reset_link(monkeypatch):
    import app.auth as auth
    sent = {}
    monkeypatch.setattr(auth, "_send_email", lambda to, subject, text, html: sent.update(text=text))
    email = "password-reset@example.com"
    if auth.get_user_by_email(email) is None:
        auth.create_user(email, "Original-test-password-2026!", "Password Reset", "Operator")
    response = TestClient(app).post("/api/auth/forgot-password", json={"email": email})
    assert response.status_code == 200
    token = sent["text"].split("Reset password: ", 1)[1].split()[0].split("reset_token=", 1)[1]
    reset = TestClient(app).post("/api/auth/reset-password", params={"token": token},
        json={"password": "Changed-test-password-2026!"})
    assert reset.status_code == 200
    assert TestClient(app).post("/api/auth/login", json={"email": email, "password": "Changed-test-password-2026!"}).status_code == 200
    assert TestClient(app).post("/api/auth/reset-password", params={"token": token},
        json={"password": "Another-test-password-2026!"}).status_code == 400


def test_oauth_identity_is_verified_linked_and_defaults_to_operator():
    import app.auth as auth
    email = "oauth-link-ci@example.com"
    first = auth._oauth_user("google", "google-subject-ci-001", email, "OAuth Link CI")
    second = auth._oauth_user("google", "google-subject-ci-001", email, "OAuth Link CI")
    github = auth._oauth_user("github", "github-subject-ci-001", email, "OAuth Link CI")
    assert first["id"] == second["id"] == github["id"]
    assert first["role"] == "Operator"
    assert first["email_verified"] == 1


def test_oauth_start_requires_provider_credentials(monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)
    response = TestClient(app).get("/api/auth/oauth/google", follow_redirects=False)
    assert response.status_code == 503


def test_oauth_callback_rejects_invalid_state():
    response = TestClient(app).get(
        "/api/auth/oauth/google/callback?code=fake-code&state=invalid",
        follow_redirects=False)
    assert response.status_code == 303
    assert "oauth_error=" in response.headers["location"]


def test_self_service_profile_update():
    email = f"profile-{uuid.uuid4().hex}@example.com"
    user = create_user(email, "Profile-test-password-2027!", "Profile Test", "Operator")
    own_client = TestClient(app)
    own_client.headers.update({"Authorization": "Bearer " + issue_token(user)[0]})
    response = own_client.patch("/api/auth/me", json={"full_name": "Updated Profile"})
    assert response.status_code == 200
    assert response.json()["full_name"] == "Updated Profile"


def test_self_service_password_change_invalidates_old_session():
    email = f"security-{uuid.uuid4().hex}@example.com"
    user = create_user(email, "Initial-test-password-2027!", "Security Test", "Operator")
    own_client = TestClient(app)
    own_client.headers.update({"Authorization": "Bearer " + issue_token(user)[0]})

    changed = own_client.post("/api/auth/change-password", json={
        "current_password": "Initial-test-password-2027!",
        "new_password": "Replacement-test-password-2027!"
    })
    assert changed.status_code == 200
    assert own_client.get("/api/auth/me").status_code == 401

    login = own_client.post("/api/auth/login", json={
        "email": email,
        "password": "Replacement-test-password-2027!"
    })
    assert login.status_code == 200


def test_brevo_sender_does_not_fall_back_to_gmail(monkeypatch):
    from app import auth

    calls = []
    class FakeResponse:
        def raise_for_status(self):
            return None

    class FakeClient:
        def __init__(self, timeout):
            assert timeout == 20.0
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def post(self, url, headers, json):
            calls.append((url, headers, json))
            return FakeResponse()

    monkeypatch.setenv("BREVO_API_KEY", "test-brevo-key")
    monkeypatch.setenv("BREVO_SENDER_EMAIL", "verified@example.com")
    monkeypatch.setenv("BREVO_SENDER_NAME", "PRAVAHA NEXUS")
    monkeypatch.setattr(auth.httpx, "Client", FakeClient)

    auth._send_email("recipient@example.com", "Reset password", "text", "<p>html</p>")

    assert len(calls) == 1
    assert calls[0][0] == "https://api.brevo.com/v3/smtp/email"
    assert calls[0][1]["api-key"] == "test-brevo-key"
    assert calls[0][2]["to"] == [{"email": "recipient@example.com"}]



def test_background_upload_job_can_be_polled_to_completion():
    csv_data = demo_data(1).to_csv(index=False).encode("utf-8")
    queued = client.post("/api/data/upload", files={
        "file": ("queued-factory.csv", csv_data, "text/csv")
    })
    assert queued.status_code == 202
    job_id = queued.json()["job_id"]
    assert client.get(f"/api/jobs/{job_id}").json()["status"] == "queued"
    assert process_next_job() is True
    finished = client.get(f"/api/jobs/{job_id}").json()
    assert finished["status"] == "completed"
    assert finished["rows"] == len(demo_data(1))


def test_unknown_background_job_returns_404():
    assert client.get("/api/jobs/missing-job").status_code == 404


def test_sql_rollups_match_upload_readings():
    from app.uploaded_store import replace_dataset
    from app.analytics_store import aggregate_overview
    frame = demo_data(2)
    replace_dataset(frame)
    result = aggregate_overview("factory_uploaded_readings", 90)
    assert result["rows"] == len(frame)
    assert abs(result["kpis"]["electricity_kwh"] - round(frame["electricity_kwh"].sum(), 1)) < 0.2
    assert len(result["machine_summary"]) == frame["machine"].nunique()
    assert result["hourly"]
