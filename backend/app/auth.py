from __future__ import annotations
import base64, hashlib, hmac, json, os, secrets, sqlite3, time, smtplib, ssl
from datetime import datetime, timezone
from email.message import EmailMessage
from contextlib import contextmanager
from pathlib import Path
from dotenv import load_dotenv
from typing import Any
from fastapi import APIRouter, HTTPException, Request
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

@contextmanager
def _connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

def init_auth_db():
    with _connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            full_name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('Admin','Engineer','Operator')),
            password_hash TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_login TEXT, session_version INTEGER NOT NULL DEFAULT 0,
            email_verified INTEGER NOT NULL DEFAULT 1, verification_token_hash TEXT, verification_expires REAL,
            reset_token_hash TEXT, reset_expires REAL)""")
        columns = {row["name"] for row in db.execute("PRAGMA table_info(users)").fetchall()}
        migrations = {"session_version":"INTEGER NOT NULL DEFAULT 0","email_verified":"INTEGER NOT NULL DEFAULT 1",
            "verification_token_hash":"TEXT","verification_expires":"REAL","reset_token_hash":"TEXT","reset_expires":"REAL"}
        for name, definition in migrations.items():
            if name not in columns:
                db.execute(f"ALTER TABLE users ADD COLUMN {name} {definition}")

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
    except sqlite3.IntegrityError as exc:
        raise ValueError("An account with this email already exists.") from exc
    return _public(user)

def authenticate(email: str, password: str):
    user = get_user_by_email(email)
    if not user or not user["is_active"] or not _verify_password(password, user["password_hash"]):
        return None
    if not bool(user.get("email_verified", 1)):
        raise HTTPException(403, "Please verify your email address before signing in.")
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
        if request.method == "OPTIONS" or not path.startswith("/api/") or path in {"/api/health","/api/auth/login","/api/auth/register","/api/auth/verify-email","/api/auth/forgot-password","/api/auth/reset-password"}:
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

@router.get("/me")
def me(request: Request):
    return request.state.user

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
    username = os.getenv("SMTP_USER", "").strip()
    app_password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "")
    sender = os.getenv("SMTP_FROM", username).strip()
    if not username or not app_password or not sender:
        raise HTTPException(503, "Gmail SMTP is not configured by the administrator.")
    message = EmailMessage()
    message["Subject"], message["From"], message["To"] = subject, sender, to_email
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")
    try:
        with smtplib.SMTP(os.getenv("SMTP_HOST", "smtp.gmail.com"), int(os.getenv("SMTP_PORT", "587")), timeout=15) as server:
            server.ehlo()
            server.starttls(context=ssl.create_default_context())
            server.ehlo()
            server.login(username, app_password)
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise HTTPException(502, "Gmail could not deliver the email. Check SMTP settings and the Google App Password.") from exc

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
    try:
        user = create_user(str(body.email), body.password, body.full_name, "Operator", email_verified=False)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    token = secrets.token_urlsafe(32)
    with _connect() as db:
        db.execute("UPDATE users SET verification_token_hash=?,verification_expires=? WHERE id=?",
                   (_token_hash(token), time.time() + 86400, user["id"]))
    text_body, html_body = _email_template("Verify your email", "Welcome to PRAVAHA NEXUS. Confirm your email to activate your account.",
        _email_link("verify_token", token), "Verify email", "24 hours")
    try:
        _send_email(user["email"], "Verify your PRAVAHA NEXUS account", text_body, html_body)
    except Exception:
        with _connect() as db:
            db.execute("DELETE FROM users WHERE id=?", (user["id"],))
        raise
    return {"message": "Account created. Check your inbox for the verification link."}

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

init_auth_db()
