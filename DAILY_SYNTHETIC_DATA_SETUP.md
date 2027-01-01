# PRAVAHA NEXUS — daily synthetic factory data

The demo data pipeline is deliberately isolated from uploaded factory datasets.

## What it does

- Seeds a 90-day history the first time it runs.
- Creates 864 hourly readings per day for 36 simulated machines across 10 departments.
- Adds repeatable test signals for idle electricity draw, water/fuel/energy spikes, thermal deviations and low-output/high-energy periods.
- Stores readings in the dedicated `factory_demo_readings` database table. It does not delete or replace `factory_dataset`.
- Keeps historical demo readings and inserts only missing timestamp/machine pairs.
- Refreshes the API's synthetic-data analytics cache after each daily run.

## Enable the scheduled workflow

The GitHub Actions workflow `.github/workflows/daily-demo-data.yml` runs every day at 07:00 Asia/Kolkata (01:30 UTC). You can also run it manually from **GitHub → Actions → PRAVAHA daily synthetic factory data → Run workflow**.

### 1. Add a secret to Render

In the Render dashboard, open the **pravaha-nexus-api** service → **Environment** and add:

- Key: `PRAVAHA_DEMO_CRON_TOKEN`
- Value: generate a random secret of at least 32 characters. Keep it private.

Save changes and wait for the API service to redeploy.

### 2. Add two GitHub Actions repository secrets

Open the repository → **Settings → Secrets and variables → Actions → New repository secret**.

Add:

- `PRAVAHA_API_BASE_URL` = `https://pravaha-nexus-api.onrender.com`
- `PRAVAHA_DEMO_CRON_TOKEN` = the exact same secret value configured in Render.

Do not commit the token to the repository or put it in frontend environment variables.

### 3. Initialize and verify

After both secrets are configured and the API redeploys, open **Actions**, select the daily workflow, and click **Run workflow**.

The first run seeds 90 days of history (77,760 readings). Each later daily run inserts 864 readings for the next missing UTC calendar day. If a scheduled run is missed, the next run catches up missing days.

The protected API status endpoint is:

`GET https://pravaha-nexus-api.onrender.com/api/demo/status`

It requires a signed-in PRAVAHA user. It reports row count, machine count, first/last reading timestamps and last update time.

To switch the dashboard to this demo dataset, sign in and call:

`POST https://pravaha-nexus-api.onrender.com/api/demo/activate`

This is an authenticated endpoint. Activating demo mode changes the dataset used by the current API worker; it does not delete uploaded data. Uploading a dataset continues to make that upload active.

## Schedule and data notes

- Daily schedule: 07:00 India Standard Time.
- Storage: the connected database (Neon in production), not a local CSV or ephemeral Render filesystem.
- The workflow is a GitHub Actions scheduled job; it does not create a billable Render Cron service.
- All generated readings are simulated test data, not measurements from a real factory.
