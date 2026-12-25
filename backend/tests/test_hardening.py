from __future__ import annotations

import importlib
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.repositories import create_user, upsert_catalog_item
from app.services.analytics_service import get_user_analytics
from app.services.food_engine import (
    calculate_macros,
    convert_quantity_to_base,
    log_meal_item,
)
from app.services.workout_engine import get_session_history, log_workout_session


def _seed_mass_and_volume(db_path: Path) -> None:
    upsert_catalog_item(
        {
            "food_id": "indb_chapati_roti",
            "name": "Chapati/Roti",
            "aliases": ["roti", "chapati"],
            "category": "indian_cooked",
            "base_unit": "g",
            "base_amount": 100.0,
            "calories_per_base": 202.31,
            "protein_per_base_g": 5.88,
            "carbs_per_base_g": 35.65,
            "fat_per_base_g": 3.56,
            "source": "INDB_COOKED",
            "priority": 0,
        },
        db_path=db_path,
    )
    upsert_catalog_item(
        {
            "food_id": "milk_toned",
            "name": "Milk (Toned, 3% Fat)",
            "aliases": ["milk", "toned milk"],
            "category": "custom_staple",
            "base_unit": "ml",
            "base_amount": 100.0,
            "calories_per_base": 59.0,
            "protein_per_base_g": 3.0,
            "carbs_per_base_g": 4.8,
            "fat_per_base_g": 3.0,
            "source": "CUSTOM",
            "priority": 1,
        },
        db_path=db_path,
    )
    upsert_catalog_item(
        {
            "food_id": "whole_egg_boiled",
            "name": "Whole Egg (Boiled)",
            "aliases": ["boiled egg", "egg"],
            "category": "custom_staple",
            "base_unit": "piece",
            "base_amount": 1.0,
            "calories_per_base": 77.0,
            "protein_per_base_g": 6.3,
            "carbs_per_base_g": 0.6,
            "fat_per_base_g": 5.3,
            "source": "CUSTOM",
            "priority": 1,
        },
        db_path=db_path,
    )


def test_unit_roti_pieces_to_grams(isolated_db: Path) -> None:
    _seed_mass_and_volume(isolated_db)
    create_user("u_roti", "Roti User", "mesomorph", 2000, 120.0, db_path=isolated_db)
    # Direct converter: 2 pieces of roti -> 200 g against a 100 g catalog item.
    from app.db.repositories import get_food_by_id

    item = get_food_by_id("indb_chapati_roti", db_path=isolated_db)
    assert item is not None
    assert convert_quantity_to_base(2.0, "piece", item) == pytest.approx(200.0)

    logged = log_meal_item(
        "u_roti", "indb_chapati_roti", 2.0, logged_date="2026-12-01",
        db_path=isolated_db, unit="piece",
    )
    assert logged["quantity"] == pytest.approx(200.0)
    assert logged["calories"] == pytest.approx(202.31 * 2.0, abs=0.02)
    assert logged["protein_g"] == pytest.approx(5.88 * 2.0, abs=0.02)


def test_unit_glass_to_ml(isolated_db: Path) -> None:
    _seed_mass_and_volume(isolated_db)
    create_user("u_milk", "Milk User", "mesomorph", 2000, 120.0, db_path=isolated_db)
    from app.db.repositories import get_food_by_id

    item = get_food_by_id("milk_toned", db_path=isolated_db)
    assert item is not None
    assert convert_quantity_to_base(1.0, "glass", item) == pytest.approx(250.0)
    assert convert_quantity_to_base(1.0, "katori", item) == pytest.approx(150.0)
    assert convert_quantity_to_base(1.5, "kg", get_food_by_id("indb_chapati_roti", db_path=isolated_db)) == pytest.approx(1500.0)

    macros = calculate_macros("milk_toned", 1.0, db_path=isolated_db, unit="glass")
    assert macros["quantity"] == pytest.approx(250.0)
    assert macros["calories"] == pytest.approx(59.0 * 2.5, abs=0.02)


def test_unit_incompatible_rejected(isolated_db: Path) -> None:
    _seed_mass_and_volume(isolated_db)
    create_user("u_bad", "Bad User", "mesomorph", 2000, 120.0, db_path=isolated_db)
    with pytest.raises(ValueError, match="not compatible|Unsupported unit|cannot be logged"):
        calculate_macros("indb_chapati_roti", 250.0, db_path=isolated_db, unit="ml")
    with pytest.raises(ValueError, match="not compatible|Unsupported unit|cannot be logged"):
        calculate_macros("milk_toned", 1.0, db_path=isolated_db, unit="kg")
    with pytest.raises(ValueError, match="not compatible|Unsupported unit|cannot be logged"):
        log_meal_item("u_bad", "milk_toned", 2.0, logged_date="2026-12-01", db_path=isolated_db, unit="g")


def test_fallback_parser_preserves_units() -> None:
    from app.services.gemini_service import _fallback_parse_meal_entries

    entries = {e.item: (e.quantity, e.unit) for e in _fallback_parse_meal_entries("1 glass milk and 2 roti")}
    assert entries["milk"] == (1.0, "glass")
    assert entries["roti"] == (2.0, "piece")

    kg_entries = {e.item: (e.quantity, e.unit) for e in _fallback_parse_meal_entries("1.5kg paneer")}
    assert kg_entries["paneer"] == (1.5, "kg")


def test_profile_persistence_and_zero_targets(isolated_db: Path, auth_as) -> None:
    import app.main as app_main

    with auth_as("prof_a"), TestClient(app_main.app) as client:
        res = client.post(
            "/api/users",
            json={
                "user_id": "prof_a",
                "display_name": "Prof A",
                "body_model_type": "mesomorph",
                "daily_calorie_target": 2200,
                "daily_protein_target_g": 150.0,
                "daily_carbs_target_g": 0.0,
                "daily_fat_target_g": 0.0,
                "weight_kg": 76.5,
                "height_cm": 179.0,
                "age": 26,
                "body_fat_pct": 14.2,
                "training_goal": "Hypertrophy",
                "routine_name": "Push / Pull / Legs",
                "days_per_week": 5,
                "weekly_schedule": {"Mon": "Push", "Tue": "Pull"},
                "notes": "Focus on bench.",
            },
        )
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["weight_kg"] == pytest.approx(76.5)
        assert body["weekly_schedule"] == {"Mon": "Push", "Tue": "Pull"}
        assert body["daily_carbs_target_g"] == 0.0
        assert body["daily_fat_target_g"] == 0.0

        # Zero targets must stay zero (not fall back to 240/65).
        dash = client.get("/api/dashboard/prof_a", params={"date": "2026-12-07"})
        assert dash.status_code == 200
        nutrition = dash.json()["nutrition"]
        assert nutrition["target_carbs_g"] == 0.0
        assert nutrition["target_fat_g"] == 0.0

        # Reload-equivalent: fresh GET /api/users reflects persisted profile.
        users = client.get("/api/users").json()
        prof = next(u for u in users if u["user_id"] == "prof_a")
        assert prof["weight_kg"] == pytest.approx(76.5)
        assert prof["training_goal"] == "Hypertrophy"

        patch = client.patch(
            "/api/users/prof_a",
            json={"weight_kg": 82.5, "training_goal": "Strength"},
        )
        assert patch.status_code == 200
        assert patch.json()["weight_kg"] == pytest.approx(82.5)
        assert patch.json()["training_goal"] == "Strength"

        # Negative macro targets are rejected with 422.
        with auth_as("neg_x"):
            neg = client.post(
                "/api/users",
                json={
                    "user_id": "neg_x",
                    "display_name": "Neg",
                    "body_model_type": "mesomorph",
                    "daily_calorie_target": 2000,
                    "daily_protein_target_g": 100.0,
                    "daily_carbs_target_g": -5.0,
                    "daily_fat_target_g": 0.0,
                },
            )
        assert neg.status_code == 422
        neg2 = client.patch("/api/users/prof_a", json={"daily_fat_target_g": -1.0})
        assert neg2.status_code == 422


def test_bodyweight_storage_and_atomicity(isolated_db: Path) -> None:
    create_user(
        "bw_user", "BW User", "mesomorph", 2200, 150.0,
        db_path=isolated_db, weight_kg=80.0,
    )
    # Bodyweight pushups resolve against the user's 80 kg body weight.
    session = log_workout_session(
        "bw_user",
        [{"exercise_id": "pushups", "muscle_group": "chest", "weight_kg": 0.0, "reps": 10, "is_bodyweight": True}],
        session_date="2026-12-01",
        db_path=isolated_db,
    )
    assert session["total_volume_kg"] == pytest.approx(800.0)
    history = get_session_history("bw_user", db_path=isolated_db)
    assert len(history) == 1
    stored = history[0]["sets"][0]
    assert float(stored["weight_kg"]) == pytest.approx(80.0)
    assert int(stored.get("is_bodyweight", 0)) == 1

    # Atomicity: an invalid set must not leave an orphan session behind.
    before = get_session_history("bw_user", db_path=isolated_db)
    before_count = len(before)
    with pytest.raises(ValueError):
        log_workout_session(
            "bw_user",
            [
                {"exercise_id": "bench_press", "muscle_group": "chest", "weight_kg": 60.0, "reps": 8},
                {"exercise_id": "bad", "muscle_group": "chest", "weight_kg": 10.0, "reps": 0},
            ],
            session_date="2026-12-02",
            db_path=isolated_db,
        )
    after = get_session_history("bw_user", db_path=isolated_db)
    assert len(after) == before_count


def test_days_window_bounds_and_min_date(isolated_db: Path, auth_as) -> None:
    import app.main as app_main

    create_user("win_user", "Win User", "mesomorph", 2000, 120.0, db_path=isolated_db)
    with auth_as("win_user"), TestClient(app_main.app) as client:
        for bad_window in (0, 366, 1000000):
            res = client.get(
                "/api/dashboard/win_user",
                params={"date": "2026-12-07", "days_window": bad_window},
            )
            assert res.status_code == 422, (bad_window, res.text)
        res = client.get("/api/dashboard/win_user", params={"date": "0001-01-01"})
        assert res.status_code == 422, res.text
        res = client.get("/api/meals/win_user", params={"start_date": "2026-12-07", "end_date": "2026-01-01"})
        assert res.status_code == 422, res.text
    with pytest.raises(ValueError):
        get_user_analytics("win_user", target_date="2026-12-07", days_window=1000000, db_path=isolated_db)


def test_meal_unit_api_rejection(isolated_db: Path, auth_as) -> None:
    import app.main as app_main

    _seed_mass_and_volume(isolated_db)
    create_user("api_unit", "API Unit", "mesomorph", 2000, 120.0, db_path=isolated_db)
    with auth_as("api_unit"), TestClient(app_main.app) as client:
        ok = client.post(
            "/api/meals",
            json={"user_id": "api_unit", "food_id": "indb_chapati_roti", "quantity": 2.0, "logged_date": "2026-12-01", "unit": "piece"},
        )
        assert ok.status_code == 201, ok.text
        assert ok.json()["quantity"] == pytest.approx(200.0)
        bad = client.post(
            "/api/meals",
            json={"user_id": "api_unit", "food_id": "indb_chapati_roti", "quantity": 250.0, "logged_date": "2026-12-01", "unit": "ml"},
        )
        assert bad.status_code == 422, bad.text


def test_fitness_db_path_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    custom = tmp_path / "custom_env.db"
    monkeypatch.setenv("FITNESS_DB_PATH", str(custom))
    import app.config as app_config

    reloaded = importlib.reload(app_config)
    try:
        assert Path(str(reloaded.DB_PATH)).resolve() == custom.resolve()
    finally:
        if "FITNESS_DB_PATH" in os.environ:
            del os.environ["FITNESS_DB_PATH"]
        importlib.reload(app_config)
