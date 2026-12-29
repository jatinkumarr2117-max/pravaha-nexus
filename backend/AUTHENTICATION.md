# PRAVAHA NEXUS authentication setup

## First-time local setup

The login screen has no public registration. Create the first workspace administrator from the backend folder:

```powershell
cd "C:\Users\JATIN KUMAR\pravaha-nexus-git\backend"
..\.venv\Scripts\python.exe -m app.create_admin
```

Enter the administrator email, display name and a password of at least 12 characters when prompted. Passwords are stored as PBKDF2-SHA256 hashes; plaintext passwords are never stored.

Start the API from the repository root as usual:

```powershell
cd "C:\Users\JATIN KUMAR\pravaha-nexus-git"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --app-dir backend --port 8000
```

The local auth database and signing key are created in `backend/.data/` and are ignored by Git. Back up this directory if you need to preserve local accounts across machine migrations. Do not commit it.

## Account management

Sign in as the first Admin, open **User access**, and create Engineer, Operator or additional Admin accounts. There is no public sign-up endpoint. Admins can suspend/reactivate accounts and reset passwords. The server determines the user's role; the browser cannot select or elevate it.

Passwords must be at least 12 characters. Normal sessions expire after 8 hours. “Keep me signed in” creates a 30-day signed bearer token. Signing out removes the browser token. Inactive accounts are rejected by the API.

## Production deployment

Set `PRAVAHA_SECRET_KEY` to a stable random secret of at least 32 characters using the deployment platform's secret manager. Keep the secret stable across restarts and replicas. Use persistent storage for `PRAVAHA_AUTH_DB` / `PRAVAHA_DATA_DIR`, restrict filesystem permissions, use HTTPS, configure trusted CORS origins, and back up the SQLite database. Do not use the development-generated local key/database for a multi-instance production deployment.

This authentication layer protects API routes with signed, expiring bearer sessions and role-checked account-management endpoints. It is a hackathon-grade foundation, not a substitute for a security review, rate limiting, centralized identity provider, MFA, or operational hardening before real industrial deployment.
