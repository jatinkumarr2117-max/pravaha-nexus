# PRAVAHA NEXUS identity and access

## First-time administrator setup

The first administrator is bootstrapped once from the backend folder because no administrator exists to authorize the initial account:

```powershell
cd "C:\Users\JATIN KUMAR\pravaha-nexus-git\backend"
..\.venv\Scripts\python.exe -m app.create_admin
```

After that, people can create Operator accounts from the public **Create an account** screen. Self-service signup never accepts a role from the browser. New accounts are assigned Operator and cannot sign in until they verify their email. Admins can later assign Engineer or Admin roles from User access.

## Google and GitHub social sign-in

Social sign-in is available alongside email/password login. OAuth client secrets stay on the FastAPI backend; never add them to Vite variables or commit them.

### Google OAuth
1. Open Google Cloud Console and create or select a project.
2. Configure the OAuth consent screen and add test users while the app is in testing.
3. Create an OAuth Client ID with application type **Web application**.
4. Add this Authorized redirect URI exactly: `http://127.0.0.1:8000/api/auth/oauth/google/callback`.
5. Put the Client ID in `GOOGLE_CLIENT_ID` and Client Secret in `GOOGLE_CLIENT_SECRET` in `backend/.env`.

### GitHub OAuth
1. Open GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Set Homepage URL to `http://localhost:5173`.
3. Set Authorization callback URL exactly to `http://127.0.0.1:8000/api/auth/oauth/github/callback`.
4. Put the Client ID in `GITHUB_CLIENT_ID` and generated Client Secret in `GITHUB_CLIENT_SECRET` in `backend/.env`.

For deployment, register the exact HTTPS callback URLs with both providers and set `OAUTH_REDIRECT_BASE_URL` to the public backend origin. Provider configuration is required before the corresponding button can complete sign-in.

OAuth uses a short-lived HttpOnly, SameSite=Lax state cookie and validates the returned state before exchanging the one-time authorization code server-side. Google email verification is required; GitHub must return a verified email. Verified matching email addresses are linked to the same local account. New social accounts receive the Operator role; provider profile data cannot grant Admin or Engineer privileges. OAuth-only accounts receive a random local password hash and can use password recovery after their email is verified.

## Gmail delivery setup (verification and password recovery)

1. Use a dedicated Gmail mailbox for PRAVAHA NEXUS.
2. Enable 2-Step Verification on that Google account.
3. Visit your Google Account → Security → 2-Step Verification → App passwords and generate a mail app password. Google may hide App passwords for some managed or protected accounts. Do not use your normal Gmail account password.
4. Copy `backend/.env.example` to `backend/.env` and set:
   - `SMTP_HOST=smtp.gmail.com`
   - `SMTP_PORT=587`
   - `SMTP_USER=your Gmail address`
   - `SMTP_APP_PASSWORD=the 16-character Google App Password`
   - `SMTP_FROM=your Gmail address`
   - `FRONTEND_URL=http://localhost:5173` for local development.
5. Restart FastAPI after editing the environment file.

Never commit `backend/.env`, share the App Password or OAuth client secrets in chat, or place them in frontend variables. Gmail sends responsive branded HTML and plain-text fallback messages. Verification links expire after 24 hours; password-reset links expire after 30 minutes and are single-use. Password reset increments the session version and invalidates existing sessions.

If Gmail is not configured or rejects the credentials, registration cannot complete and the interface displays a delivery error. Configure SMTP before inviting people to sign up.

## Account security

- Passwords are stored as PBKDF2-SHA256 hashes, never plaintext; minimum length is 12 characters.
- Public signup always creates an unverified Operator account.
- Admin-created accounts remain verified and role-assigned by an administrator.
- Forgot-password responses do not reveal whether an email address is registered.
- Session duration is 8 hours, or 30 days when the user selects Keep me signed in.
- Account suspension, role changes and password resets revoke existing sessions.
- Admins can create staff accounts, change roles, suspend/reactivate accounts and reset staff passwords.
- The system must always retain at least one active Admin.

## Local startup

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --app-dir backend --port 8000
```

Start the frontend from `frontend` with `npm.cmd run dev`.

The local auth database and signing key are stored in `backend/.data/` and ignored by Git. Back up this directory if you need to preserve local accounts. Do not commit it.

## Production hardening

Set a stable `PRAVAHA_SECRET_KEY` (at least 32 characters) using the deployment platform's secret manager. Use persistent protected storage, HTTPS, trusted CORS origins, rate limiting on authentication endpoints, MFA or a managed identity provider, monitoring, and a security review before real industrial deployment. This is a hackathon-grade foundation, not production-certified identity infrastructure.
