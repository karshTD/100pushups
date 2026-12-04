from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import DB_PATH
from app.db.connection import get_connection, init_db
from app.db.repositories import (
    get_food_logs_by_date_range,
    get_user,
    upsert_catalog_item,
)
from app.services.food_engine import log_meal_item
from app.services.workout_engine import get_session_history, log_workout_session

USER_ID = "user_a"
DISPLAY_NAME = "Utkarsh"
BODY_MODEL_TYPE = "mesomorph"
DAILY_CALORIE_TARGET = 2200
DAILY_PROTEIN_TARGET_G = 120.0

CUSTOM_STAPLES: list[dict[str, Any]] = [
    {
        "food_id": "boneless_chicken_breast",
        "name": "Chicken Breast (Boneless, Raw)",
        "aliases": ["boneless chicken breast", "chicken breast", "raw chicken breast"],
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 120.0,
        "protein_per_base_g": 22.5,
        "carbs_per_base_g": 0.0,
        "fat_per_base_g": 2.6,
        "source": "CUSTOM",
        "priority": 1,
    },
    {
        "food_id": "soya_chunks_raw",
        "name": "Soya Chunks (Dry, Raw)",
        "aliases": ["soya chunks", "soy chunks", "nutrela"],
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 345.0,
        "protein_per_base_g": 52.0,
        "carbs_per_base_g": 33.0,
        "fat_per_base_g": 0.5,
        "source": "CUSTOM",
        "priority": 1,
    },
    {
        "food_id": "whole_eggs_boiled",
        "name": "Whole Eggs (Boiled)",
        "aliases": ["boiled eggs", "whole egg boiled", "boiled egg"],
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
    {
        "food_id": "marinated_butter_chicken_thigh",
        "name": "Marinated Butter Chicken Thigh",
        "aliases": ["butter chicken thigh", "marinated chicken thigh"],
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 215.0,
        "protein_per_base_g": 18.5,
        "carbs_per_base_g": 4.0,
        "fat_per_base_g": 13.5,
        "source": "CUSTOM",
        "priority": 1,
    },
]

# Exact September 1 - October 1, 2026 daily protein intake (grams)
SEPTEMBER_DAILY_PROTEIN: dict[str, float] = {
    "2026-09-01": 123.0,
    "2026-09-02": 118.0,
    "2026-09-03": 121.0,
    "2026-09-04": 103.0,
    "2026-09-05": 115.0,
    "2026-09-06": 119.0,
    "2026-09-07": 118.0,
    "2026-09-08": 145.0,
    "2026-09-09": 115.0,
    "2026-09-10": 120.0,
    "2026-09-11": 171.0,
    "2026-09-12": 70.0,
    "2026-09-13": 60.0,
    "2026-09-14": 60.0,
    "2026-09-15": 59.0,
    "2026-09-16": 210.0,
    "2026-09-17": 85.0,
    "2026-09-18": 65.0,
    "2026-09-19": 162.0,
    "2026-09-20": 155.0,
    "2026-09-21": 113.0,
    "2026-09-22": 115.0,
    "2026-09-23": 78.0,
    "2026-09-24": 140.0,
    "2026-09-28": 138.0,
    "2026-09-29": 169.0,
    "2026-09-30": 138.0,
    "2026-10-01": 133.0,
}

# October - December training day protein targets (respecting Nov 26 - Dec 2 break)
OCT_DEC_DAILY_PROTEIN: dict[str, float] = {
    "2026-10-05": 122.0,
    "2026-10-07": 128.0,
    "2026-10-09": 118.0,
    "2026-10-11": 112.0,
    "2026-10-13": 125.0,
    "2026-10-15": 130.0,
    "2026-10-17": 124.0,
    "2026-10-20": 126.0,
    "2026-10-22": 132.0,
    "2026-10-24": 121.0,
    "2026-10-27": 128.0,
    "2026-10-29": 134.0,
    "2026-10-31": 125.0,
    "2026-11-03": 129.0,
    "2026-11-05": 135.0,
    "2026-11-07": 127.0,
    "2026-11-09": 124.0,
    "2026-11-11": 131.0,
    "2026-11-13": 136.0,
    "2026-11-15": 128.0,
    "2026-11-18": 132.0,
    "2026-11-20": 138.0,
    "2026-11-22": 130.0,
    "2026-11-25": 125.0,
    "2026-12-03": 110.0,
    "2026-12-04": 110.0,
}


def _expand_sets(specs: list[tuple[str, str, float, int, int]]) -> list[dict[str, Any]]:
    sets: list[dict[str, Any]] = []
    for exercise_id, muscle_group, weight_kg, reps, count in specs:
        for _ in range(count):
            sets.append(
                {
                    "exercise_id": exercise_id,
                    "muscle_group": muscle_group,
                    "weight_kg": weight_kg,
                    "reps": reps,
                }
            )
    return sets


WORKOUT_SCHEDULE: list[tuple[str, str, list[tuple[str, str, float, int, int]]]] = [
    # September 2026 baseline (~10 kg DBs / 35-40 kg compounds)
    (
        "2026-09-01",
        "Sept 1 Push",
        [
            ("bench_press", "chest", 35.0, 8, 3),
            ("db_chest_press", "chest", 10.0, 10, 3),
            ("db_shoulder_press", "shoulders", 7.5, 10, 3),
            ("tricep_pushdown", "triceps", 15.0, 12, 3),
        ],
    ),
    (
        "2026-09-03",
        "Sept 3 Pull",
        [
            ("lat_pulldown", "back", 35.0, 10, 3),
            ("barbell_row", "back", 35.0, 8, 3),
            ("db_curl", "biceps", 7.5, 10, 3),
            ("hammer_curl", "biceps", 10.0, 10, 3),
        ],
    ),
    (
        "2026-09-05",
        "Sept 5 Legs",
        [
            ("smith_squat", "legs", 35.0, 8, 3),
            ("leg_press", "legs", 60.0, 10, 3),
            ("romanian_deadlift", "legs", 35.0, 10, 3),
            ("hanging_leg_raise", "core", 0.0, 12, 3),
        ],
    ),
    (
        "2026-09-07",
        "Sept 7 Push",
        [
            ("bench_press", "chest", 37.5, 8, 3),
            ("db_chest_press", "chest", 10.0, 10, 3),
            ("db_shoulder_press", "shoulders", 7.5, 10, 3),
            ("tricep_pushdown", "triceps", 17.5, 12, 3),
        ],
    ),
    (
        "2026-09-09",
        "Sept 9 Pull - 15kg hammer curl",
        [
            ("lat_pulldown", "back", 40.0, 10, 3),
            ("barbell_row", "back", 37.5, 8, 3),
            ("db_curl", "biceps", 7.5, 10, 3),
            ("hammer_curl", "biceps", 15.0, 10, 3),
        ],
    ),
    (
        "2026-09-15",
        "Sept 15 Push-ups & Core",
        [
            ("pushups", "chest", 0.0, 15, 4),
            ("hanging_leg_raise", "core", 0.0, 12, 3),
            ("cable_crunch", "core", 25.0, 15, 3),
        ],
    ),
    (
        "2026-09-17",
        "Sept 17 Push-ups & Core",
        [
            ("pushups", "chest", 0.0, 18, 4),
            ("ab_wheel", "core", 0.0, 12, 3),
            ("cable_crunch", "core", 27.5, 15, 3),
        ],
    ),
    (
        "2026-09-19",
        "Sept 19 Pull",
        [
            ("lat_pulldown", "back", 42.5, 10, 3),
            ("barbell_row", "back", 40.0, 8, 3),
            ("db_curl", "biceps", 10.0, 10, 3),
            ("hammer_curl", "biceps", 15.0, 10, 3),
        ],
    ),
    (
        "2026-09-21",
        "Sept 21 Push",
        [
            ("bench_press", "chest", 40.0, 8, 3),
            ("db_chest_press", "chest", 12.5, 10, 3),
            ("db_shoulder_press", "shoulders", 10.0, 10, 3),
            ("tricep_pushdown", "triceps", 20.0, 12, 3),
        ],
    ),
    (
        "2026-09-22",
        "Sept 22 Pull",
        [
            ("lat_pulldown", "back", 45.0, 10, 3),
            ("barbell_row", "back", 40.0, 8, 3),
            ("db_curl", "biceps", 10.0, 10, 3),
            ("hammer_curl", "biceps", 15.0, 12, 3),
        ],
    ),
    (
        "2026-09-24",
        "Sept 24 Legs",
        [
            ("smith_squat", "legs", 40.0, 8, 3),
            ("leg_press", "legs", 70.0, 10, 3),
            ("romanian_deadlift", "legs", 40.0, 10, 3),
            ("leg_curl", "legs", 25.0, 12, 3),
        ],
    ),
    (
        "2026-09-28",
        "Sept 28 Push - 15kg DB press",
        [
            ("bench_press", "chest", 42.5, 8, 3),
            ("db_chest_press", "chest", 15.0, 10, 3),
            ("db_shoulder_press", "shoulders", 10.0, 10, 3),
            ("tricep_pushdown", "triceps", 20.0, 12, 3),
        ],
    ),
    (
        "2026-09-29",
        "Sept 29 Pull",
        [
            ("lat_pulldown", "back", 45.0, 10, 3),
            ("barbell_row", "back", 42.5, 8, 3),
            ("db_curl", "biceps", 10.0, 12, 3),
            ("hammer_curl", "biceps", 17.5, 10, 3),
        ],
    ),
    # October - November 2026 Progression Arc (3-4x/week PPL up to Nov 25)
    (
        "2026-10-05",
        "Oct 5 Legs",
        [
            ("smith_squat", "legs", 42.5, 8, 3),
            ("leg_press", "legs", 75.0, 10, 3),
            ("romanian_deadlift", "legs", 45.0, 10, 3),
        ],
    ),
    (
        "2026-10-07",
        "Oct 7 Push",
        [
            ("bench_press", "chest", 45.0, 8, 3),
            ("db_chest_press", "chest", 15.0, 10, 3),
            ("db_shoulder_press", "shoulders", 10.0, 10, 3),
            ("tricep_pushdown", "triceps", 22.5, 12, 3),
        ],
    ),
    (
        "2026-10-09",
        "Oct 9 Pull",
        [
            ("lat_pulldown", "back", 47.5, 10, 3),
            ("barbell_row", "back", 45.0, 8, 3),
            ("db_curl", "biceps", 10.0, 12, 3),
            ("hammer_curl", "biceps", 17.5, 10, 3),
        ],
    ),
    (
        "2026-10-11",
        "Oct 11 Push-ups & Core",
        [
            ("pushups", "chest", 0.0, 20, 4),
            ("cable_crunch", "core", 30.0, 15, 3),
        ],
    ),
    (
        "2026-10-13",
        "Oct 13 Legs",
        [
            ("smith_squat", "legs", 45.0, 8, 3),
            ("leg_press", "legs", 80.0, 10, 3),
            ("romanian_deadlift", "legs", 47.5, 10, 3),
        ],
    ),
    (
        "2026-10-15",
        "Oct 15 Push",
        [
            ("bench_press", "chest", 47.5, 8, 3),
            ("db_chest_press", "chest", 15.0, 12, 3),
            ("db_shoulder_press", "shoulders", 10.0, 12, 3),
            ("tricep_pushdown", "triceps", 22.5, 12, 3),
        ],
    ),
    (
        "2026-10-17",
        "Oct 17 Pull",
        [
            ("lat_pulldown", "back", 50.0, 10, 3),
            ("barbell_row", "back", 47.5, 8, 3),
            ("db_curl", "biceps", 10.0, 12, 3),
            ("hammer_curl", "biceps", 17.5, 12, 3),
        ],
    ),
    (
        "2026-10-20",
        "Oct 20 Legs",
        [
            ("smith_squat", "legs", 47.5, 8, 3),
            ("leg_press", "legs", 85.0, 10, 3),
            ("romanian_deadlift", "legs", 50.0, 10, 3),
        ],
    ),
    (
        "2026-10-22",
        "Oct 22 Push",
        [
            ("bench_press", "chest", 50.0, 8, 3),
            ("db_chest_press", "chest", 15.0, 12, 3),
            ("db_shoulder_press", "shoulders", 12.5, 10, 3),
            ("tricep_pushdown", "triceps", 25.0, 12, 3),
        ],
    ),
    (
        "2026-10-24",
        "Oct 24 Pull",
        [
            ("lat_pulldown", "back", 50.0, 10, 3),
            ("barbell_row", "back", 50.0, 8, 3),
            ("db_curl", "biceps", 12.5, 10, 3),
            ("hammer_curl", "biceps", 20.0, 10, 3),
        ],
    ),
    (
        "2026-10-27",
        "Oct 27 Legs",
        [
            ("smith_squat", "legs", 50.0, 8, 3),
            ("leg_press", "legs", 90.0, 10, 3),
            ("romanian_deadlift", "legs", 52.5, 10, 3),
        ],
    ),
    (
        "2026-10-29",
        "Oct 29 Push",
        [
            ("bench_press", "chest", 52.5, 8, 3),
            ("db_chest_press", "chest", 17.5, 10, 3),
            ("db_shoulder_press", "shoulders", 12.5, 10, 3),
            ("tricep_pushdown", "triceps", 25.0, 12, 3),
        ],
    ),
    (
        "2026-10-31",
        "Oct 31 Pull",
        [
            ("lat_pulldown", "back", 52.5, 10, 3),
            ("barbell_row", "back", 50.0, 8, 3),
            ("db_curl", "biceps", 12.5, 10, 3),
            ("hammer_curl", "biceps", 20.0, 10, 3),
        ],
    ),
    (
        "2026-11-03",
        "Nov 3 Legs",
        [
            ("smith_squat", "legs", 52.5, 8, 3),
            ("leg_press", "legs", 95.0, 10, 3),
            ("romanian_deadlift", "legs", 55.0, 10, 3),
        ],
    ),
    (
        "2026-11-05",
        "Nov 5 Push",
        [
            ("bench_press", "chest", 55.0, 8, 3),
            ("db_chest_press", "chest", 17.5, 10, 3),
            ("db_shoulder_press", "shoulders", 12.5, 10, 3),
            ("tricep_pushdown", "triceps", 25.0, 12, 3),
        ],
    ),
    (
        "2026-11-07",
        "Nov 7 Pull",
        [
            ("lat_pulldown", "back", 52.5, 10, 3),
            ("barbell_row", "back", 52.5, 8, 3),
            ("db_curl", "biceps", 12.5, 10, 3),
            ("hammer_curl", "biceps", 20.0, 12, 3),
        ],
    ),
    (
        "2026-11-09",
        "Nov 9 Upper & Core",
        [
            ("bench_press", "chest", 55.0, 8, 3),
            ("cable_crunch", "core", 32.5, 15, 3),
        ],
    ),
    (
        "2026-11-11",
        "Nov 11 Legs",
        [
            ("smith_squat", "legs", 55.0, 8, 3),
            ("leg_press", "legs", 100.0, 10, 3),
            ("romanian_deadlift", "legs", 57.5, 10, 3),
        ],
    ),
    (
        "2026-11-13",
        "Nov 13 Push",
        [
            ("bench_press", "chest", 57.5, 8, 3),
            ("db_chest_press", "chest", 17.5, 10, 3),
            ("db_shoulder_press", "shoulders", 12.5, 10, 3),
            ("tricep_pushdown", "triceps", 25.0, 12, 3),
        ],
    ),
    (
        "2026-11-15",
        "Nov 15 Pull",
        [
            ("lat_pulldown", "back", 55.0, 10, 3),
            ("barbell_row", "back", 55.0, 8, 3),
            ("db_curl", "biceps", 12.5, 10, 3),
            ("hammer_curl", "biceps", 22.5, 10, 3),
        ],
    ),
    (
        "2026-11-18",
        "Nov 18 Legs",
        [
            ("smith_squat", "legs", 57.5, 8, 3),
            ("leg_press", "legs", 105.0, 10, 3),
            ("romanian_deadlift", "legs", 60.0, 10, 3),
        ],
    ),
    (
        "2026-11-20",
        "Nov 20 Push",
        [
            ("bench_press", "chest", 60.0, 6, 3),
            ("db_chest_press", "chest", 17.5, 10, 3),
            ("db_shoulder_press", "shoulders", 12.5, 10, 3),
            ("tricep_pushdown", "triceps", 25.0, 12, 3),
        ],
    ),
    (
        "2026-11-22",
        "Nov 22 Pull",
        [
            ("lat_pulldown", "back", 55.0, 10, 3),
            ("barbell_row", "back", 55.0, 8, 3),
            ("db_curl", "biceps", 12.5, 12, 3),
            ("hammer_curl", "biceps", 22.5, 10, 3),
        ],
    ),
    (
        "2026-11-25",
        "Nov 25 Legs",
        [
            ("smith_squat", "legs", 60.0, 8, 3),
            ("leg_press", "legs", 110.0, 10, 3),
            ("romanian_deadlift", "legs", 60.0, 10, 3),
        ],
    ),
    # Break: Nov 26 - Dec 2, 2026
    # Resumed Dec 3 - Dec 4, 2026 at current working weights
    (
        "2026-12-03",
        "Dec 3 Push (Resumed after break)",
        [
            ("bench_press", "chest", 60.0, 6, 3),
            ("db_chest_press", "chest", 17.5, 10, 3),
            ("db_shoulder_press", "shoulders", 12.5, 10, 3),
            ("tricep_pushdown", "triceps", 25.0, 12, 3),
        ],
    ),
    (
        "2026-12-04",
        "Dec 4 Pull, Chest & Legs",
        [
            ("bench_press", "chest", 60.0, 8, 3),
            ("smith_squat", "legs", 60.0, 8, 3),
            ("lat_pulldown", "back", 55.0, 10, 3),
            ("barbell_row", "back", 55.0, 8, 3),
            ("db_curl", "biceps", 12.5, 12, 3),
            ("hammer_curl", "biceps", 22.5, 10, 3),
        ],
    ),
]


def _ensure_utkarsh_user(db_path: Path) -> None:
    existing = get_user(USER_ID, db_path=db_path)
    conn = get_connection(db_path)
    try:
        if existing is None:
            conn.execute(
                """
                INSERT INTO users (
                    user_id, display_name, body_model_type,
                    daily_calorie_target, daily_protein_target_g, created_at
                ) VALUES (?, ?, ?, ?, ?, datetime('now'));
                """,
                (
                    USER_ID,
                    DISPLAY_NAME,
                    BODY_MODEL_TYPE,
                    DAILY_CALORIE_TARGET,
                    DAILY_PROTEIN_TARGET_G,
                ),
            )
        else:
            conn.execute(
                """
                UPDATE users
                SET display_name = ?,
                    body_model_type = ?,
                    daily_calorie_target = ?,
                    daily_protein_target_g = ?
                WHERE user_id = ?;
                """,
                (
                    DISPLAY_NAME,
                    BODY_MODEL_TYPE,
                    DAILY_CALORIE_TARGET,
                    DAILY_PROTEIN_TARGET_G,
                    USER_ID,
                ),
            )
        conn.commit()
    finally:
        conn.close()


def _log_exact_daily_protein(logged_date: str, target_protein_g: float, db_path: Path) -> None:
    egg_count = 3.0 if target_protein_g >= 80.0 else 2.0
    egg_protein = round(egg_count * 6.3, 2)
    log_meal_item(
        USER_ID,
        "whole_eggs_boiled",
        egg_count,
        logged_date=logged_date,
        db_path=db_path,
    )

    remaining = round(target_protein_g - egg_protein, 2)
    if target_protein_g >= 140.0:
        soya_g = 50.0
        soya_protein = round((soya_g / 100.0) * 52.0, 2)
        log_meal_item(
            USER_ID,
            "soya_chunks_raw",
            soya_g,
            logged_date=logged_date,
            db_path=db_path,
        )
        remaining = round(remaining - soya_protein, 2)
    elif target_protein_g >= 115.0:
        thigh_g = 150.0
        thigh_protein = round((thigh_g / 100.0) * 18.5, 2)
        log_meal_item(
            USER_ID,
            "marinated_butter_chicken_thigh",
            thigh_g,
            logged_date=logged_date,
            db_path=db_path,
        )
        remaining = round(remaining - thigh_protein, 2)

    chicken_qty = round(remaining / 0.225, 2)
    # Adjust by 0.01g if rounding shifts computed_protein_g by 0.01g
    for delta in (0.0, 0.01, -0.01, 0.02, -0.02):
        candidate = round(chicken_qty + delta, 2)
        if round(candidate * 0.225, 2) == remaining:
            chicken_qty = candidate
            break

    log_meal_item(
        USER_ID,
        "boneless_chicken_breast",
        chicken_qty,
        logged_date=logged_date,
        db_path=db_path,
    )


def seed_history(db_path: Path = DB_PATH) -> dict[str, int]:
    init_db(db_path)
    _ensure_utkarsh_user(db_path)

    for staple in CUSTOM_STAPLES:
        upsert_catalog_item(staple, db_path=db_path)

    existing_food_dates = {
        row["logged_date"]
        for row in get_food_logs_by_date_range(
            USER_ID,
            "2026-09-01",
            "2026-12-04",
            db_path=db_path,
        )
    }

    all_daily_protein = {**SEPTEMBER_DAILY_PROTEIN, **OCT_DEC_DAILY_PROTEIN}
    food_days_inserted = 0
    for day_str in sorted(all_daily_protein.keys()):
        if day_str in existing_food_dates:
            continue
        _log_exact_daily_protein(day_str, all_daily_protein[day_str], db_path)
        food_days_inserted += 1

    existing_session_dates = {
        session["session_date"]
        for session in get_session_history(
            USER_ID,
            start_date="2026-09-01",
            end_date="2026-12-04",
            db_path=db_path,
        )
    }

    sessions_inserted = 0
    for session_date, notes, set_specs in WORKOUT_SCHEDULE:
        if session_date in existing_session_dates:
            continue
        log_workout_session(
            USER_ID,
            _expand_sets(set_specs),
            session_date=session_date,
            notes=notes,
            db_path=db_path,
        )
        sessions_inserted += 1

    return {
        "staples_upserted": len(CUSTOM_STAPLES),
        "food_days_inserted": food_days_inserted,
        "sessions_inserted": sessions_inserted,
    }


if __name__ == "__main__":
    summary = seed_history()
    print(f"Seeded history for {USER_ID} ({DISPLAY_NAME}): {summary}")
