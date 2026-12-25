from __future__ import annotations

import os
import sqlite3
import sys
from pathlib import Path
from typing import Any, Iterable, Sequence

try:
    from app.config import DB_PATH
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from app.config import DB_PATH

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    user_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    body_model_type TEXT NOT NULL,
    daily_calorie_target INTEGER NOT NULL,
    daily_protein_target_g REAL NOT NULL,
    daily_carbs_target_g REAL NOT NULL DEFAULT 240.0,
    daily_fat_target_g REAL NOT NULL DEFAULT 65.0,
    weight_kg REAL,
    height_cm REAL,
    age INTEGER,
    body_fat_pct REAL,
    training_goal TEXT,
    routine_name TEXT,
    days_per_week INTEGER,
    weekly_schedule TEXT,
    notes TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS food_catalog (
    food_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    aliases TEXT,
    category TEXT NOT NULL,
    base_unit TEXT NOT NULL,
    base_amount REAL NOT NULL,
    calories_per_base REAL NOT NULL,
    protein_per_base_g REAL NOT NULL,
    carbs_per_base_g REAL,
    fat_per_base_g REAL,
    source TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS food_logs (
    log_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id),
    food_id TEXT NOT NULL REFERENCES food_catalog(food_id),
    quantity REAL NOT NULL,
    computed_calories REAL NOT NULL,
    computed_protein_g REAL NOT NULL,
    computed_carbs_g REAL NOT NULL DEFAULT 0.0,
    computed_fat_g REAL NOT NULL DEFAULT 0.0,
    logged_date TEXT NOT NULL,
    logged_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workout_sessions (
    session_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id),
    session_number INTEGER NOT NULL,
    session_date TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, session_number)
);

CREATE TABLE IF NOT EXISTS workout_sets (
    set_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES workout_sessions(session_id),
    user_id TEXT NOT NULL REFERENCES users(user_id),
    exercise_id TEXT NOT NULL,
    muscle_group TEXT NOT NULL,
    weight_kg REAL NOT NULL,
    reps INTEGER NOT NULL,
    is_bodyweight INTEGER NOT NULL DEFAULT 0,
    logged_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_food_catalog_priority_name
    ON food_catalog (priority DESC, name);

CREATE INDEX IF NOT EXISTS idx_food_logs_user_date
    ON food_logs (user_id, logged_date);

CREATE INDEX IF NOT EXISTS idx_workout_sessions_user_date
    ON workout_sessions (user_id, session_date);

CREATE INDEX IF NOT EXISTS idx_workout_sets_user_session
    ON workout_sets (user_id, session_id);
"""


class RowAdapter:
    """sqlite3.Row-compatible wrapper for libSQL tuple rows."""

    __slots__ = ("_keys", "_values", "_index")

    def __init__(self, keys: tuple[str, ...], values: Sequence[Any]) -> None:
        self._keys = keys
        self._values = tuple(values)
        self._index = {key: idx for idx, key in enumerate(keys)}

    def keys(self) -> tuple[str, ...]:
        return self._keys

    def __getitem__(self, key: int | slice | str) -> Any:
        if isinstance(key, (int, slice)):
            return self._values[key]
        return self._values[self._index[key]]

    def __iter__(self):
        return iter(self._values)

    def __len__(self) -> int:
        return len(self._values)

    def get(self, key: str, default: Any = None) -> Any:
        idx = self._index.get(key)
        return self._values[idx] if idx is not None else default

    def __repr__(self) -> str:
        return repr(dict(zip(self._keys, self._values)))


class _LibSQLCursorAdapter:
    """Wraps a libSQL cursor so rows behave identically to sqlite3.Row."""

    def __init__(self, cursor: Any) -> None:
        self._cursor = cursor
        self._description = getattr(cursor, "description", None)
        self._keys: tuple[str, ...] = (
            tuple(col[0] for col in self._description) if self._description else ()
        )

    @property
    def description(self) -> Any:
        return self._description

    @property
    def rowcount(self) -> int:
        return int(getattr(self._cursor, "rowcount", -1))

    def _wrap_row(self, row: Any) -> Any:
        if row is None or isinstance(row, (sqlite3.Row, RowAdapter, dict)) or not self._keys:
            return row
        return RowAdapter(self._keys, row)

    def fetchone(self) -> Any:
        return self._wrap_row(self._cursor.fetchone())

    def fetchall(self) -> list[Any]:
        return [self._wrap_row(row) for row in self._cursor.fetchall()]

    def fetchmany(self, size: int | None = None) -> list[Any]:
        rows = (
            self._cursor.fetchmany()
            if size is None
            else self._cursor.fetchmany(size)
        )
        return [self._wrap_row(row) for row in rows]

    def __iter__(self):
        for row in self._cursor.fetchall():
            yield self._wrap_row(row)


class _NoopCursor:
    """Returned when a redundant BEGIN is skipped on an already-open libSQL transaction."""

    description: Any = None
    rowcount: int = -1

    def fetchone(self) -> None:
        return None

    def fetchall(self) -> list[Any]:
        return []


class LibSQLConnectionAdapter:
    """Thin adapter exposing a sqlite3-compatible API over a libsql connection."""

    def __init__(self, conn: Any) -> None:
        self._conn = conn

    @property
    def in_transaction(self) -> bool:
        return bool(getattr(self._conn, "in_transaction", False))

    def execute(self, sql: str, parameters: Sequence[Any] | None = None) -> Any:
        normalized = sql.strip().upper()
        if (
            normalized in ("BEGIN", "BEGIN;", "BEGIN IMMEDIATE", "BEGIN IMMEDIATE;")
            and self.in_transaction
        ):
            return _NoopCursor()
        if parameters is None:
            cursor = self._conn.execute(sql)
        else:
            cursor = self._conn.execute(sql, tuple(parameters))
        return _LibSQLCursorAdapter(cursor)

    def executemany(
        self,
        sql: str,
        seq_of_parameters: Iterable[Sequence[Any]],
    ) -> Any:
        rows = [tuple(params) for params in seq_of_parameters]
        if not rows:
            return _NoopCursor()
        return _LibSQLCursorAdapter(self._conn.executemany(sql, rows))

    def executescript(self, sql_script: str) -> None:
        for statement in _split_sql_statements(sql_script):
            self.execute(statement)

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()


DBConnection = sqlite3.Connection | LibSQLConnectionAdapter


def _split_sql_statements(sql_script: str) -> list[str]:
    return [stmt.strip() for stmt in sql_script.split(";") if stmt.strip()]


def get_turso_credentials() -> tuple[str, str] | None:
    """Return (TURSO_DATABASE_URL, TURSO_AUTH_TOKEN) when both are configured."""
    url = os.getenv("TURSO_DATABASE_URL", "").strip()
    token = os.getenv("TURSO_AUTH_TOKEN", "").strip()
    if url and token:
        return url, token
    return None


def is_turso_configured() -> bool:
    """Return True when both Turso environment variables are set."""
    return get_turso_credentials() is not None


def is_integrity_error(exc: BaseException) -> bool:
    """Return True for SQLite or libSQL UNIQUE/PRIMARY KEY/FOREIGN KEY constraint violations."""
    if isinstance(exc, sqlite3.IntegrityError):
        return True
    message = str(exc).lower()
    return "constraint failed" in message or "integrity error" in message


def get_connection(db_path: Path = DB_PATH) -> DBConnection:
    """Open a Turso libSQL connection when configured, otherwise local SQLite."""
    turso_creds = get_turso_credentials()
    if turso_creds is not None:
        import libsql

        url, token = turso_creds
        raw_conn = libsql.connect(database=url, auth_token=token)
        adapter = LibSQLConnectionAdapter(raw_conn)
        adapter.execute("PRAGMA foreign_keys = ON;")
        return adapter

    resolved = Path(db_path).resolve()
    resolved.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(resolved))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def _ensure_column_migrations(conn: DBConnection) -> None:
    """Safely add profile/macro columns to legacy databases and backfill existing food logs."""
    user_cols = {row["name"] for row in conn.execute("PRAGMA table_info(users);").fetchall()}
    if "daily_carbs_target_g" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN daily_carbs_target_g REAL NOT NULL DEFAULT 240.0;")
    if "daily_fat_target_g" not in user_cols:
        conn.execute("ALTER TABLE users ADD COLUMN daily_fat_target_g REAL NOT NULL DEFAULT 65.0;")
    for col_def in (
        "weight_kg REAL",
        "height_cm REAL",
        "age INTEGER",
        "body_fat_pct REAL",
        "training_goal TEXT",
        "routine_name TEXT",
        "days_per_week INTEGER",
        "weekly_schedule TEXT",
        "notes TEXT",
    ):
        col_name = col_def.split()[0]
        if col_name not in user_cols:
            conn.execute(f"ALTER TABLE users ADD COLUMN {col_def};")

    set_cols = {row["name"] for row in conn.execute("PRAGMA table_info(workout_sets);").fetchall()}
    if "is_bodyweight" not in set_cols:
        conn.execute("ALTER TABLE workout_sets ADD COLUMN is_bodyweight INTEGER NOT NULL DEFAULT 0;")
        # Legacy zero-weight rows were bodyweight efforts (pushups, leg raises, ...).
        conn.execute("UPDATE workout_sets SET is_bodyweight = 1 WHERE weight_kg = 0;")

    log_cols = {row["name"] for row in conn.execute("PRAGMA table_info(food_logs);").fetchall()}
    added_carbs = False
    added_fat = False
    if "computed_carbs_g" not in log_cols:
        conn.execute("ALTER TABLE food_logs ADD COLUMN computed_carbs_g REAL NOT NULL DEFAULT 0.0;")
        added_carbs = True
    if "computed_fat_g" not in log_cols:
        conn.execute("ALTER TABLE food_logs ADD COLUMN computed_fat_g REAL NOT NULL DEFAULT 0.0;")
        added_fat = True

    if added_carbs or added_fat:
        conn.execute(
            """
            UPDATE food_logs
            SET
                computed_carbs_g = COALESCE((
                    SELECT ROUND(COALESCE(fc.carbs_per_base_g, 0.0) * food_logs.quantity / fc.base_amount, 2)
                    FROM food_catalog fc
                    WHERE fc.food_id = food_logs.food_id AND fc.base_amount > 0
                ), 0.0),
                computed_fat_g = COALESCE((
                    SELECT ROUND(COALESCE(fc.fat_per_base_g, 0.0) * food_logs.quantity / fc.base_amount, 2)
                    FROM food_catalog fc
                    WHERE fc.food_id = food_logs.food_id AND fc.base_amount > 0
                ), 0.0);
            """
        )


def init_db(db_path: Path = DB_PATH) -> None:
    """Initialize all SQLite / Turso tables and indexes if they do not already exist."""
    conn = get_connection(db_path)
    try:
        for statement in _split_sql_statements(SCHEMA_SQL):
            conn.execute(statement)
        _ensure_column_migrations(conn)
        conn.commit()
    finally:
        conn.close()
