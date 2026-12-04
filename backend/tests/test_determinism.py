from __future__ import annotations

import sys
from datetime import date, timedelta
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.config as app_config
import app.db.connection as db_connection
import app.db.repositories as repositories
from app.db.repositories import create_user, upsert_catalog_item
from app.services.analytics_service import get_user_analytics
from app.services.food_engine import calculate_macros, log_meal_item, search_foods
from app.services.workout_engine import log_workout_session


@pytest.fixture()
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db_path = tmp_path / "determinism_test.db"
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

    orig_init_db(db_path)
    return db_path


def _seed_chicken_items(db_path: Path) -> None:
    upsert_catalog_item(
        {
            "food_id": "chicken_curry_generic",
            "name": "Chicken Curry (Generic)",
            "aliases": ["chicken curry", "curry chicken"],
            "category": "cooked",
            "base_unit": "g",
            "base_amount": 100.0,
            "calories_per_base": 190.0,
            "protein_per_base_g": 14.0,
            "carbs_per_base_g": 8.0,
            "fat_per_base_g": 11.0,
            "source": "INDB_COOKED",
            "priority": 0,
        },
        db_path=db_path,
    )
    upsert_catalog_item(
        {
            "food_id": "chicken_breast_boneless",
            "name": "Chicken Breast (Boneless)",
            "aliases": ["boneless chicken breast", "chicken breast"],
            "category": "custom_staple",
            "base_unit": "g",
            "base_amount": 100.0,
            "calories_per_base": 165.0,
            "protein_per_base_g": 31.0,
            "carbs_per_base_g": 0.0,
            "fat_per_base_g": 3.6,
            "source": "CUSTOM",
            "priority": 1,
        },
        db_path=db_path,
    )


def test_catalog_priority_and_macro_scaling(isolated_db: Path) -> None:
    _seed_chicken_items(isolated_db)

    results = search_foods("chicken", db_path=isolated_db)
    assert len(results) >= 2
    assert results[0]["food_id"] == "chicken_breast_boneless"
    assert results[0]["priority"] == 1
    assert results[1]["food_id"] == "chicken_curry_generic"

    macros = calculate_macros("chicken_breast_boneless", 150.0, db_path=isolated_db)
    assert macros["calories"] == 247.5
    assert macros["protein_g"] == 46.5
    assert macros["carbs_g"] == 0.0
    assert macros["fat_g"] == 5.4
    assert macros["quantity"] == 150.0


@pytest.mark.parametrize(
    ("food_id", "quantity"),
    [
        ("chicken_breast_boneless", 0.0),
        ("chicken_breast_boneless", -25.0),
        ("nonexistent_food", 100.0),
    ],
)
def test_calculate_macros_invalid_inputs_raise_value_error(
    isolated_db: Path,
    food_id: str,
    quantity: float,
) -> None:
    _seed_chicken_items(isolated_db)
    with pytest.raises(ValueError):
        calculate_macros(food_id, quantity, db_path=isolated_db)


def test_monotonic_session_numbers_and_volume(isolated_db: Path) -> None:
    create_user(
        "athlete_1",
        "Athlete One",
        "standard",
        2400,
        160.0,
        db_path=isolated_db,
    )

    session_1 = log_workout_session(
        "athlete_1",
        [
            {"exercise_id": "bench_press", "muscle_group": "Chest", "weight_kg": 80.0, "reps": 8},
            {"exercise_id": "incline_db", "muscle_group": "chest", "weight_kg": 25.0, "reps": 10},
        ],
        session_date="2026-01-10",
        db_path=isolated_db,
    )
    session_2 = log_workout_session(
        "athlete_1",
        [
            {"exercise_id": "squat", "muscle_group": "Legs", "weight_kg": 100.0, "reps": 5},
            {"exercise_id": "calf_raise", "muscle_group": "legs", "weight_kg": 40.0, "reps": 15},
        ],
        session_date="2026-01-12",
        db_path=isolated_db,
    )

    assert session_1["session_number"] == 1
    assert session_1["total_volume_kg"] == round(80.0 * 8 + 25.0 * 10, 2)
    assert session_2["session_number"] == 2
    assert session_2["total_volume_kg"] == round(100.0 * 5 + 40.0 * 15, 2)


def test_analytics_heatmap_streak_and_progression(isolated_db: Path) -> None:
    _seed_chicken_items(isolated_db)
    create_user(
        "athlete_2",
        "Athlete Two",
        "standard",
        2000,
        150.0,
        db_path=isolated_db,
    )

    start = date(2026, 1, 1)
    # 21 consecutive active days: 2026-01-01 through 2026-01-21
    for offset in range(21):
        day_str = (start + timedelta(days=offset)).isoformat()
        log_meal_item(
            "athlete_2",
            "chicken_breast_boneless",
            100.0,
            logged_date=day_str,
            db_path=isolated_db,
        )

    # Day 1 workout (outside 7-day window ending 2026-01-21, inside full progression)
    log_workout_session(
        "athlete_2",
        [{"exercise_id": "ohp", "muscle_group": "shoulders", "weight_kg": 40.0, "reps": 10}],
        session_date="2026-01-01",
        db_path=isolated_db,
    )
    # Within 7-day window [2026-01-15 .. 2026-01-21]:
    # chest -> 2 sessions (peak), back -> 1 session (active), legs -> 0 sessions (rested)
    log_workout_session(
        "athlete_2",
        [{"exercise_id": "bench_press", "muscle_group": "chest", "weight_kg": 80.0, "reps": 5}],
        session_date="2026-01-17",
        db_path=isolated_db,
    )
    log_workout_session(
        "athlete_2",
        [
            {"exercise_id": "bench_press", "muscle_group": "chest", "weight_kg": 85.0, "reps": 5},
            {"exercise_id": "barbell_row", "muscle_group": "back", "weight_kg": 70.0, "reps": 8},
        ],
        session_date="2026-01-20",
        db_path=isolated_db,
    )

    day_1_analytics = get_user_analytics(
        "athlete_2",
        target_date="2026-01-01",
        days_window=7,
        db_path=isolated_db,
    )
    assert day_1_analytics["streak"]["streak_days"] == 1
    assert day_1_analytics["streak"]["shade_tier"] == 0
    assert day_1_analytics["streak"]["tier_label"] == "spark"

    day_21_analytics = get_user_analytics(
        "athlete_2",
        target_date="2026-01-21",
        days_window=7,
        db_path=isolated_db,
    )
    heatmap = day_21_analytics["muscle_heatmap"]
    assert heatmap["legs"] == {"hits": 0, "status": "rested", "color": "#3b82f6"}
    assert heatmap["back"] == {"hits": 1, "status": "active", "color": "#ef4444"}
    assert heatmap["chest"] == {"hits": 2, "status": "peak", "color": "#991b1b"}

    assert day_21_analytics["streak"]["streak_days"] == 21
    assert day_21_analytics["streak"]["shade_tier"] == 1
    assert day_21_analytics["streak"]["tier_label"] == "ember"

    progression = day_21_analytics["progression"]
    by_session = progression["by_session"]
    by_week = progression["by_week"]

    assert [s["session_number"] for s in by_session] == [1, 2, 3]
    assert [w["week"] for w in by_week] == ["2026-W01", "2026-W03", "2026-W04"]
    assert sum(w["session_count"] for w in by_week) == len(by_session)
    assert round(sum(s["total_volume_kg"] for s in by_session), 2) == 1785.0
    assert round(sum(w["total_volume_kg"] for w in by_week), 2) == 1785.0
    assert progression["total_volume_kg"] == 1785.0
