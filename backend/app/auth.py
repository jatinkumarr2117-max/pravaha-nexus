from __future__ import annotations
import base64, hashlib, hmac, json, os, secrets, sqlite3, time
from datetime import datetime, timezone
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from fastapi import APIRouter, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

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
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_login TEXT, session_version INTEGER NOT NULL DEFAULT 0)""")
        columns = {row["name"] for row in db.execute("PRAGMA table_info(users)").fetchall()}
        if "session_version" not in columns:
            db.execute("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0")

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

def create_user(email: str, password: str, full_name: str, role: str):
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
            "created_at":now, "updated_at":now, "last_login":None, "session_version":0}
    try:
        with _connect() as db:
            db.execute("""INSERT INTO users
                (id,email,full_name,role,password_hash,is_active,created_at,updated_at,last_login)
                VALUES (:id,:email,:full_name,:role,:password_hash,:is_active,:created_at,:updated_at,:last_login)""", user)
    except sqlite3.IntegrityError as exc:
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
        if request.method == "OPTIONS" or not path.startswith("/api/") or path in {"/api/health","/api/auth/login"}:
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

init_auth_db()
