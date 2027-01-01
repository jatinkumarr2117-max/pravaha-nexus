"""Daily GitHub Actions entry point for PRAVAHA synthetic factory data."""
from datetime import datetime, timezone
from app.demo_store import ensure_seed, status

if __name__ == "__main__":
    inserted = ensure_seed(days=90, today=datetime.now(timezone.utc).date())
    print({"job":"pravaha-daily-synthetic-data","inserted_rows":inserted,"dataset":status(),"status":"success"})
