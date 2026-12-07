from __future__ import annotations

import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - dotenv is a declared dependency

    def load_dotenv(*args: object, **kwargs: object) -> bool:  # type: ignore[no-redef]
        return False


BASE_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]
# Load backend/.env first so it wins over the repo-root .env.
# override=False preserves real OS environment variables.
load_dotenv(BACKEND_DIR / ".env", override=False)
load_dotenv(BASE_DIR / ".env", override=False)
load_dotenv(BASE_DIR / "backend" / ".env", override=False)
DB_PATH = Path(os.getenv("FITNESS_DB_PATH", str(BASE_DIR / "data" / "fitness_tracker.db"))).resolve()
RAW_DATA_DIR = BASE_DIR / "data" / "raw"
CUSTOM_STAPLES_PATH = BASE_DIR / "data" / "custom" / "custom_staples.csv"
