from __future__ import annotations
import base64, hashlib, hmac, json, os, secrets, time, smtplib, ssl, threading
from datetime import datetime, timezone
from email.message import EmailMessage
from contextlib import contextmanager
from pathlib import Path
from dotenv import load_dotenv
from typing import Any
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse
import httpx
from urllib.parse import urlencode, quote
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
DATA_DIR = Path(os.getenv("PRAVAHA_DATA_DIR", Path(__file__).resolve().parent.parent / ".data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = Path(os.getenv("PRAVAHA_AUTH_DB", DATA_DIR / "users.sqlite3"))
SECRET_PATH = DATA_DIR / "session.key"

def _load_secret() -> bytes:
    configured = os.getenv("PRAVAHA_SECRET_KEY")
    if configured:
        if len(configured) < 32:
            raise RuntimeError("PRAVAHA_SECRET_KEY must contain at least 32 characters.")
        return configured.encode()
    if not SECRET_PATH.exists():
        fd = os.open(SECRET_PATH, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(secrets.token_bytes(48))
    return SECRET_PATH.read_bytes()

SECRET_KEY = _load_secret()
PBKDF2_ROUNDS = 600_000
ROLES = {"Admin", "Engineer", "Operator"}
router = APIRouter(prefix="/api/auth", tags=["authentication"])

_AUTH_DB_INITIALIZED = False
_AUTH_INIT_LOCK = threading.Lock()

from .database import session as _database_session, USE_POSTGRES, integrity_error_types

@contextmanager
def _connect():
    with _database_session() as db:
        yield db

def init_auth_db():
    global _AUTH_DB_INITIALIZED
    if _AUTH_DB_INITIALIZED:
        return
    with _AUTH_INIT_LOCK:
        if _AUTH_DB_INITIALIZED:
            return
        with _connect() as db:
            if USE_POSTGRES:
                db.execute("""CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
                    full_name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('Admin','Engineer','Operator')),
                    password_hash TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_login TEXT,
                    session_version INTEGER NOT NULL DEFAULT 0, email_verified INTEGER NOT NULL DEFAULT 1,
                    verification_token_hash TEXT, verification_expires DOUBLE PRECISION,
                    reset_token_hash TEXT, reset_expires DOUBLE PRECISION)""")
                columns = {row["column_name"] for row in db.execute(
                    "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='users'").fetchall()}
            else:
                db.execute("""CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    full_name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('Admin','Engineer','Operator')),
                    password_hash TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_login TEXT,
                    session_version INTEGER NOT NULL DEFAULT 0, email_verified INTEGER NOT NULL DEFAULT 1,
                    verification_token_hash TEXT, verification_expires REAL,
                    reset_token_hash TEXT, reset_expires REAL)""")
                columns = {row["name"] for row in db.execute("PRAGMA table_info(users)").fetchall()}
            migrations = {"session_version":"INTEGER NOT NULL DEFAULT 0","email_verified":"INTEGER NOT NULL DEFAULT 1",
                "verification_token_hash":"TEXT","verification_expires":"DOUBLE PRECISION" if USE_POSTGRES else "REAL",
                "reset_token_hash":"TEXT","reset_expires":"DOUBLE PRECISION" if USE_POSTGRES else "REAL"}
            for name, definition in migrations.items():
                if name not in columns:
                    db.execute(f"ALTER TABLE users ADD COLUMN {name} {definition}")
            db.execute("""CREATE TABLE IF NOT EXISTS oauth_accounts (
                provider TEXT NOT NULL CHECK(provider IN ('google','github')),
                provider_user_id TEXT NOT NULL,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL,
                PRIMARY KEY(provider, provider_user_id),
                UNIQUE(provider, user_id))""")

        _AUTH_DB_INITIALIZED = True
def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ROUNDS)
    parts = ["pbkdf2_sha256", str(PBKDF2_ROUNDS),
             base64.urlsafe_b64encode(salt).decode(),
             base64.urlsafe_b64encode(digest).decode()]
    return "$".join(parts)

def _verify_password(password: str, encoded: str) -> bool:
    try:
        algorithm, rounds, salt_text, digest_text = encoded.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        salt = base64.urlsafe_b64decode(salt_text)
        expected = base64.urlsafe_b64decode(digest_text)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, int(rounds))
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False

def _public(row):
    return {key: row[key] for key in ("id","email","full_name","role","created_at","last_login")} | {"is_active": bool(row["is_active"])}

def get_user_by_email(email: str):
    init_auth_db()
    with _connect() as db:
        row = db.execute("SELECT * FROM users WHERE email=?", (email.strip().lower(),)).fetchone()
    return dict(row) if row else None

def get_user_by_id(user_id: str):
    init_auth_db()
    with _connect() as db:
        row = db.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return dict(row) if row else None

def create_user(email: str, password: str, full_name: str, role: str, email_verified: bool = True):
    init_auth_db()
    email = email.strip().lower()
    if not email or "@" not in email:
        raise ValueError("Enter a valid email address.")
    if len(password) < 12:
        raise ValueError("Passwords must contain at least 12 characters.")
    if role not in ROLES:
        raise ValueError("Role must be Admin, Engineer, or Operator.")
    now = datetime.now(timezone.utc).isoformat()
    user = {"id":secrets.token_urlsafe(18), "email":email,
            "full_name":full_name.strip() or email.split("@")[0], "role":role,
            "password_hash":_hash_password(password), "is_active":1,
            "created_at":now, "updated_at":now, "last_login":None, "session_version":0,
            "email_verified": int(email_verified)}
    try:
        with _connect() as db:
            db.execute("""INSERT INTO users
                (id,email,full_name,role,password_hash,is_active,created_at,updated_at,last_login,email_verified)
                VALUES (:id,:email,:full_name,:role,:password_hash,:is_active,:created_at,:updated_at,:last_login,:email_verified)""", user)
    except integrity_error_types() as exc:
        raise ValueError("An account with this email already exists.") from exc
    return _public(user)

def authenticate(email: str, password: str):
    user = get_user_by_email(email)
    if not user or not user["is_active"] or not _verify_password(password, user["password_hash"]):
        return None
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as db:
        db.execute("UPDATE users SET last_login=?,updated_at=? WHERE id=?", (now,now,user["id"]))
    user["last_login"] = now
    return user

def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

def issue_token(user, remember_me=False):
    now = int(time.time())
    lifetime = 30*86400 if remember_me else 8*3600
    header = _b64(json.dumps({"alg":"HS256","typ":"JWT"},separators=(",",":")).encode())
    payload = _b64(json.dumps({"sub":user["id"],"email":user["email"],"role":user["role"],
        "name":user["full_name"],"iat":now,"exp":now+lifetime,"ver":user.get("session_version",0),"jti":secrets.token_urlsafe(12)},
        separators=(",",":")).encode())
    signing = (header+"."+payload).encode()
    signature = _b64(hmac.new(SECRET_KEY,signing,hashlib.sha256).digest())
    return header+"."+payload+"."+signature, lifetime

def decode_token(token: str):
    try:
        header,payload,signature = token.split(".")
        signing = (header+"."+payload).encode()
        expected = _b64(hmac.new(SECRET_KEY,signing,hashlib.sha256).digest())
        if not hmac.compare_digest(signature,expected):
            return None
        claims = json.loads(base64.urlsafe_b64decode(payload+"="*(-len(payload)%4)))
        return claims if int(claims.get("exp",0)) > int(time.time()) and claims.get("sub") else None
    except (ValueError,TypeError,json.JSONDecodeError):
        return None

class AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if request.method == "OPTIONS" or not path.startswith("/api/") or path in {"/api/health","/api/auth/login","/api/auth/register","/api/auth/verify-email","/api/auth/forgot-password","/api/auth/reset-password","/api/auth/bootstrap-admin"} or path.startswith("/api/auth/oauth/"):
            return await call_next(request)
        scheme,_,token = request.headers.get("Authorization","").partition(" ")
        claims = decode_token(token) if scheme.lower()=="bearer" and token else None
        user = get_user_by_id(claims["sub"]) if claims else None
        if not user or not user["is_active"] or int(claims.get("ver", -1)) != int(user.get("session_version", 0)):
            return JSONResponse({"detail":"Authentication required. Please sign in again."},status_code=401)
        request.state.user = _public(user)
        return await call_next(request)

class LoginBody(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1,max_length=256)
    remember_me: bool = False
class CreateUserBody(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2,max_length=100)
    role: str
    password: str = Field(min_length=12,max_length=256)
class UpdateUserBody(BaseModel):
    is_active: bool | None = None
    role: str | None = None
    full_name: str | None = Field(default=None,min_length=2,max_length=100)
class ProfileUpdateBody(BaseModel):
    full_name: str = Field(min_length=2,max_length=100)
class ChangePasswordBody(BaseModel):
    current_password: str = Field(min_length=1,max_length=256)
    new_password: str = Field(min_length=12,max_length=256)
class ResetPasswordBody(BaseModel):
    password: str = Field(min_length=12,max_length=256)
class EmailBody(BaseModel):
    email: EmailStr
class SignupBody(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2,max_length=100)
    password: str = Field(min_length=12,max_length=256)
class TokenBody(BaseModel):
    token: str = Field(min_length=20,max_length=256)
class BootstrapAdminBody(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2,max_length=100)
    password: str = Field(min_length=12,max_length=256)

def _admin(request: Request):
    user = getattr(request.state,"user",None)
    if not user or user["role"]!="Admin":
        raise HTTPException(403,"Administrator access is required.")
    return user

@router.post("/login")
def login(body: LoginBody):
    user = authenticate(str(body.email),body.password)
    if not user:
        raise HTTPException(401,"Email or password is incorrect.")
    token,lifetime = issue_token(user,body.remember_me)
    return {"access_token":token,"token_type":"bearer","expires_in":lifetime,"user":_public(user)}

@router.post("/bootstrap-admin", status_code=201)
def bootstrap_admin(body: BootstrapAdminBody, request: Request):
    """One-time first-admin setup, protected by a Render-generated secret."""
    expected = os.getenv("INITIAL_ADMIN_SETUP_TOKEN", "").strip()
    supplied = request.headers.get("X-Setup-Token", "")
    if not expected or not supplied or not hmac.compare_digest(expected, supplied):
        raise HTTPException(404, "Setup endpoint is unavailable.")
    init_auth_db()
    with _connect() as db:
        active_admins = db.execute("SELECT COUNT(*) FROM users WHERE role='Admin'").fetchone()[0]
    if active_admins:
        raise HTTPException(409, "An active administrator already exists. Bootstrap is permanently closed.")
    try:
        user = create_user(str(body.email), body.password, body.full_name, "Admin", email_verified=True)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"message": "Initial administrator created. Sign in through the application.", "user": user}

@router.get("/me")
def me(request: Request):
    return request.state.user

@router.patch("/me")
def update_me(body: ProfileUpdateBody, request: Request):
    user_id = request.state.user["id"]
    full_name = body.full_name.strip()
    if len(full_name) < 2:
        raise HTTPException(422, "Enter a name with at least two characters.")
    with _connect() as db:
        db.execute(
            "UPDATE users SET full_name=?,updated_at=? WHERE id=?",
            (full_name, datetime.now(timezone.utc).isoformat(), user_id)
        )
    return _public(get_user_by_id(user_id))

@router.post("/change-password")
def change_password(body: ChangePasswordBody, request: Request):
    user = get_user_by_id(request.state.user["id"])
    if not user or not _verify_password(body.current_password, user["password_hash"]):
        raise HTTPException(400, "Your current password is incorrect.")
    if hmac.compare_digest(body.current_password, body.new_password):
        raise HTTPException(400, "Choose a new password different from your current password.")
    with _connect() as db:
        db.execute(
            "UPDATE users SET password_hash=?,session_version=session_version+1,updated_at=? WHERE id=?",
            (_hash_password(body.new_password), datetime.now(timezone.utc).isoformat(), user["id"])
        )
    return {"message": "Password changed. All existing sessions have been invalidated."}

@router.get("/users")
def list_users(request: Request):
    _admin(request)
    init_auth_db()
    with _connect() as db:
        rows = db.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
    return {"items":[_public(row) for row in rows]}

@router.post("/users",status_code=201)
def add_user(body: CreateUserBody,request: Request):
    _admin(request)
    try:
        return create_user(str(body.email),body.password,body.full_name,body.role)
    except ValueError as exc:
        raise HTTPException(400,str(exc)) from exc

@router.patch("/users/{user_id}")
def update_user(user_id: str,body: UpdateUserBody,request: Request):
    actor = _admin(request)
    target = get_user_by_id(user_id)
    if not target:
        raise HTTPException(404,"User not found.")
    if user_id==actor["id"] and body.is_active is False:
        raise HTTPException(400,"You cannot deactivate your own administrator account.")
    if body.role is not None and body.role not in ROLES:
        raise HTTPException(400,"Role must be Admin, Engineer, or Operator.")
    changes = {}
    if body.is_active is not None: changes["is_active"] = int(body.is_active)
    if body.role is not None: changes["role"] = body.role
    if body.full_name is not None: changes["full_name"] = body.full_name.strip()
    if not changes: return _public(target)
    if target["role"]=="Admin" and (changes.get("is_active")==0 or changes.get("role") not in (None,"Admin")):
        with _connect() as db:
            count = db.execute("SELECT COUNT(*) FROM users WHERE role='Admin' AND is_active=1").fetchone()[0]
        if count<=1: raise HTTPException(400,"The workspace must retain at least one active administrator.")
    assignments = ", ".join(key+"=?" for key in changes)
    values = list(changes.values())+[datetime.now(timezone.utc).isoformat(),user_id]
    with _connect() as db:
        db.execute("UPDATE users SET "+assignments+",session_version=session_version+1,updated_at=? WHERE id=?",values)
    return _public(get_user_by_id(user_id))

@router.post("/users/{user_id}/reset-password")
def reset_user_password(user_id: str,body: ResetPasswordBody,request: Request):
    _admin(request)
    if not get_user_by_id(user_id): raise HTTPException(404,"User not found.")
    with _connect() as db:
        db.execute("UPDATE users SET password_hash=?,session_version=session_version+1,updated_at=? WHERE id=?",
            (_hash_password(body.password),datetime.now(timezone.utc).isoformat(),user_id))
    return {"message":"Password reset successfully. The user must sign in again."}


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()

def _send_email(to_email: str, subject: str, text_body: str, html_body: str):
    api_key = os.getenv("BREVO_API_KEY", "").strip()
    sender_email = os.getenv("BREVO_SENDER_EMAIL", "").strip()
    sender_name = os.getenv("BREVO_SENDER_NAME", "PRAVAHA NEXUS").strip()
    if not api_key or not sender_email:
        raise HTTPException(503, "Brevo email service is not configured by the administrator.")

    payload = {
        "sender": {"name": sender_name, "email": sender_email},
        "to": [{"email": to_email}],
        "subject": subject,
        "textContent": text_body,
        "htmlContent": html_body,
    }
    try:
        with httpx.Client(timeout=20.0) as client:
            response = client.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": api_key, "accept": "application/json", "content-type": "application/json"},
                json=payload,
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        # Keep the API key and provider response body out of client-facing errors.
        raise HTTPException(502, "Brevo rejected the email request. Check the verified sender and API configuration.") from exc
    except httpx.RequestError as exc:
        raise HTTPException(502, "Could not connect to the Brevo email service.") from exc

def _email_link(parameter: str, token: str) -> str:
    return os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/") + "/?" + parameter + "=" + token

def _email_template(title: str, intro: str, link: str, action: str, expiry: str):
    html = ("<html><body style='margin:0;background:#07130f;padding:36px;font-family:Arial;color:#e9f6ef'>"
        "<table width='560' align='center' style='max-width:560px;background:#10231b;border:1px solid #285440;border-radius:18px;padding:36px'><tr><td>"
        "<div style='font-size:12px;letter-spacing:3px;color:#76e7b8;font-weight:bold'>PRAVAHA NEXUS</div><h1>" + title +
        "</h1><p style='color:#b4c9bd;line-height:1.7'>" + intro + "</p><p style='margin:30px 0'><a href='" + link +
        "' style='background:#75e8b7;color:#082219;text-decoration:none;padding:14px 22px;border-radius:9px;font-weight:bold'>" +
        action + "</a></p><p style='font-size:12px;color:#9ab3a5'>This link expires in " + expiry +
        ". If you did not request this, ignore this email.</p><hr style='border:0;border-top:1px solid #284738;margin:28px 0'>"
        "<p style='font-size:10px;letter-spacing:1px;color:#7e9b8a'>INDUSTRIAL RESOURCE INTELLIGENCE · SECURE IDENTITY</p></td></tr></table></body></html>")
    return title + "\n\n" + intro + "\n\n" + action + ": " + link + "\n\nExpires in " + expiry, html

@router.post("/register", status_code=201)
def register(body: SignupBody):
    """Create a local email/password account without requiring an email-provider integration."""
    try:
        user = create_user(str(body.email), body.password, body.full_name, "Operator", email_verified=True)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"message": "Account created successfully. You can now sign in.", "user": user}
@router.post("/verify-email")
def verify_email(body: TokenBody):
    with _connect() as db:
        row = db.execute("SELECT id FROM users WHERE verification_token_hash=? AND verification_expires>?",
                         (_token_hash(body.token), time.time())).fetchone()
        if not row:
            raise HTTPException(400, "Verification link is invalid or expired.")
        db.execute("UPDATE users SET email_verified=1,verification_token_hash=NULL,verification_expires=NULL,updated_at=? WHERE id=?",
                   (datetime.now(timezone.utc).isoformat(), row["id"]))
    return {"message": "Email verified. You can now sign in."}

@router.post("/forgot-password")
def forgot_password(body: EmailBody):
    user = get_user_by_email(str(body.email))
    if user and user["is_active"] and bool(user.get("email_verified", 1)):
        token = secrets.token_urlsafe(32)
        with _connect() as db:
            db.execute("UPDATE users SET reset_token_hash=?,reset_expires=? WHERE id=?",
                       (_token_hash(token), time.time() + 1800, user["id"]))
        text_body, html_body = _email_template("Reset your password", "We received a request to reset your PRAVAHA NEXUS password.",
            _email_link("reset_token", token), "Reset password", "30 minutes")
        _send_email(user["email"], "Reset your PRAVAHA NEXUS password", text_body, html_body)
    return {"message": "If an active account exists for that email, a password-reset link has been sent."}

@router.post("/reset-password")
def reset_password(body: ResetPasswordBody, token: str):
    with _connect() as db:
        row = db.execute("SELECT id FROM users WHERE reset_token_hash=? AND reset_expires>?",
                         (_token_hash(token), time.time())).fetchone()
        if not row:
            raise HTTPException(400, "Password-reset link is invalid or expired.")
        db.execute("UPDATE users SET password_hash=?,reset_token_hash=NULL,reset_expires=NULL,session_version=session_version+1,updated_at=? WHERE id=?",
                   (_hash_password(body.password), datetime.now(timezone.utc).isoformat(), row["id"]))
    return {"message": "Password updated. Sign in with your new password."}


OAUTH_PROVIDERS = {
    "google": {
        "client_id_env": "GOOGLE_CLIENT_ID",
        "client_secret_env": "GOOGLE_CLIENT_SECRET",
        "authorize_url": "https://accounts.google.com/o/oauth2/v2/auth",
        "token_url": "https://oauth2.googleapis.com/token",
        "redirect_path": "/api/auth/oauth/google/callback",
    },
    "github": {
        "client_id_env": "GITHUB_CLIENT_ID",
        "client_secret_env": "GITHUB_CLIENT_SECRET",
        "authorize_url": "https://github.com/login/oauth/authorize",
        "token_url": "https://github.com/login/oauth/access_token",
        "redirect_path": "/api/auth/oauth/github/callback",
    },
}
OAUTH_STATE_COOKIE = "pravaha_oauth_state"

def _oauth_redirect_uri(provider: str, request: Request) -> str:
    configured = os.getenv("OAUTH_REDIRECT_BASE_URL", "").strip().rstrip("/")
    base = configured or f"{request.url.scheme}://{request.url.netloc}"
    return base + OAUTH_PROVIDERS[provider]["redirect_path"]

def _oauth_frontend_url(fragment: str) -> str:
    return os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/") + "/#" + fragment

def _oauth_user(provider: str, provider_user_id: str, email: str, full_name: str):
    """Resolve a verified provider identity and link it to one local account."""
    init_auth_db()
    email = email.strip().lower()
    if not email or not provider_user_id:
        raise HTTPException(400, "The identity provider did not return a usable verified email.")
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as db:
        linked = db.execute(
            "SELECT u.* FROM oauth_accounts a JOIN users u ON u.id=a.user_id WHERE a.provider=? AND a.provider_user_id=?",
            (provider, provider_user_id)).fetchone()
        if linked:
            user = dict(linked)
        else:
            existing = db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
            if existing:
                user = dict(existing)
                if not user["is_active"]:
                    raise HTTPException(403, "This PRAVAHA NEXUS account is suspended. Contact an administrator.")
                # Provider email was independently verified before this function is called.
                db.execute("UPDATE users SET email_verified=1,verification_token_hash=NULL,verification_expires=NULL,updated_at=? WHERE id=?",
                           (now, user["id"]))
            else:
                user_id = secrets.token_urlsafe(18)
                random_password = secrets.token_urlsafe(48)
                user = {"id": user_id, "email": email, "full_name": full_name.strip() or email.split("@")[0],
                        "role": "Operator", "password_hash": _hash_password(random_password),
                        "is_active": 1, "created_at": now, "updated_at": now, "last_login": None,
                        "session_version": 0, "email_verified": 1}
                db.execute("""INSERT INTO users
                    (id,email,full_name,role,password_hash,is_active,created_at,updated_at,last_login,session_version,email_verified)
                    VALUES (:id,:email,:full_name,:role,:password_hash,:is_active,:created_at,:updated_at,:last_login,:session_version,:email_verified)""", user)
            try:
                db.execute("INSERT INTO oauth_accounts(provider,provider_user_id,user_id,created_at) VALUES(?,?,?,?)",
                           (provider, provider_user_id, user["id"], now))
            except integrity_error_types():
                linked = db.execute(
                    "SELECT u.* FROM oauth_accounts a JOIN users u ON u.id=a.user_id WHERE a.provider=? AND a.provider_user_id=?",
                    (provider, provider_user_id)).fetchone()
                if not linked:
                    raise HTTPException(409, "This identity is already linked to another account.")
                user = dict(linked)
        if not user["is_active"]:
            raise HTTPException(403, "This PRAVAHA NEXUS account is suspended. Contact an administrator.")
        db.execute("UPDATE users SET last_login=?,updated_at=? WHERE id=?", (now, now, user["id"]))
        user["last_login"] = now
    return user

@router.get("/oauth/{provider}")
def oauth_start(provider: str, request: Request):
    if provider not in OAUTH_PROVIDERS:
        raise HTTPException(404, "Unsupported sign-in provider.")
    config = OAUTH_PROVIDERS[provider]
    client_id = os.getenv(config["client_id_env"], "").strip()
    client_secret = os.getenv(config["client_secret_env"], "").strip()
    if not client_id or not client_secret:
        raise HTTPException(503, f"{provider.title()} sign-in is not configured by the administrator yet.")
    state = secrets.token_urlsafe(32)
    params = {"client_id": client_id, "redirect_uri": _oauth_redirect_uri(provider, request),
              "response_type": "code", "scope": "openid email profile" if provider == "google" else "read:user user:email",
              "state": state}
    response = RedirectResponse(OAUTH_PROVIDERS[provider]["authorize_url"] + "?" + urlencode(params), status_code=302)
    response.set_cookie(OAUTH_STATE_COOKIE, state, max_age=600, httponly=True, secure=request.url.scheme == "https",
                        samesite="lax", path="/api/auth/oauth")
    return response

@router.get("/oauth/{provider}/callback")
def oauth_callback(provider: str, request: Request, code: str | None = None, state: str | None = None,
                   error: str | None = None):
    response_url = _oauth_frontend_url("oauth_error=" + quote("Social sign-in was cancelled or could not be completed."))
    try:
        if provider not in OAUTH_PROVIDERS:
            raise HTTPException(404, "Unsupported sign-in provider.")
        if error:
            raise HTTPException(400, "Social sign-in was cancelled at the provider.")
        cookie_state = request.cookies.get(OAUTH_STATE_COOKIE, "")
        if not code or not state or not cookie_state or not hmac.compare_digest(state, cookie_state):
            raise HTTPException(400, "OAuth state validation failed. Please try signing in again.")
        config = OAUTH_PROVIDERS[provider]
        client_id = os.getenv(config["client_id_env"], "").strip()
        client_secret = os.getenv(config["client_secret_env"], "").strip()
        if not client_id or not client_secret:
            raise HTTPException(503, "Social sign-in is not configured by the administrator.")
        redirect_uri = _oauth_redirect_uri(provider, request)
        with httpx.Client(timeout=15.0, follow_redirects=False) as client:
            token_response = client.post(config["token_url"], headers={"Accept": "application/json"}, data={
                "client_id": client_id, "client_secret": client_secret, "code": code,
                "redirect_uri": redirect_uri, "grant_type": "authorization_code"})
            token_response.raise_for_status()
            token_data = token_response.json()
            access_token = token_data.get("access_token")
            if not access_token:
                raise HTTPException(401, "The identity provider did not issue an access token.")
            headers = {"Authorization": "Bearer " + access_token, "Accept": "application/vnd.github+json"}
            if provider == "google":
                identity_response = client.get("https://openidconnect.googleapis.com/v1/userinfo",
                                               headers={"Authorization": "Bearer " + access_token})
                identity_response.raise_for_status()
                identity = identity_response.json()
                if identity.get("email_verified") is not True:
                    raise HTTPException(403, "Google must confirm your email address before sign-in.")
                provider_user_id = str(identity.get("sub", ""))
                email = str(identity.get("email", ""))
                full_name = str(identity.get("name") or identity.get("given_name") or "")
            else:
                identity_response = client.get("https://api.github.com/user", headers=headers)
                identity_response.raise_for_status()
                identity = identity_response.json()
                provider_user_id = str(identity.get("id", ""))
                full_name = str(identity.get("name") or identity.get("login") or "")
                email_response = client.get("https://api.github.com/user/emails", headers=headers)
                email_response.raise_for_status()
                verified_emails = [item for item in email_response.json()
                                   if item.get("verified") is True and item.get("primary") is True]
                if not verified_emails:
                    verified_emails = [item for item in email_response.json()
                                       if item.get("verified") is True]
                email = str(verified_emails[0].get("email", "")) if verified_emails else ""
                if not email:
                    raise HTTPException(403, "Add and verify an email address in GitHub before signing in.")
        user = _oauth_user(provider, provider_user_id, email, full_name)
        jwt_token, _ = issue_token(user, remember_me=False)
        response_url = _oauth_frontend_url("oauth_token=" + quote(jwt_token))
    except HTTPException as exc:
        response_url = _oauth_frontend_url("oauth_error=" + quote(str(exc.detail)))
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        response_url = _oauth_frontend_url("oauth_error=" + quote("The identity provider could not complete sign-in. Please retry."))
    response = RedirectResponse(response_url, status_code=303)
    response.delete_cookie(OAUTH_STATE_COOKIE, path="/api/auth/oauth", secure=request.url.scheme == "https",
                           httponly=True, samesite="lax")
    return response


init_auth_db()
