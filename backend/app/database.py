"""Database compatibility layer: SQLite for local development, Neon PostgreSQL in production."""
from __future__ import annotations

import os
import re
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

_POOL = None
_POOL_LOCK = threading.Lock()


def _postgres_pool():
    """Create one bounded connection pool per API worker process."""
    global _POOL
    if _POOL is None:
        with _POOL_LOCK:
            if _POOL is None:
                try:
                    from psycopg_pool import ConnectionPool
                    from psycopg.rows import dict_row
                except ImportError as exc:
                    raise RuntimeError("PostgreSQL pooling requires psycopg_pool. Install backend requirements.") from exc
                conninfo = DATABASE_URL
                if conninfo.startswith(("postgres://", "postgresql://")) and "sslmode=" not in conninfo:
                    conninfo += ("&" if "?" in conninfo else "?") + "sslmode=require"
                pool = ConnectionPool(
                    conninfo=conninfo,
                    min_size=1,
                    max_size=5,
                    timeout=10,
                    kwargs={"connect_timeout": 10, "row_factory": dict_row},
                    open=False,
                )
                pool.open(wait=True)
                _POOL = pool
    return _POOL
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
USE_POSTGRES = bool(DATABASE_URL)
if os.getenv("RENDER", "").lower() == "true" and not USE_POSTGRES:
    raise RuntimeError("DATABASE_URL is required on Render. Configure the Neon PostgreSQL connection string before starting the API.")

class Row(dict):
    """Mapping row with SQLite-compatible integer indexing."""
    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)

class Cursor:
    def __init__(self, cursor):
        self._cursor = cursor
    def fetchone(self):
        row = self._cursor.fetchone()
        return Row(row) if row is not None and not isinstance(row, sqlite3.Row) else row
    def fetchall(self):
        rows = self._cursor.fetchall()
        return [Row(row) if not isinstance(row, sqlite3.Row) else row for row in rows]
    @property
    def rowcount(self):
        return self._cursor.rowcount

class Connection:
    def __init__(self, connection):
        self._connection = connection
    def execute(self, sql: str, params: Any = ()):
        if USE_POSTGRES:
            sql = re.sub(r":([A-Za-z_][A-Za-z0-9_]*)", r"%(\1)s", sql)
            sql = sql.replace("?", "%s")
        return Cursor(self._connection.execute(sql, params))
    def commit(self):
        self._connection.commit()
    def rollback(self):
        self._connection.rollback()
    def close(self):
        self._connection.close()

def connect() -> Connection:
    if USE_POSTGRES:
        try:
            import psycopg
            from psycopg.rows import dict_row
        except ImportError as exc:
            raise RuntimeError("PostgreSQL support requires psycopg[binary]. Install backend requirements.") from exc
        conninfo = DATABASE_URL
        if conninfo.startswith(("postgres://", "postgresql://")) and "sslmode=" not in conninfo:
            conninfo += ("&" if "?" in conninfo else "?") + "sslmode=require"
        connection = psycopg.connect(conninfo, connect_timeout=10, row_factory=dict_row)
        return Connection(connection)
    data_dir = Path(os.getenv("PRAVAHA_DATA_DIR", Path(__file__).resolve().parent.parent / ".data"))
    path = Path(os.getenv("PRAVAHA_AUTH_DB", data_dir / "users.sqlite3"))
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    return Connection(connection)

@contextmanager
def session() -> Iterator[Connection]:
    if USE_POSTGRES:
        # Returning a connection to the pool avoids a fresh TLS/database handshake
        # for every login, session check, and API request. The pool context also
        # commits on success and rolls back on exceptions.
        with _postgres_pool().connection() as raw_connection:
            yield Connection(raw_connection)
        return

    connection = connect()
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

def integrity_error_types():
    if not USE_POSTGRES:
        return (sqlite3.IntegrityError,)
    import psycopg
    return (psycopg.IntegrityError,)
