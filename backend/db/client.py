import logging
import os
import threading
from pathlib import Path

import duckdb
import psycopg
from dotenv import load_dotenv

logger = logging.getLogger("gta6_pulse.db")

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"

load_dotenv(BACKEND_DIR / ".env")

_DUCKDB_LOCK = threading.RLock()
_SHARED_DUCKDB_CONN = None
_SHARED_DUCKDB_PATH: str | None = None
_SCHEMA_READY = False


def resolve_duckdb_path(raw_path: str | None = None) -> Path | str:
    """
    Resolve the DuckDB database path reliably from any working directory.

    Handles ':memory:', '~' home-directory expansion, absolute paths, and
    relative paths (resolved relative to PROJECT_ROOT), and ensures parent
    directories exist for file-backed databases.
    """
    raw = (
        raw_path
        if raw_path is not None
        else os.getenv("DUCKDB_PATH", "data/gta6_pulse.duckdb")
    ).strip()

    if not raw:
        raw = "data/gta6_pulse.duckdb"

    if raw == ":memory:":
        return ":memory:"

    expanded = Path(raw).expanduser()
    if expanded.is_absolute():
        resolved = expanded.resolve()
    else:
        resolved = (PROJECT_ROOT / expanded).resolve()

    resolved.parent.mkdir(parents=True, exist_ok=True)
    return resolved


def _get_shared_duckdb():
    global _SHARED_DUCKDB_CONN, _SHARED_DUCKDB_PATH, _SCHEMA_READY
    with _DUCKDB_LOCK:
        target = resolve_duckdb_path()
        target_str = str(target)
        if _SHARED_DUCKDB_CONN is None or _SHARED_DUCKDB_PATH != target_str:
            if _SHARED_DUCKDB_CONN is not None:
                try:
                    _SHARED_DUCKDB_CONN.close()
                except Exception as exc:
                    logger.warning("Failed to close previous DuckDB connection: %s", exc)
            _SHARED_DUCKDB_CONN = duckdb.connect(target_str)
            _SHARED_DUCKDB_PATH = target_str
            _SCHEMA_READY = False
            logger.debug("Connected to DuckDB at %s", target_str)
        return _SHARED_DUCKDB_CONN


def close_shared_db() -> None:
    """Close the shared DuckDB connection cleanly on process shutdown."""
    global _SHARED_DUCKDB_CONN, _SHARED_DUCKDB_PATH, _SCHEMA_READY
    with _DUCKDB_LOCK:
        if _SHARED_DUCKDB_CONN is not None:
            try:
                _SHARED_DUCKDB_CONN.close()
            except Exception as exc:
                logger.warning("Error closing shared DuckDB connection: %s", exc)
            finally:
                _SHARED_DUCKDB_CONN = None
                _SHARED_DUCKDB_PATH = None
                _SCHEMA_READY = False


class DBClient:
    def __init__(self):
        self.mode = os.getenv("DB_MODE", "duckdb").strip().lower() or "duckdb"
        if self.mode == "postgres":
            db_url = os.getenv("DATABASE_URL")
            if not db_url:
                raise ValueError("DATABASE_URL is missing in backend/.env")
            self.conn = psycopg.connect(db_url, autocommit=True)
        else:
            self.conn = _get_shared_duckdb()

    def init_schema(self):
        global _SCHEMA_READY
        if self.mode == "duckdb" and _SCHEMA_READY:
            return
        sql = SCHEMA_PATH.read_text(encoding="utf-8")
        if self.mode == "postgres":
            with self.conn.cursor() as cur:
                cur.execute(sql)
        else:
            with _DUCKDB_LOCK:
                self.conn.execute(sql)
                _SCHEMA_READY = True

    def execute(self, sql: str, params: tuple | list | None = None):
        if self.mode == "postgres":
            pg_sql = sql.replace("?", "%s")
            with self.conn.cursor() as cur:
                cur.execute(pg_sql, params or ())
        else:
            with _DUCKDB_LOCK:
                self.conn.execute(sql, params or [])

    def fetchall(self, sql: str, params: tuple | list | None = None):
        if self.mode == "postgres":
            pg_sql = sql.replace("?", "%s")
            with self.conn.cursor() as cur:
                cur.execute(pg_sql, params or ())
                return cur.fetchall()
        with _DUCKDB_LOCK:
            return self.conn.execute(sql, params or []).fetchall()

    def close(self):
        # Keep shared DuckDB connection open for the server process
        if self.mode == "postgres":
            self.conn.close()


def get_db() -> DBClient:
    db = DBClient()
    db.init_schema()
    return db
