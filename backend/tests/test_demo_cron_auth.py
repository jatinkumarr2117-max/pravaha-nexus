from fastapi.testclient import TestClient
from app.main import app

def test_daily_refresh_hook_is_token_protected_not_user_session_protected(monkeypatch):
    monkeypatch.setenv("PRAVAHA_DEMO_CRON_TOKEN", "test-only-token-that-is-at-least-32-chars")
    response = TestClient(app).post(
        "/api/demo/cron",
        headers={"X-PRAVAHA-Cron-Token": "incorrect-token"}
    )
    # 404 is the endpoint's intentional response for an invalid cron secret.
    # A 401 would mean the normal user-session middleware blocked GitHub Actions.
    assert response.status_code == 404
