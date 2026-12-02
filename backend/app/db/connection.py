from __future__ import annotations

import os
import sqlite3
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DB_PATH = PROJECT_ROOT / "data" / "fitness_tracker.db"

FOOD_CATALOG_SCHEMA = """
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

CREATE INDEX IF NOT EXISTS idx_food_catalog_priority_name
    ON food_catalog (priority DESC, name);

CREATE INDEX IF NOT EXISTS idx_food_catalog_category
    ON food_catalog (category);
"""


def resolve_db_path(db_path: Path | str | None = None) -> Path:
    """Resolve SQLite database path from argument, env var, or project default."""
    raw = db_path or os.getenv("FITNESS_DB_PATH") or DEFAULT_DB_PATH
    return Path(raw).resolve()


def get_connection(db_path: Path | str | None = None) -> sqlite3.Connection:
    """Open a SQLite connection with Row factory and foreign keys enabled."""
    resolved = resolve_db_path(db_path)
    resolved.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(resolved))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: Path | str | None = None) -> Path:
    """Create the food_catalog table and indexes if they do not exist."""
    resolved = resolve_db_path(db_path)
    conn = get_connection(resolved)
    try:
        conn.executescript(FOOD_CATALOG_SCHEMA)
        conn.commit()
    finally:
        conn.close()
    return resolved
