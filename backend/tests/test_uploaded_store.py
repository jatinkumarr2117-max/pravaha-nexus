from app.main import demo_data
from app.uploaded_store import load_frame, page_readings, replace_dataset


def test_uploaded_readings_are_normalized_indexed_and_paginated(tmp_path, monkeypatch):
    monkeypatch.setenv("PRAVAHA_AUTH_DB", str(tmp_path / "uploaded.sqlite3"))
    frame = demo_data(days=8)
    saved = replace_dataset(frame)
    assert saved["rows"] == len(frame)

    restored, version = load_frame(lookback_days=None)
    assert restored is not None
    assert len(restored) == len(frame)
    assert version == saved["updated_at"]

    first = page_readings(limit=125, offset=0)
    second = page_readings(limit=125, offset=125)
    assert first["total"] == len(frame)
    assert len(first["items"]) == 125
    assert len(second["items"]) == 125
    assert first["items"][0]["timestamp"] <= second["items"][0]["timestamp"]


def test_upload_replacement_is_atomic_and_does_not_append_old_rows(tmp_path, monkeypatch):
    monkeypatch.setenv("PRAVAHA_AUTH_DB", str(tmp_path / "replace.sqlite3"))
    first = demo_data(days=3)
    second = demo_data(days=1)
    replace_dataset(first)
    replace_dataset(second)

    page = page_readings(limit=5000)
    assert page["total"] == len(second)
    assert page["dataset"]["rows_count"] == len(second)
