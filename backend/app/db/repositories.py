from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from app.config import DB_PATH
from app.db.connection import get_connection


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@contextmanager
def _db_session(db_path: Path = DB_PATH) -> Iterator[sqlite3.Connection]:
    conn = get_connection(db_path)
    try:
        yield conn
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Profile management (unscoped)
# ---------------------------------------------------------------------------


def _parse_weekly_schedule(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            import json as _json

            parsed = _json.loads(text)
            return parsed if isinstance(parsed, dict) else text
        except Exception:
            return text
    return value


def _serialize_weekly_schedule(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, dict):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, str):
        text = value.strip()
        return text or None
    return json.dumps(value, ensure_ascii=False)


def _normalize_user_row(row: dict[str, Any]) -> dict[str, Any]:
    if "weekly_schedule" in row:
        row["weekly_schedule"] = _parse_weekly_schedule(row.get("weekly_schedule"))
    return row


def create_user(
    user_id: str,
    display_name: str,
    body_model_type: str,
    daily_calorie_target: int,
    daily_protein_target_g: float,
    db_path: Path = DB_PATH,
    daily_carbs_target_g: float = 240.0,
    daily_fat_target_g: float = 65.0,
    weight_kg: float | None = None,
    height_cm: float | None = None,
    age: int | None = None,
    body_fat_pct: float | None = None,
    training_goal: str | None = None,
    routine_name: str | None = None,
    days_per_week: int | None = None,
    weekly_schedule: dict[str, Any] | str | None = None,
    notes: str | None = None,
) -> dict[str, Any]:
    """Create a user profile and return the inserted record."""
    created_at = _utc_now_iso()
    with _db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO users (
                user_id, display_name, body_model_type,
                daily_calorie_target, daily_protein_target_g,
                daily_carbs_target_g, daily_fat_target_g,
                weight_kg, height_cm, age, body_fat_pct,
                training_goal, routine_name, days_per_week,
                weekly_schedule, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                user_id,
                display_name,
                body_model_type,
                int(daily_calorie_target),
                float(daily_protein_target_g),
                float(daily_carbs_target_g),
                float(daily_fat_target_g),
                float(weight_kg) if weight_kg is not None else None,
                float(height_cm) if height_cm is not None else None,
                int(age) if age is not None else None,
                float(body_fat_pct) if body_fat_pct is not None else None,
                str(training_goal).strip() if training_goal is not None and str(training_goal).strip() else None,
                str(routine_name).strip() if routine_name is not None and str(routine_name).strip() else None,
                int(days_per_week) if days_per_week is not None else None,
                _serialize_weekly_schedule(weekly_schedule),
                str(notes) if notes is not None else None,
                created_at,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM users WHERE user_id = ?;",
            (user_id,),
        ).fetchone()
    return _normalize_user_row(dict(row))


def update_user(
    user_id: str,
    *,
    display_name: str | None = None,
    body_model_type: str | None = None,
    daily_calorie_target: int | None = None,
    daily_protein_target_g: float | None = None,
    daily_carbs_target_g: float | None = None,
    daily_fat_target_g: float | None = None,
    weight_kg: float | None = None,
    height_cm: float | None = None,
    age: int | None = None,
    body_fat_pct: float | None = None,
    training_goal: str | None = None,
    routine_name: str | None = None,
    days_per_week: int | None = None,
    weekly_schedule: dict[str, Any] | str | None = None,
    notes: str | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any] | None:
    """Update editable profile fields for user_id and return the updated record."""
    updates: list[str] = []
    params: list[Any] = []
    if display_name is not None:
        updates.append("display_name = ?")
        params.append(display_name)
    if body_model_type is not None:
        updates.append("body_model_type = ?")
        params.append(body_model_type)
    if daily_calorie_target is not None:
        updates.append("daily_calorie_target = ?")
        params.append(int(daily_calorie_target))
    if daily_protein_target_g is not None:
        updates.append("daily_protein_target_g = ?")
        params.append(float(daily_protein_target_g))
    if daily_carbs_target_g is not None:
        updates.append("daily_carbs_target_g = ?")
        params.append(float(daily_carbs_target_g))
    if daily_fat_target_g is not None:
        updates.append("daily_fat_target_g = ?")
        params.append(float(daily_fat_target_g))
    if weight_kg is not None:
        updates.append("weight_kg = ?")
        params.append(float(weight_kg))
    if height_cm is not None:
        updates.append("height_cm = ?")
        params.append(float(height_cm))
    if age is not None:
        updates.append("age = ?")
        params.append(int(age))
    if body_fat_pct is not None:
        updates.append("body_fat_pct = ?")
        params.append(float(body_fat_pct))
    if training_goal is not None:
        updates.append("training_goal = ?")
        params.append(str(training_goal).strip() or None)
    if routine_name is not None:
        updates.append("routine_name = ?")
        params.append(str(routine_name).strip() or None)
    if days_per_week is not None:
        updates.append("days_per_week = ?")
        params.append(int(days_per_week))
    if weekly_schedule is not None:
        updates.append("weekly_schedule = ?")
        params.append(_serialize_weekly_schedule(weekly_schedule))
    if notes is not None:
        updates.append("notes = ?")
        params.append(str(notes))

    with _db_session(db_path) as conn:
        if updates:
            params.append(user_id)
            conn.execute(
                f"UPDATE users SET {', '.join(updates)} WHERE user_id = ?;",
                params,
            )
            conn.commit()
        row = conn.execute(
            "SELECT * FROM users WHERE user_id = ?;",
            (user_id,),
        ).fetchone()
    return _normalize_user_row(dict(row)) if row is not None else None


def get_user(user_id: str, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    """Fetch a single user profile by user_id."""
    with _db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE user_id = ?;",
            (user_id,),
        ).fetchone()
    return _normalize_user_row(dict(row)) if row is not None else None


def list_users(db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    """List all user profiles ordered by creation timestamp."""
    with _db_session(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM users ORDER BY created_at ASC, user_id ASC;"
        ).fetchall()
    return [_normalize_user_row(dict(row)) for row in rows]


# ---------------------------------------------------------------------------
# Catalog access (shared)
# ---------------------------------------------------------------------------


def get_food_by_id(food_id: str, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    """Fetch a single food catalog entry by food_id."""
    with _db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM food_catalog WHERE food_id = ?;",
            (food_id,),
        ).fetchone()
    return dict(row) if row is not None else None


def get_food_by_name(name: str, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    """Fetch a single food catalog entry by case-insensitive exact name."""
    cleaned = " ".join(name.strip().split())
    if not cleaned:
        return None
    with _db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM food_catalog WHERE lower(trim(name)) = lower(trim(?)) LIMIT 1;",
            (cleaned,),
        ).fetchone()
    return dict(row) if row is not None else None


def search_food_catalog(
    query: str,
    limit: int = 15,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    """Search food_catalog by name, food_id, or aliases ordered by priority DESC."""
    cleaned = query.strip().lower()
    with _db_session(db_path) as conn:
        if not cleaned:
            rows = conn.execute(
                """
                SELECT * FROM food_catalog
                ORDER BY priority DESC, name ASC
                LIMIT ?;
                """,
                (int(limit),),
            ).fetchall()
            return [dict(row) for row in rows]

        escaped = _escape_like(cleaned)
        contains_pattern = f"%{escaped}%"
        prefix_pattern = f"{escaped}%"
        rows = conn.execute(
            """
            SELECT * FROM food_catalog
            WHERE lower(name) LIKE ? ESCAPE '\\'
               OR lower(food_id) LIKE ? ESCAPE '\\'
               OR lower(COALESCE(aliases, '')) LIKE ? ESCAPE '\\'
            ORDER BY
                priority DESC,
                CASE
                    WHEN lower(food_id) = ? THEN 0
                    WHEN lower(name) LIKE ? ESCAPE '\\' THEN 1
                    ELSE 2
                END,
                name ASC
            LIMIT ?;
            """,
            (
                contains_pattern,
                contains_pattern,
                contains_pattern,
                cleaned,
                prefix_pattern,
                int(limit),
            ),
        ).fetchall()
    return [dict(row) for row in rows]


def upsert_catalog_item(
    item_dict: dict[str, Any],
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Insert or update a food_catalog entry and return the stored row."""
    raw_aliases = item_dict.get("aliases")
    if isinstance(raw_aliases, list):
        aliases_json = json.dumps(raw_aliases, ensure_ascii=False)
    elif raw_aliases is None:
        aliases_json = json.dumps([])
    else:
        aliases_json = str(raw_aliases)

    food_id = str(item_dict["food_id"]).strip()
    params = (
        food_id,
        str(item_dict["name"]).strip(),
        aliases_json,
        str(item_dict["category"]).strip(),
        str(item_dict["base_unit"]).strip(),
        float(item_dict["base_amount"]),
        float(item_dict["calories_per_base"]),
        float(item_dict["protein_per_base_g"]),
        float(item_dict["carbs_per_base_g"]) if item_dict.get("carbs_per_base_g") is not None else None,
        float(item_dict["fat_per_base_g"]) if item_dict.get("fat_per_base_g") is not None else None,
        str(item_dict["source"]).strip(),
        int(item_dict.get("priority", 0)),
    )

    with _db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO food_catalog (
                food_id, name, aliases, category, base_unit, base_amount,
                calories_per_base, protein_per_base_g, carbs_per_base_g, fat_per_base_g,
                source, priority
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(food_id) DO UPDATE SET
                name = excluded.name,
                aliases = excluded.aliases,
                category = excluded.category,
                base_unit = excluded.base_unit,
                base_amount = excluded.base_amount,
                calories_per_base = excluded.calories_per_base,
                protein_per_base_g = excluded.protein_per_base_g,
                carbs_per_base_g = excluded.carbs_per_base_g,
                fat_per_base_g = excluded.fat_per_base_g,
                source = excluded.source,
                priority = excluded.priority;
            """,
            params,
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM food_catalog WHERE food_id = ?;",
            (food_id,),
        ).fetchone()
    return dict(row)


# ---------------------------------------------------------------------------
# User-scoped logs (user_id strictly first positional arg + WHERE user_id = ?)
# ---------------------------------------------------------------------------


def insert_food_log(
    user_id: str,
    food_id: str,
    quantity: float,
    computed_calories: float,
    computed_protein_g: float,
    logged_date: str,
    db_path: Path = DB_PATH,
    computed_carbs_g: float = 0.0,
    computed_fat_g: float = 0.0,
) -> dict[str, Any]:
    """Insert a user-scoped food log entry and return the created row."""
    log_id = str(uuid.uuid4())
    logged_at = _utc_now_iso()
    with _db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO food_logs (
                log_id, user_id, food_id, quantity,
                computed_calories, computed_protein_g,
                computed_carbs_g, computed_fat_g,
                logged_date, logged_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                log_id,
                user_id,
                food_id,
                float(quantity),
                float(computed_calories),
                float(computed_protein_g),
                float(computed_carbs_g),
                float(computed_fat_g),
                logged_date,
                logged_at,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM food_logs WHERE user_id = ? AND log_id = ?;",
            (user_id, log_id),
        ).fetchone()
    return dict(row)


def get_food_logs_by_date_range(
    user_id: str,
    start_date: str,
    end_date: str,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    """Return a user's food logs within [start_date, end_date] inclusive."""
    with _db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT
                fl.*,
                fc.name AS food_name,
                fc.base_unit,
                fc.base_amount,
                fc.carbs_per_base_g,
                fc.fat_per_base_g
            FROM food_logs fl
            LEFT JOIN food_catalog fc ON fc.food_id = fl.food_id
            WHERE fl.user_id = ?
              AND fl.logged_date >= ?
              AND fl.logged_date <= ?
            ORDER BY fl.logged_date ASC, fl.logged_at ASC;
            """,
            (user_id, start_date, end_date),
        ).fetchall()
    return [dict(row) for row in rows]


def delete_food_log(
    user_id: str,
    log_id: str,
    db_path: Path = DB_PATH,
) -> bool:
    """Delete a food log only if owned by user_id; returns True when deleted."""
    with _db_session(db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM food_logs WHERE user_id = ? AND log_id = ?;",
            (user_id, log_id),
        )
        conn.commit()
        return cursor.rowcount > 0


def get_next_session_number(
    user_id: str,
    db_path: Path = DB_PATH,
) -> int:
    """Return monotonic MAX(session_number) + 1 (or 1 if none) for user_id."""
    with _db_session(db_path) as conn:
        row = conn.execute(
            "SELECT COALESCE(MAX(session_number), 0) + 1 AS next_num FROM workout_sessions WHERE user_id = ?;",
            (user_id,),
        ).fetchone()
    return int(row["next_num"])


def create_workout_session(
    user_id: str,
    session_date: str,
    notes: str | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Append a monotonically numbered workout session for user_id."""
    session_id = str(uuid.uuid4())
    created_at = _utc_now_iso()
    with _db_session(db_path) as conn:
        conn.execute("BEGIN IMMEDIATE;")
        next_row = conn.execute(
            "SELECT COALESCE(MAX(session_number), 0) + 1 AS next_num FROM workout_sessions WHERE user_id = ?;",
            (user_id,),
        ).fetchone()
        session_number = int(next_row["next_num"])
        conn.execute(
            """
            INSERT INTO workout_sessions (
                session_id, user_id, session_number, session_date, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?);
            """,
            (session_id, user_id, session_number, session_date, notes, created_at),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM workout_sessions WHERE user_id = ? AND session_id = ?;",
            (user_id, session_id),
        ).fetchone()
    return dict(row)


def _workout_set_columns(conn: sqlite3.Connection) -> set[str]:
    return {row["name"] for row in conn.execute("PRAGMA table_info(workout_sets);").fetchall()}


def insert_workout_set(
    user_id: str,
    session_id: str,
    exercise_id: str,
    muscle_group: str,
    weight_kg: float,
    reps: int,
    db_path: Path = DB_PATH,
    is_bodyweight: bool = False,
) -> dict[str, Any]:
    """Append a workout set to a session owned by user_id."""
    set_id = str(uuid.uuid4())
    logged_at = _utc_now_iso()
    with _db_session(db_path) as conn:
        owner_check = conn.execute(
            "SELECT session_id FROM workout_sessions WHERE user_id = ? AND session_id = ?;",
            (user_id, session_id),
        ).fetchone()
        if owner_check is None:
            raise ValueError(f"Workout session '{session_id}' not found for user '{user_id}'.")

        cols = _workout_set_columns(conn)
        if "is_bodyweight" in cols:
            conn.execute(
                """
                INSERT INTO workout_sets (
                    set_id, session_id, user_id, exercise_id, muscle_group,
                    weight_kg, reps, is_bodyweight, logged_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    set_id,
                    session_id,
                    user_id,
                    exercise_id,
                    muscle_group,
                    float(weight_kg),
                    int(reps),
                    1 if is_bodyweight else 0,
                    logged_at,
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO workout_sets (
                    set_id, session_id, user_id, exercise_id, muscle_group, weight_kg, reps, logged_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    set_id,
                    session_id,
                    user_id,
                    exercise_id,
                    muscle_group,
                    float(weight_kg),
                    int(reps),
                    logged_at,
                ),
            )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM workout_sets WHERE user_id = ? AND set_id = ?;",
            (user_id, set_id),
        ).fetchone()
    result = dict(row)
    result.setdefault("is_bodyweight", 1 if is_bodyweight else 0)
    return result


def create_workout_session_with_sets(
    user_id: str,
    session_date: str,
    normalized_sets: list[dict[str, Any]],
    notes: str | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Atomically create one session and all its sets in a single transaction.

    Either the session and every set are persisted, or nothing is (rollback).
    Returns the created session row plus the inserted set rows.
    """
    session_id = str(uuid.uuid4())
    created_at = _utc_now_iso()
    conn = get_connection(db_path)
    try:
        conn.execute("BEGIN IMMEDIATE;")
        next_row = conn.execute(
            "SELECT COALESCE(MAX(session_number), 0) + 1 AS next_num FROM workout_sessions WHERE user_id = ?;",
            (user_id,),
        ).fetchone()
        session_number = int(next_row["next_num"])
        conn.execute(
            """
            INSERT INTO workout_sessions (
                session_id, user_id, session_number, session_date, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?);
            """,
            (session_id, user_id, session_number, session_date, notes, created_at),
        )
        has_bw_col = "is_bodyweight" in {
            row["name"] for row in conn.execute("PRAGMA table_info(workout_sets);").fetchall()
        }
        inserted_sets: list[dict[str, Any]] = []
        for item in normalized_sets:
            set_id = str(uuid.uuid4())
            logged_at = _utc_now_iso()
            if has_bw_col:
                conn.execute(
                    """
                    INSERT INTO workout_sets (
                        set_id, session_id, user_id, exercise_id, muscle_group,
                        weight_kg, reps, is_bodyweight, logged_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        set_id,
                        session_id,
                        user_id,
                        item["exercise_id"],
                        item["muscle_group"],
                        float(item["weight_kg"]),
                        int(item["reps"]),
                        1 if item.get("is_bodyweight") else 0,
                        logged_at,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO workout_sets (
                        set_id, session_id, user_id, exercise_id, muscle_group,
                        weight_kg, reps, logged_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        set_id,
                        session_id,
                        user_id,
                        item["exercise_id"],
                        item["muscle_group"],
                        float(item["weight_kg"]),
                        int(item["reps"]),
                        logged_at,
                    ),
                )
            inserted_sets.append(
                {
                    "set_id": set_id,
                    "session_id": session_id,
                    "user_id": user_id,
                    "exercise_id": item["exercise_id"],
                    "muscle_group": item["muscle_group"],
                    "weight_kg": float(item["weight_kg"]),
                    "reps": int(item["reps"]),
                    "is_bodyweight": 1 if item.get("is_bodyweight") else 0,
                    "logged_at": logged_at,
                }
            )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM workout_sessions WHERE user_id = ? AND session_id = ?;",
            (user_id, session_id),
        ).fetchone()
        session = dict(row)
        session["inserted_sets"] = inserted_sets
        return session
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        conn.close()


def get_workout_sets_by_date_range(
    user_id: str,
    start_date: str,
    end_date: str,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    """Return a user's workout sets for sessions within [start_date, end_date]."""
    with _db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT
                ws.*,
                s.session_number,
                s.session_date
            FROM workout_sets ws
            INNER JOIN workout_sessions s
                ON s.session_id = ws.session_id
               AND s.user_id = ws.user_id
            WHERE ws.user_id = ?
              AND s.session_date >= ?
              AND s.session_date <= ?
            ORDER BY s.session_date ASC, s.session_number ASC, ws.logged_at ASC;
            """,
            (user_id, start_date, end_date),
        ).fetchall()
    return [dict(row) for row in rows]
