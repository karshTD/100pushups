from __future__ import annotations

import math
from datetime import date
from pathlib import Path
from typing import Any

from app.config import DB_PATH
from app.db.repositories import (
    create_workout_session_with_sets,
    get_user,
    get_workout_sets_by_date_range,
)

MIN_API_DATE = "1970-01-01"


def _coerce_is_bodyweight(raw: Any) -> bool:
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        return bool(raw)
    if isinstance(raw, str):
        return raw.strip().lower() in ("1", "true", "yes", "y", "bodyweight", "bw")
    return False


def _validate_and_normalize_set(raw_set: Any, index: int) -> dict[str, Any]:
    if not isinstance(raw_set, dict):
        raise ValueError(f"Set at index {index} must be a dict.")

    exercise_id = str(raw_set.get("exercise_id") or "").strip()
    if not exercise_id:
        raise ValueError(f"Set at index {index} requires a non-empty exercise_id.")

    muscle_group = str(raw_set.get("muscle_group") or "").strip().lower()
    if not muscle_group:
        raise ValueError(f"Set at index {index} requires a non-empty muscle_group.")

    raw_weight = raw_set.get("weight_kg")
    if isinstance(raw_weight, bool) or not isinstance(raw_weight, (int, float)):
        raise ValueError(f"Set at index {index} requires a numeric weight_kg.")
    weight_kg = float(raw_weight)
    if not math.isfinite(weight_kg) or weight_kg < 0:
        raise ValueError(f"Set at index {index} requires weight_kg >= 0.")

    raw_reps = raw_set.get("reps")
    if isinstance(raw_reps, bool) or not isinstance(raw_reps, int) or raw_reps <= 0:
        raise ValueError(f"Set at index {index} requires an integer reps > 0.")

    is_bodyweight = _coerce_is_bodyweight(raw_set.get("is_bodyweight", False))
    # A zero load is only meaningful as an explicit bodyweight set.
    if weight_kg == 0 and not is_bodyweight:
        is_bodyweight = True

    return {
        "exercise_id": exercise_id,
        "muscle_group": muscle_group,
        "weight_kg": weight_kg,
        "reps": raw_reps,
        "is_bodyweight": is_bodyweight,
    }


def log_workout_session(
    user_id: str,
    sets: list[dict[str, Any]],
    session_date: str | None = None,
    notes: str | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Append a monotonically numbered workout session and its validated sets for user_id."""
    user = get_user(user_id, db_path=db_path)
    if user is None:
        raise ValueError(f"User '{user_id}' not found.")

    if not isinstance(sets, list) or not sets:
        raise ValueError("sets must be a non-empty list.")

    # Validate every set before creating the session so invalid input leaves no orphan session.
    normalized_sets = [_validate_and_normalize_set(item, idx) for idx, item in enumerate(sets)]

    resolved_date = date.today().isoformat() if session_date is None else str(session_date).strip()
    if resolved_date < MIN_API_DATE:
        raise ValueError(f"Dates before {MIN_API_DATE} are not supported.")
    parsed_date = date.fromisoformat(resolved_date)
    if parsed_date > date.today():
        raise ValueError(f"Future session_date '{resolved_date}' is not allowed.")

    # Resolve bodyweight loads deterministically against the user's stored body weight.
    try:
        user_bodyweight = float(user.get("weight_kg") or 0.0)
    except (TypeError, ValueError):
        user_bodyweight = 0.0
    if user_bodyweight <= 0:
        user_bodyweight = 0.0
    for item in normalized_sets:
        if item.get("is_bodyweight") and item["weight_kg"] == 0 and user_bodyweight > 0:
            item["weight_kg"] = round(user_bodyweight, 2)

    # Single atomic transaction: session + all sets commit together, else rollback.
    session = create_workout_session_with_sets(
        user_id=user_id,
        session_date=resolved_date,
        normalized_sets=normalized_sets,
        notes=notes,
        db_path=db_path,
    )

    total_volume_kg = round(
        sum(float(item["weight_kg"]) * int(item["reps"]) for item in normalized_sets),
        2,
    )

    return {
        "session_id": session["session_id"],
        "user_id": user_id,
        "session_number": session["session_number"],
        "session_date": session["session_date"],
        "sets_logged": len(normalized_sets),
        "total_volume_kg": total_volume_kg,
    }


def get_session_history(
    user_id: str,
    start_date: str | None = None,
    end_date: str | None = None,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    """Return user-scoped workout sessions grouped chronologically by session_number."""
    if get_user(user_id, db_path=db_path) is None:
        raise ValueError(f"User '{user_id}' not found.")

    resolved_start = "1970-01-01" if start_date is None else str(start_date).strip()
    resolved_end = date.today().isoformat() if end_date is None else str(end_date).strip()
    start_dt = date.fromisoformat(resolved_start)
    end_dt = date.fromisoformat(resolved_end)
    if resolved_start < MIN_API_DATE or resolved_end < MIN_API_DATE:
        raise ValueError(f"Dates before {MIN_API_DATE} are not supported.")
    if start_dt > end_dt:
        raise ValueError(
            f"Invalid date range: start_date '{resolved_start}' is after end_date '{resolved_end}'."
        )

    rows = get_workout_sets_by_date_range(
        user_id,
        resolved_start,
        resolved_end,
        db_path=db_path,
    )

    grouped: dict[tuple[int, str], dict[str, Any]] = {}
    for row in rows:
        key = (int(row["session_number"]), str(row["session_id"]))
        bucket = grouped.get(key)
        if bucket is None:
            bucket = {
                "session_id": row["session_id"],
                "user_id": user_id,
                "session_number": int(row["session_number"]),
                "session_date": row["session_date"],
                "sets": [],
                "set_count": 0,
                "total_volume_kg": 0.0,
                "max_weight_kg": 0.0,
                "_muscles": set(),
            }
            grouped[key] = bucket

        weight_kg = float(row["weight_kg"])
        reps = int(row["reps"])
        muscle_group = str(row["muscle_group"]).strip().lower()

        bucket["sets"].append(row)
        bucket["set_count"] += 1
        bucket["total_volume_kg"] += weight_kg * reps
        if weight_kg > bucket["max_weight_kg"]:
            bucket["max_weight_kg"] = weight_kg
        if muscle_group:
            bucket["_muscles"].add(muscle_group)

    sessions: list[dict[str, Any]] = []
    for key in sorted(grouped.keys(), key=lambda item: (grouped[item]["session_date"], item[0])):
        bucket = grouped[key]
        muscles = sorted(bucket.pop("_muscles"))
        bucket["total_volume_kg"] = round(bucket["total_volume_kg"], 2)
        bucket["max_weight_kg"] = round(bucket["max_weight_kg"], 2)
        bucket["muscle_groups"] = muscles
        sessions.append(bucket)

    return sessions
