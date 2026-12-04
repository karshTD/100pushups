from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.config as app_config
import app.db.connection as db_connection
import app.db.repositories as repositories
import app.main as app_main
from app.db.repositories import (
    create_user,
    delete_food_log,
    get_food_logs_by_date_range,
    upsert_catalog_item,
)
from app.services.analytics_service import get_user_analytics
from app.services.food_engine import log_meal_item
from app.services.workout_engine import get_session_history, log_workout_session


@pytest.fixture()
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db_path = tmp_path / "isolation_test.db"
    orig_get_connection = db_connection.get_connection
    orig_init_db = db_connection.init_db

    monkeypatch.setattr(app_config, "DB_PATH", db_path)
    monkeypatch.setattr(db_connection, "DB_PATH", db_path)
    monkeypatch.setattr(repositories, "DB_PATH", db_path)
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
    monkeypatch.setattr(
        app_main,
        "init_db",
        lambda _db_path=db_path: orig_init_db(db_path),
    )

    orig_init_db(db_path)
    return db_path


def _seed_test_food(db_path: Path) -> None:
    upsert_catalog_item(
        {
            "food_id": "whey_isolate",
            "name": "Whey Isolate",
            "aliases": ["whey"],
            "category": "custom_staple",
            "base_unit": "serving",
            "base_amount": 1.0,
            "calories_per_base": 120.0,
            "protein_per_base_g": 25.0,
            "carbs_per_base_g": 1.0,
            "fat_per_base_g": 0.5,
            "source": "CUSTOM",
            "priority": 1,
        },
        db_path=db_path,
    )


def test_cross_user_meal_and_workout_isolation(isolated_db: Path) -> None:
    _seed_test_food(isolated_db)
    create_user("user_a", "User A", "standard", 2000, 140.0, db_path=isolated_db)
    create_user("user_b", "User B", "standard", 2800, 190.0, db_path=isolated_db)

    log_meal_item("user_a", "whey_isolate", 1.0, logged_date="2026-02-01", db_path=isolated_db)
    log_meal_item("user_b", "whey_isolate", 4.0, logged_date="2026-02-01", db_path=isolated_db)

    log_workout_session(
        "user_a",
        [{"exercise_id": "pushup", "muscle_group": "chest", "weight_kg": 20.0, "reps": 10}],
        session_date="2026-02-01",
        db_path=isolated_db,
    )
    log_workout_session(
        "user_b",
        [{"exercise_id": "deadlift", "muscle_group": "legs", "weight_kg": 180.0, "reps": 5}],
        session_date="2026-02-01",
        db_path=isolated_db,
    )

    analytics_a = get_user_analytics("user_a", target_date="2026-02-01", db_path=isolated_db)
    history_a = get_session_history("user_a", db_path=isolated_db)

    assert analytics_a["nutrition"]["consumed_calories"] == 120.0
    assert analytics_a["nutrition"]["consumed_protein_g"] == 25.0
    assert analytics_a["muscle_heatmap"]["chest"]["hits"] == 1
    assert analytics_a["muscle_heatmap"]["legs"]["hits"] == 0
    assert analytics_a["progression"]["total_volume_kg"] == 200.0
    assert len(history_a) == 1
    assert all(s["user_id"] == "user_a" for s in history_a)
    assert all(st["user_id"] == "user_a" for st in history_a[0]["sets"])
    assert history_a[0]["muscle_groups"] == ["chest"]


def test_scoped_deletion_guard(isolated_db: Path) -> None:
    _seed_test_food(isolated_db)
    create_user("user_a", "User A", "standard", 2000, 140.0, db_path=isolated_db)
    create_user("user_b", "User B", "standard", 2000, 140.0, db_path=isolated_db)

    meal_a = log_meal_item("user_a", "whey_isolate", 2.0, logged_date="2026-02-02", db_path=isolated_db)
    deleted = delete_food_log("user_b", meal_a["log_id"], db_path=isolated_db)

    assert deleted is False
    logs_a = get_food_logs_by_date_range("user_a", "2026-02-02", "2026-02-02", db_path=isolated_db)
    assert len(logs_a) == 1
    assert logs_a[0]["log_id"] == meal_a["log_id"]


def test_independent_session_counters(isolated_db: Path) -> None:
    create_user("user_a", "User A", "standard", 2000, 140.0, db_path=isolated_db)
    create_user("user_b", "User B", "standard", 2000, 140.0, db_path=isolated_db)

    a1 = log_workout_session(
        "user_a",
        [{"exercise_id": "bench", "muscle_group": "chest", "weight_kg": 60.0, "reps": 10}],
        session_date="2026-02-01",
        db_path=isolated_db,
    )
    a2 = log_workout_session(
        "user_a",
        [{"exercise_id": "row", "muscle_group": "back", "weight_kg": 60.0, "reps": 10}],
        session_date="2026-02-02",
        db_path=isolated_db,
    )
    b1 = log_workout_session(
        "user_b",
        [{"exercise_id": "squat", "muscle_group": "legs", "weight_kg": 90.0, "reps": 8}],
        session_date="2026-02-02",
        db_path=isolated_db,
    )

    assert a1["session_number"] == 1
    assert a2["session_number"] == 2
    assert b1["session_number"] == 1


def test_fastapi_endpoints_smoke_and_isolation(isolated_db: Path) -> None:
    _seed_test_food(isolated_db)

    with TestClient(app_main.app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        res_a = client.post(
            "/api/users",
            json={
                "user_id": "user_a",
                "display_name": "User A",
                "body_model_type": "standard",
                "daily_calorie_target": 2100,
                "daily_protein_target_g": 150.0,
            },
        )
        assert res_a.status_code == 201

        dup_a = client.post(
            "/api/users",
            json={
                "user_id": "user_a",
                "display_name": "Duplicate",
                "body_model_type": "standard",
                "daily_calorie_target": 2100,
                "daily_protein_target_g": 150.0,
            },
        )
        assert dup_a.status_code == 409

        res_b = client.post(
            "/api/users",
            json={
                "user_id": "user_b",
                "display_name": "User B",
                "body_model_type": "standard",
                "daily_calorie_target": 2600,
                "daily_protein_target_g": 180.0,
            },
        )
        assert res_b.status_code == 201

        client.post(
            "/api/meals",
            json={
                "user_id": "user_a",
                "food_id": "whey_isolate",
                "quantity": 2.0,
                "logged_date": "2026-02-10",
            },
        )
        client.post(
            "/api/workouts",
            json={
                "user_id": "user_b",
                "sets": [
                    {"exercise_id": "squat", "muscle_group": "legs", "weight_kg": 100.0, "reps": 5}
                ],
                "session_date": "2026-02-10",
            },
        )

        dash_missing = client.get("/api/dashboard/unknown_user")
        assert dash_missing.status_code == 404

        dash_a = client.get("/api/dashboard/user_a", params={"target_date": "2026-02-10"})
        assert dash_a.status_code == 200
        payload_a = dash_a.json()
        assert payload_a["user_id"] == "user_a"
        assert payload_a["nutrition"]["consumed_calories"] == 240.0
        assert payload_a["nutrition"]["consumed_carbs_g"] == 2.0
        assert payload_a["nutrition"]["consumed_fat_g"] == 1.0
        assert payload_a["progression"]["total_volume_kg"] == 0.0

        meals_a = client.get("/api/meals/user_a", params={"target_date": "2026-02-10"})
        assert meals_a.status_code == 200
        meals_a_data = meals_a.json()
        assert len(meals_a_data) == 1
        assert meals_a_data[0]["food_id"] == "whey_isolate"
        assert meals_a_data[0]["carbs_g"] == 2.0
        assert meals_a_data[0]["fat_g"] == 1.0

        meals_b = client.get("/api/meals/user_b", params={"target_date": "2026-02-10"})
        assert meals_b.status_code == 200
        assert meals_b.json() == []

        patch_a = client.patch(
            "/api/users/user_a",
            json={"display_name": "Utkarsh", "daily_carbs_target_g": 220.0},
        )
        assert patch_a.status_code == 200
        assert patch_a.json()["display_name"] == "Utkarsh"
        assert patch_a.json()["daily_carbs_target_g"] == 220.0

        cmp_res = client.get(
            "/api/compare",
            params={"user_a": "user_a", "user_b": "user_b", "target_date": "2026-02-10"},
        )
        assert cmp_res.status_code == 200
        cmp_data = cmp_res.json()
        assert cmp_data["user_a"]["nutrition"]["consumed_calories"] == 240.0
        assert cmp_data["user_b"]["nutrition"]["consumed_calories"] == 0.0
        assert cmp_data["deltas"]["calories_diff"] == 240.0
        assert cmp_data["deltas"]["protein_diff_g"] == 50.0
        assert cmp_data["deltas"]["total_volume_diff_kg"] == -500.0
