"""Shared pytest fixtures using isolated :memory: DuckDB instances."""

from pathlib import Path
import sys

import duckdb
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
SCHEMA_PATH = BACKEND_DIR / "db" / "schema.sql"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


class InMemoryDuckDB:
    """Lightweight DBClient-compatible wrapper over an isolated :memory: DuckDB connection."""

    def __init__(self):
        self.mode = "duckdb"
        self.conn = duckdb.connect(":memory:")
        self.conn.execute(SCHEMA_PATH.read_text(encoding="utf-8"))

    def execute(self, sql: str, params: tuple | list | None = None):
        self.conn.execute(sql, params or [])

    def fetchall(self, sql: str, params: tuple | list | None = None):
        return self.conn.execute(sql, params or []).fetchall()

    def close(self):
        self.conn.close()


@pytest.fixture
def mem_db():
    """Provide a fresh isolated :memory: DuckDB schema for each test."""
    db = InMemoryDuckDB()
    try:
        yield db
    finally:
        db.close()
