from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.config as app_config
import app.db.connection as db_connection
import app.db.repositories as repositories


@pytest.fixture()
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Shared isolated SQLite DB fixture for all backend tests."""
    db_path = tmp_path / "test.db"
    orig_get_connection = db_connection.get_connection
    orig_init_db = db_connection.init_db

    monkeypatch.setattr(app_config, "DB_PATH", db_path)
    monkeypatch.setattr(db_connection, "DB_PATH", db_path)
    monkeypatch.setattr(repositories, "DB_PATH", db_path)
    # Service modules import DB_PATH by value at import time; patch them too.
    for mod_name in (
        "app.services.food_engine",
        "app.services.workout_engine",
        "app.services.analytics_service",
    ):
        try:
            mod = sys.modules.get(mod_name)
            if mod is None:
                __import__(mod_name)
                mod = sys.modules[mod_name]
            monkeypatch.setattr(mod, "DB_PATH", db_path, raising=False)
        except Exception:
            pass
    monkeypatch.setattr(
        db_connection,
        "get_connection",
        lambda _db_path=db_path: orig_get_connection(db_path),
    )
    monkeypatch.setattr(
        repositories,
        "get_connection",
        lambda _db_path=db_path: orig_get_connection(db_path),
    )
    monkeypatch.setattr(
        db_connection,
        "init_db",
        lambda _db_path=db_path: orig_init_db(db_path),
    )
    # Patch app.main's lifespan init_db so TestClient uses the isolated DB.
    try:
        import app.main as app_main

        monkeypatch.setattr(
            app_main,
            "init_db",
            lambda _db_path=db_path: orig_init_db(db_path),
            raising=False,
        )
    except Exception:
        pass

    orig_init_db(db_path)
    return db_path
