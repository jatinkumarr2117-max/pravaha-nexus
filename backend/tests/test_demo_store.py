from datetime import date
from app.demo_store import COLUMNS, MACHINES, ensure_seed, load_frame, status

def test_daily_demo_store_seeds_and_advances_idempotently(tmp_path, monkeypatch):
    monkeypatch.setenv("PRAVAHA_AUTH_DB", str(tmp_path / "demo.sqlite3"))
    seeded = ensure_seed(days=2, today=date(2027, 1, 2))
    assert seeded == 2 * 24 * len(MACHINES)
    frame, version = load_frame()
    assert frame is not None
    assert list(frame.columns) == COLUMNS
    assert len(frame) == 2 * 24 * len(MACHINES)
    assert frame[["timestamp", "machine"]].duplicated().sum() == 0
    assert version

    # Re-running the same day's job must not duplicate readings.
    assert ensure_seed(days=2, today=date(2027, 1, 2)) == 0
    assert status()["rows"] == len(frame)

    # The next day adds one complete hourly batch per machine.
    assert ensure_seed(days=2, today=date(2027, 1, 3)) == 24 * len(MACHINES)
    assert status()["rows"] == 3 * 24 * len(MACHINES)


def test_dashboard_window_is_bounded_without_deleting_history(tmp_path, monkeypatch):
    from datetime import timedelta

    monkeypatch.setenv("PRAVAHA_AUTH_DB", str(tmp_path / "window.sqlite3"))
    today = date.today()
    seeded = ensure_seed(days=120, today=today)
    assert seeded == 120 * 24 * len(MACHINES)

    window, _ = load_frame(lookback_days=90)
    assert window is not None
    assert len(window) == 90 * 24 * len(MACHINES)
    # Old readings remain in persistent storage for future historical reporting.
    assert status()["rows"] == 120 * 24 * len(MACHINES)
