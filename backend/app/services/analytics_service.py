from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any

from app.config import DB_PATH
from app.db.repositories import (
    get_food_logs_by_date_range,
    get_user,
    get_workout_sets_by_date_range,
)
from app.services.food_engine import format_meal_log_row
from app.services.macro_utils import fallback_macro_g
from app.services.workout_engine import get_session_history

MIN_API_DATE = "1970-01-01"
MAX_DAYS_WINDOW = 365

CORE_MUSCLE_GROUPS: tuple[str, ...] = (
    "chest",
    "back",
    "legs",
    "shoulders",
    "biceps",
    "triceps",
    "core",
)

STREAK_TIER_LABELS: tuple[str, ...] = ("spark", "ember", "blaze", "inferno")


def _classify_heatmap_hits(hits: int) -> dict[str, Any]:
    if hits <= 0:
        return {"hits": 0, "status": "rested", "color": "#3b82f6"}
    if hits == 1:
        return {"hits": 1, "status": "active", "color": "#ef4444"}
    return {"hits": hits, "status": "peak", "color": "#991b1b"}


def _row_macro_g(row: dict[str, Any], computed_key: str, per_base_key: str) -> float:
    return fallback_macro_g(row, computed_key, per_base_key)


def _build_nutrition_summary(
    user: dict[str, Any],
    day_logs: list[dict[str, Any]],
    target_date: str,
) -> dict[str, Any]:
    consumed_calories = round(sum(float(row["computed_calories"]) for row in day_logs), 2)
    consumed_protein_g = round(sum(float(row["computed_protein_g"]) for row in day_logs), 2)
    consumed_carbs_g = round(
        sum(_row_macro_g(row, "computed_carbs_g", "carbs_per_base_g") for row in day_logs),
        2,
    )
    consumed_fat_g = round(
        sum(_row_macro_g(row, "computed_fat_g", "fat_per_base_g") for row in day_logs),
        2,
    )

    target_calories = float(user["daily_calorie_target"])
    target_protein_g = float(user["daily_protein_target_g"])
    raw_carbs = user.get("daily_carbs_target_g")
    raw_fat = user.get("daily_fat_target_g")
    target_carbs_g = float(raw_carbs) if raw_carbs is not None else 240.0
    target_fat_g = float(raw_fat) if raw_fat is not None else 65.0

    remaining_calories = round(max(0.0, target_calories - consumed_calories), 2)
    remaining_protein_g = round(max(0.0, target_protein_g - consumed_protein_g), 2)
    remaining_carbs_g = round(max(0.0, target_carbs_g - consumed_carbs_g), 2)
    remaining_fat_g = round(max(0.0, target_fat_g - consumed_fat_g), 2)

    calorie_completion_pct = (
        round((consumed_calories / target_calories) * 100.0, 2) if target_calories > 0 else 0.0
    )
    protein_completion_pct = (
        round((consumed_protein_g / target_protein_g) * 100.0, 2) if target_protein_g > 0 else 0.0
    )
    carbs_completion_pct = (
        round((consumed_carbs_g / target_carbs_g) * 100.0, 2) if target_carbs_g > 0 else 0.0
    )
    fat_completion_pct = (
        round((consumed_fat_g / target_fat_g) * 100.0, 2) if target_fat_g > 0 else 0.0
    )

    return {
        "target_date": target_date,
        "target_calories": int(user["daily_calorie_target"]),
        "consumed_calories": consumed_calories,
        "remaining_calories": remaining_calories,
        "calorie_completion_pct": calorie_completion_pct,
        "target_protein_g": round(target_protein_g, 2),
        "consumed_protein_g": consumed_protein_g,
        "remaining_protein_g": remaining_protein_g,
        "protein_completion_pct": protein_completion_pct,
        "target_carbs_g": round(target_carbs_g, 2),
        "consumed_carbs_g": consumed_carbs_g,
        "remaining_carbs_g": remaining_carbs_g,
        "carbs_completion_pct": carbs_completion_pct,
        "target_fat_g": round(target_fat_g, 2),
        "consumed_fat_g": consumed_fat_g,
        "remaining_fat_g": remaining_fat_g,
        "fat_completion_pct": fat_completion_pct,
        "meal_count": len(day_logs),
    }


def _build_muscle_heatmap(
    window_sets: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    sessions_per_muscle: dict[str, set[str]] = {group: set() for group in CORE_MUSCLE_GROUPS}

    for row in window_sets:
        muscle = str(row["muscle_group"]).strip().lower()
        if not muscle:
            continue
        sessions_per_muscle.setdefault(muscle, set()).add(str(row["session_id"]))

    extra_groups = sorted(group for group in sessions_per_muscle if group not in CORE_MUSCLE_GROUPS)
    ordered_groups = [*CORE_MUSCLE_GROUPS, *extra_groups]

    return {
        group: _classify_heatmap_hits(len(sessions_per_muscle[group]))
        for group in ordered_groups
    }


def resolve_streak_tier(streak_points: int) -> dict[str, Any]:
    """Map streak_points to non-linear flame tier metadata."""
    if streak_points < 20:
        shade_tier, tier_label, next_tier_label, next_tier_points = 0, "spark", "ember", 20
    elif streak_points < 60:
        shade_tier, tier_label, next_tier_label, next_tier_points = 1, "ember", "blaze", 60
    elif streak_points < 120:
        shade_tier, tier_label, next_tier_label, next_tier_points = 2, "blaze", "inferno", 120
    else:
        shade_tier, tier_label, next_tier_label, next_tier_points = 3, "inferno", None, None

    points_to_next_tier = (
        max(0, next_tier_points - streak_points) if next_tier_points is not None else 0
    )
    return {
        "shade_tier": shade_tier,
        "tier_label": tier_label,
        "next_tier_label": next_tier_label,
        "next_tier_points": next_tier_points,
        "points_to_next_tier": points_to_next_tier,
    }


def _build_streak_summary(
    food_logs: list[dict[str, Any]],
    workout_sets: list[dict[str, Any]],
    target_dt: date,
) -> dict[str, Any]:
    food_dates: set[date] = {date.fromisoformat(str(row["logged_date"])) for row in food_logs}
    workout_dates: set[date] = {date.fromisoformat(str(row["session_date"])) for row in workout_sets}
    active_dates = food_dates | workout_dates

    active_today = target_dt in active_dates
    yesterday_dt = target_dt - timedelta(days=1)

    if active_today:
        cursor: date | None = target_dt
    elif yesterday_dt in active_dates:
        cursor = yesterday_dt
    else:
        # 2-day inactivity gap resets both streak_days and streak_points to 0.
        cursor = None

    streak_days = 0
    streak_points = 0
    while cursor is not None and cursor in active_dates:
        streak_days += 1
        streak_points += (1 if cursor in food_dates else 0) + (1 if cursor in workout_dates else 0)
        cursor -= timedelta(days=1)

    tier_info = resolve_streak_tier(streak_points)

    return {
        "streak_days": streak_days,
        "streak_points": streak_points,
        **tier_info,
        "active_today": active_today,
    }


def _build_progression_summary(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    by_session = [
        {
            "session_number": session["session_number"],
            "session_date": session["session_date"],
            "max_weight_kg": session["max_weight_kg"],
            "total_volume_kg": session["total_volume_kg"],
            "set_count": session["set_count"],
        }
        for session in sessions
    ]

    weekly_buckets: dict[tuple[int, int], list[dict[str, Any]]] = {}
    for item in by_session:
        iso = date.fromisoformat(item["session_date"]).isocalendar()
        weekly_buckets.setdefault((iso.year, iso.week), []).append(item)

    by_week = [
        {
            "week": f"{year}-W{week:02d}",
            "session_count": len(group),
            "max_weight_kg": round(max(entry["max_weight_kg"] for entry in group), 2),
            "total_volume_kg": round(sum(entry["total_volume_kg"] for entry in group), 2),
        }
        for (year, week), group in sorted(weekly_buckets.items())
    ]

    total_volume_kg = round(sum(entry["total_volume_kg"] for entry in by_session), 2)
    return {
        "by_session": by_session,
        "by_week": by_week,
        "total_sessions": len(by_session),
        "total_volume_kg": total_volume_kg,
    }


def get_user_analytics(
    user_id: str,
    target_date: str | None = None,
    days_window: int = 7,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Compute deterministic nutrition, heatmap, streak, and progression telemetry for user_id."""
    user = get_user(user_id, db_path=db_path)
    if user is None:
        raise ValueError(f"User '{user_id}' not found.")

    if isinstance(days_window, bool) or not isinstance(days_window, int):
        raise ValueError("days_window must be an integer >= 1.")
    if days_window < 1 or days_window > MAX_DAYS_WINDOW:
        raise ValueError(f"days_window must be an integer between 1 and {MAX_DAYS_WINDOW}.")

    resolved_target_date = (
        date.today().isoformat() if target_date is None else str(target_date).strip()
    )
    if resolved_target_date < MIN_API_DATE:
        raise ValueError(f"Dates before {MIN_API_DATE} are not supported.")
    target_dt = date.fromisoformat(resolved_target_date)
    if target_dt > date.today():
        raise ValueError(f"Future target_date '{resolved_target_date}' is not allowed.")
    try:
        window_start_date = (target_dt - timedelta(days=days_window - 1)).isoformat()
    except OverflowError as exc:
        raise ValueError(f"days_window {days_window} is out of range for {resolved_target_date}.") from exc
    if window_start_date < MIN_API_DATE:
        raise ValueError(f"Dates before {MIN_API_DATE} are not supported.")

    day_food_logs = get_food_logs_by_date_range(
        user_id,
        resolved_target_date,
        resolved_target_date,
        db_path=db_path,
    )
    window_workout_sets = get_workout_sets_by_date_range(
        user_id,
        window_start_date,
        resolved_target_date,
        db_path=db_path,
    )

    all_food_logs_to_target = get_food_logs_by_date_range(
        user_id,
        "1970-01-01",
        resolved_target_date,
        db_path=db_path,
    )
    all_workout_sets_to_target = get_workout_sets_by_date_range(
        user_id,
        "1970-01-01",
        resolved_target_date,
        db_path=db_path,
    )

    session_history = get_session_history(
        user_id,
        end_date=resolved_target_date,
        db_path=db_path,
    )
    logged_meals = [format_meal_log_row(row) for row in reversed(day_food_logs)]

    return {
        "user_id": user_id,
        "display_name": user["display_name"],
        "body_model_type": user["body_model_type"],
        "target_date": resolved_target_date,
        "days_window": days_window,
        "nutrition": _build_nutrition_summary(user, day_food_logs, resolved_target_date),
        "logged_meals": logged_meals,
        "muscle_heatmap": _build_muscle_heatmap(window_workout_sets),
        "streak": _build_streak_summary(
            all_food_logs_to_target,
            all_workout_sets_to_target,
            target_dt,
        ),
        "progression": _build_progression_summary(session_history),
    }


def compare_users(
    user_id_a: str,
    user_id_b: str,
    target_date: str | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Compare two users' telemetry deterministically for the same target_date."""
    resolved_target_date = (
        date.today().isoformat() if target_date is None else str(target_date).strip()
    )
    if resolved_target_date < MIN_API_DATE:
        raise ValueError(f"Dates before {MIN_API_DATE} are not supported.")
    if date.fromisoformat(resolved_target_date) > date.today():
        raise ValueError(f"Future target_date '{resolved_target_date}' is not allowed.")

    user_a = get_user_analytics(user_id_a, target_date=resolved_target_date, db_path=db_path)
    user_b = get_user_analytics(user_id_b, target_date=resolved_target_date, db_path=db_path)

    deltas = {
        "calories_diff": round(
            user_a["nutrition"]["consumed_calories"] - user_b["nutrition"]["consumed_calories"],
            2,
        ),
        "protein_diff_g": round(
            user_a["nutrition"]["consumed_protein_g"] - user_b["nutrition"]["consumed_protein_g"],
            2,
        ),
        "streak_diff_days": user_a["streak"]["streak_days"] - user_b["streak"]["streak_days"],
        "total_volume_diff_kg": round(
            user_a["progression"]["total_volume_kg"] - user_b["progression"]["total_volume_kg"],
            2,
        ),
    }

    return {
        "target_date": resolved_target_date,
        "user_a": user_a,
        "user_b": user_b,
        "deltas": deltas,
    }
