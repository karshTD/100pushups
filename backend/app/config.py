from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
DB_PATH = Path(os.getenv("FITNESS_DB_PATH", str(BASE_DIR / "data" / "fitness_tracker.db"))).resolve()
RAW_DATA_DIR = BASE_DIR / "data" / "raw"
CUSTOM_STAPLES_PATH = BASE_DIR / "data" / "custom" / "custom_staples.csv"
