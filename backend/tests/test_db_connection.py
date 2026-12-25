from __future__ import annotations

import sqlite3
import sys
import types
from pathlib import Path
from typing import Any

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db import connection as db_connection


class _FakeLibSQLCursor:
    def __init__(self, rows: list[tuple[Any, ...]], cols: list[str], rowcount: int = 1) -> None:
        self._rows = list(rows)
        self.description = tuple((c, None, None, None, None, None, None) for c in cols) if cols else None
        self.rowcount = rowcount

    def fetchone(self) -> tuple[Any, ...] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)


class _FakeLibSQLConn:
    def __init__(self, database: str, auth_token: str) -> None:
        self.database = database
        self.auth_token = auth_token
        self.in_transaction = False
        self.calls: list[tuple[str, Any]] = []
        self.closed = False
        self.committed = False

    def execute(self, sql: str, params: Any = None) -> _FakeLibSQLCursor:
        self.calls.append((sql, params))
        if "SELECT" in sql.upper():
            return _FakeLibSQLCursor([("user_a", "Alpha")], ["user_id", "display_name"])
        return _FakeLibSQLCursor([], [], rowcount=1)

    def executemany(self, sql: str, seq: Any) -> _FakeLibSQLCursor:
        rows = list(seq)
        self.calls.append((sql, rows))
        return _FakeLibSQLCursor([], [], rowcount=len(rows))

    def commit(self) -> None:
        self.committed = True
        self.in_transaction = False

    def rollback(self) -> None:
        self.in_transaction = False

    def close(self) -> None:
        self.closed = True


def test_turso_env_routes_through_libsql_connect(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    def fake_connect(*, database: str, auth_token: str) -> _FakeLibSQLConn:
        conn = _FakeLibSQLConn(database=database, auth_token=auth_token)
        captured["conn"] = conn
        return conn

    fake_libsql = types.SimpleNamespace(connect=fake_connect)
    monkeypatch.setitem(sys.modules, "libsql", fake_libsql)
    monkeypatch.setenv("TURSO_DATABASE_URL", "libsql://demo-org.turso.io")
    monkeypatch.setenv("TURSO_AUTH_TOKEN", "secret-turso-token")

    assert db_connection.is_turso_configured() is True
    conn = db_connection.get_connection()
    try:
        assert isinstance(conn, db_connection.LibSQLConnectionAdapter)
        raw = captured["conn"]
        assert raw.database == "libsql://demo-org.turso.io"
        assert raw.auth_token == "secret-turso-token"

        row = conn.execute("SELECT user_id, display_name FROM users WHERE user_id = ?;", ["user_a"]).fetchone()
        assert row is not None
        assert row["user_id"] == "user_a"
        assert row[1] == "Alpha"
        assert dict(row) == {"user_id": "user_a", "display_name": "Alpha"}

        # Nested BEGIN IMMEDIATE on an active transaction should be safely skipped.
        raw.in_transaction = True
        calls_before = len(raw.calls)
        conn.execute("BEGIN IMMEDIATE;")
        assert len(raw.calls) == calls_before

        conn.executemany("INSERT INTO t VALUES (?);", [["x"], ["y"]])
        conn.commit()
        assert raw.committed is True
    finally:
        conn.close()
    assert captured["conn"].closed is True


def test_unset_turso_env_falls_back_to_sqlite3(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("TURSO_DATABASE_URL", raising=False)
    monkeypatch.delenv("TURSO_AUTH_TOKEN", raising=False)

    assert db_connection.is_turso_configured() is False
    local_db = tmp_path / "fallback.db"
    conn = db_connection.get_connection(local_db)
    try:
        assert isinstance(conn, sqlite3.Connection)
        conn.execute("CREATE TABLE items (id TEXT PRIMARY KEY, name TEXT);")
        conn.execute("INSERT INTO items VALUES (?, ?);", ("1", "Oats"))
        conn.commit()
        row = conn.execute("SELECT id, name FROM items WHERE id = ?;", ("1",)).fetchone()
        assert dict(row) == {"id": "1", "name": "Oats"}
    finally:
        conn.close()


def test_partial_turso_env_falls_back_to_sqlite3(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TURSO_DATABASE_URL", "libsql://demo-org.turso.io")
    monkeypatch.delenv("TURSO_AUTH_TOKEN", raising=False)

    assert db_connection.is_turso_configured() is False
    conn = db_connection.get_connection(tmp_path / "partial.db")
    try:
        assert isinstance(conn, sqlite3.Connection)
    finally:
        conn.close()


def test_is_integrity_error_handles_sqlite_and_libsql() -> None:
    assert db_connection.is_integrity_error(sqlite3.IntegrityError("UNIQUE constraint failed: users.user_id"))
    assert db_connection.is_integrity_error(ValueError("UNIQUE constraint failed: users.user_id"))
    assert not db_connection.is_integrity_error(ValueError("some unrelated error"))
