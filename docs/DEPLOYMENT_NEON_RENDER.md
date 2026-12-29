# PRAVAHA NEXUS — Neon + Render deployment

This branch contains the deployment configuration. The backend uses Neon PostgreSQL when `DATABASE_URL` is set and keeps SQLite for local development. Factory readings, user accounts, OAuth links, verification baselines and comparison history are stored in the configured database.

## 1. Prepare Neon

1. Create a Neon project.
2. Open the project's **Connect** dialog and select the database and role you want the app to use.
3. Copy the PostgreSQL connection string. Prefer Neon's pooled connection string for a web service.
4. Keep the connection string private. Do not put it in Git, screenshots, chat messages, or a committed `.env` file.

The app enforces TLS for PostgreSQL URLs if `sslmode` is not already present. Neon-provided connection strings normally include the required SSL option.

## 2. Create the Render Blueprint

1. Push/merge this branch only when you are ready to deploy. The branch is `deployment/neon-render`.
2. In Render, choose **New → Blueprint** and connect `jatinkumarr2117-max/pravaha-nexus`.
3. Select branch `deployment/neon-render` and the root `render.yaml`.
4. Review the two services: `pravaha-nexus-api` (FastAPI) and `pravaha-nexus-frontend` (static React/Vite).
5. When prompted for backend environment variables, enter:
   - `DATABASE_URL`: the Neon connection string copied in step 1.
   - `FRONTEND_URL`: `https://pravaha-nexus-frontend.onrender.com` as the initial expected frontend URL.
   - `CORS_ORIGINS`: the same frontend URL, without a trailing slash. If Render assigns a different public URL, correct both values in the API service's Environment page after creation.
   - `SMTP_USER`: the Gmail address used to send verification/reset emails.
   - `SMTP_APP_PASSWORD`: a Google App Password, not the normal Gmail password.
   - `SMTP_FROM`: the same verified sender address.
6. Render generates `PRAVAHA_SECRET_KEY` and `INITIAL_ADMIN_SETUP_TOKEN`. Do not replace or publish either secret.
7. Apply the Blueprint. Auto-deploy is intentionally disabled; trigger the first deploy from each service's Deploys page after checking its environment variables.

The frontend's `VITE_API_URL` is wired to the API service's `RENDER_EXTERNAL_URL` through the Blueprint. Vite embeds this value during the frontend build, so changing the API URL later requires a frontend redeploy.

## 3. Create the first administrator

The Neon database starts empty; your existing local SQLite administrator is not copied automatically. The deployment includes a one-time bootstrap endpoint, protected by Render's generated `INITIAL_ADMIN_SETUP_TOKEN`.

After the API service is live, open its Environment page and copy the value of `INITIAL_ADMIN_SETUP_TOKEN` privately. From PowerShell, replace the API URL with the actual API URL shown by Render, then run:

```powershell
$api = "https://pravaha-nexus-api.onrender.com"
$setupToken = Read-Host "Paste INITIAL_ADMIN_SETUP_TOKEN"
$email = Read-Host "Administrator email"
$name = Read-Host "Administrator full name"
$securePassword = Read-Host "Administrator password (12+ characters)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $body = @{ email = $email; full_name = $name; password = $plainPassword } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri "$api/api/auth/bootstrap-admin" -Headers @{ "X-Setup-Token" = $setupToken } -ContentType "application/json" -Body $body
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    Remove-Variable setupToken, securePassword, plainPassword, body -ErrorAction SilentlyContinue
}
```

Use HTTPS and do not share the setup token or administrator password. The endpoint permanently closes once an administrator account exists. After it succeeds, delete `INITIAL_ADMIN_SETUP_TOKEN` from the Render API service's environment and redeploy. Then sign in through the frontend.

## 4. Verify deployment

1. Open `https://<your-api-host>/api/health`. It should return `status: healthy` and `database: connected`.
2. Open the frontend URL and sign in with the new administrator account.
3. Load the 30-day demo dataset. It should remain available after an API restart because it is stored in Neon.
4. Capture a verification baseline, create a comparison, restart/redeploy the API, and confirm verification history remains.
5. Create a normal Operator account and test email verification and forgot-password delivery.

## 5. Important service limitations

- Render Free web services sleep after inactivity, may take about a minute to wake, and have ephemeral local filesystems. This deployment stores persistent application data in Neon rather than on Render's filesystem.
- Render Free web services cannot use dashboard shell/SSH and block outbound SMTP on ports 25, 465 and 587. Since the current email workflow uses Gmail SMTP on port 587, use a paid Render web-service plan for Gmail SMTP, or integrate an email provider with an HTTPS API before relying on signup verification and password resets on Free.
- Free Render plans are intended for testing/hobby use, not production. Review Render's current limits before a public launch.
- Google and GitHub OAuth code remains in the app, but provider credentials are intentionally not part of this first deployment. Configure those after both production URLs exist. Callback URLs will be:
  - `https://<your-api-host>/api/auth/oauth/google/callback`
  - `https://<your-api-host>/api/auth/oauth/github/callback`
  Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `OAUTH_REDIRECT_BASE_URL` in the Render API service only after creating the provider apps.

## Local development

Leave `DATABASE_URL` unset in `backend/.env` to use SQLite. Run the API from the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --app-dir backend --port 8000
```

Run the frontend in another terminal:

```powershell
cd frontend
npm.cmd run dev
```

Run backend tests from the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```
