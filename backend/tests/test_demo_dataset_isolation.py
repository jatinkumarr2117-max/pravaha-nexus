from datetime import date
import app.main as main
from app.demo_store import append_day

def test_uploaded_dataset_remains_active_when_demo_store_has_newer_rows(tmp_path, monkeypatch):
    monkeypatch.setenv("PRAVAHA_AUTH_DB", str(tmp_path / "isolation.sqlite3"))
    previous = (main.DATA, main.DATA_SOURCE, main._OVERVIEW_CACHE, main._DEMO_CACHE_UPDATED_AT)
    try:
        uploaded = main.demo_data(1)
        main._persist_dataset(uploaded, "uploaded")
        append_day(date(2027, 1, 2))
        main.DATA = None
        main.DATA_SOURCE = "synthetic demo"
        main._OVERVIEW_CACHE = None
        main._DEMO_CACHE_UPDATED_AT = None

        result = main.overview()
        assert result["source"] == "uploaded"
        assert result["rows"] == len(uploaded)
    finally:
        main.DATA, main.DATA_SOURCE, main._OVERVIEW_CACHE, main._DEMO_CACHE_UPDATED_AT = previous
