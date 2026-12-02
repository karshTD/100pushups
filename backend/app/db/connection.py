from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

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


def get_connection(db_path: Path = DB_PATH) -> sqlite3.Connection:
    """Open a SQLite connection with Row factory and foreign keys enabled."""
    resolved = Path(db_path).resolve()
    resolved.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(resolved))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: Path = DB_PATH) -> None:
    """Initialize all SQLite tables and indexes if they do not already exist."""
    conn = get_connection(db_path)
    try:
        conn.executescript(SCHEMA_SQL)
        conn.commit()
    finally:
        conn.close()
