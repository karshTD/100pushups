from __future__ import annotations

import json
import math
import re
import unicodedata
from datetime import date
from pathlib import Path
from typing import Any

from app.config import DB_PATH
from app.db.repositories import (
    get_food_by_id,
    get_user,
    insert_food_log,
    search_food_catalog,
    upsert_catalog_item,
)


def _validate_positive_number(value: Any, field_name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field_name} must be a positive number.")
    numeric = float(value)
    if not math.isfinite(numeric) or numeric <= 0:
        raise ValueError(f"{field_name} must be greater than 0.")
    return numeric


def _validate_non_negative_number(value: Any, field_name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{field_name} must be a non-negative number.")
    numeric = float(value)
    if not math.isfinite(numeric) or numeric < 0:
        raise ValueError(f"{field_name} must be greater than or equal to 0.")
    return numeric


def _parse_aliases(raw_aliases: Any) -> list[str]:
    if isinstance(raw_aliases, list):
        return [str(alias).strip() for alias in raw_aliases if str(alias).strip()]
    if not raw_aliases:
        return []
    text = str(raw_aliases).strip()
    if not text:
        return []
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return [str(alias).strip() for alias in parsed if str(alias).strip()]
    except (json.JSONDecodeError, TypeError):
        pass
    return [part.strip() for part in text.split(",") if part.strip()]


def _rank_catalog_item(item: dict[str, Any], normalized_query: str) -> tuple[int, int, int, int, str]:
    priority = int(item.get("priority") or 0)
    priority_bucket = 0 if priority == 1 else 1

    name_norm = str(item.get("name") or "").strip().lower()
    food_id_norm = str(item.get("food_id") or "").strip().lower()
    aliases_norm = [alias.lower() for alias in _parse_aliases(item.get("aliases"))]
    query_slug = normalized_query.replace(" ", "_")

    # Match rank: 0 = exact, 1 = prefix, 2 = substring, 3 = fallback
    # Field preference within tier: 0 = name, 1 = food_id, 2 = aliases
    best_tier = (3, 3)
    candidates: list[tuple[int, str, bool]] = [
        (0, name_norm, False),
        (1, food_id_norm, True),
        *[(2, alias, False) for alias in aliases_norm],
    ]
    for field_rank, candidate, check_slug in candidates:
        if not candidate:
            continue
        queries = (normalized_query, query_slug) if check_slug else (normalized_query,)
        for q in queries:
            if candidate == q:
                tier = (0, field_rank)
            elif candidate.startswith(q):
                tier = (1, field_rank)
            elif q in candidate:
                tier = (2, field_rank)
            else:
                continue
            if tier < best_tier:
                best_tier = tier

    return (priority_bucket, -priority, best_tier[0], best_tier[1], name_norm)


def _slugify_food_id(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "_", ascii_name.lower()).strip("_")
    return slug or "custom_food"


def _resolve_unique_food_id(base_slug: str, db_path: Path) -> str:
    if get_food_by_id(base_slug, db_path=db_path) is None:
        return base_slug
    suffix = 2
    while True:
        candidate = f"{base_slug}_{suffix}"
        if get_food_by_id(candidate, db_path=db_path) is None:
            return candidate
        suffix += 1


def search_foods(
    query: str,
    limit: int = 10,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    """Search food_catalog deterministically, ranking priority=1 custom staples first."""
    if not isinstance(query, str):
        raise ValueError("query must be a string.")
    normalized = " ".join(query.strip().lower().split())
    if not normalized or limit <= 0:
        return []

    fetch_limit = max(int(limit) * 5, 50)
    matches = search_food_catalog(normalized, limit=fetch_limit, db_path=db_path)
    ranked = sorted(matches, key=lambda item: _rank_catalog_item(item, normalized))
    return ranked[: int(limit)]


def calculate_macros(
    food_id: str,
    quantity: float,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Scale catalog nutrition values deterministically for a given food_id and quantity."""
    qty = _validate_positive_number(quantity, "quantity")
    cleaned_food_id = str(food_id or "").strip()
    if not cleaned_food_id:
        raise ValueError("food_id must be a non-empty string.")

    item = get_food_by_id(cleaned_food_id, db_path=db_path)
    if item is None:
        raise ValueError(f"Food item '{cleaned_food_id}' not found in catalog.")

    base_amount = _validate_positive_number(item["base_amount"], "base_amount")
    factor = qty / base_amount

    calories = round(float(item["calories_per_base"]) * factor, 2)
    protein_g = round(float(item["protein_per_base_g"]) * factor, 2)
    carbs_per_base = 0.0 if item.get("carbs_per_base_g") is None else float(item["carbs_per_base_g"])
    fat_per_base = 0.0 if item.get("fat_per_base_g") is None else float(item["fat_per_base_g"])
    carbs_g = round(carbs_per_base * factor, 2)
    fat_g = round(fat_per_base * factor, 2)

    return {
        "food_id": item["food_id"],
        "name": item["name"],
        "base_unit": item["base_unit"],
        "quantity": qty,
        "calories": calories,
        "protein_g": protein_g,
        "carbs_g": carbs_g,
        "fat_g": fat_g,
    }


def log_meal_item(
    user_id: str,
    food_id: str,
    quantity: float,
    logged_date: str | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Validate user and food item, compute macros deterministically, and log the meal."""
    if get_user(user_id, db_path=db_path) is None:
        raise ValueError(f"User '{user_id}' not found.")

    resolved_date = date.today().isoformat() if logged_date is None else str(logged_date).strip()
    date.fromisoformat(resolved_date)

    macros = calculate_macros(food_id, quantity, db_path=db_path)
    logged_row = insert_food_log(
        user_id=user_id,
        food_id=macros["food_id"],
        quantity=macros["quantity"],
        computed_calories=macros["calories"],
        computed_protein_g=macros["protein_g"],
        logged_date=resolved_date,
        db_path=db_path,
    )

    return {
        **logged_row,
        "name": macros["name"],
        "base_unit": macros["base_unit"],
        "calories": macros["calories"],
        "protein_g": macros["protein_g"],
        "carbs_g": macros["carbs_g"],
        "fat_g": macros["fat_g"],
    }


def register_custom_food(
    name: str,
    base_unit: str,
    base_amount: float,
    calories_per_base: float,
    protein_per_base_g: float,
    carbs_per_base_g: float = 0.0,
    fat_per_base_g: float = 0.0,
    aliases: list[str] | None = None,
    priority: int = 1,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Validate and persist a custom food staple into food_catalog with safe ID generation."""
    cleaned_name = str(name or "").strip()
    if not cleaned_name:
        raise ValueError("name must be a non-empty string.")

    cleaned_unit = str(base_unit or "").strip()
    if not cleaned_unit:
        raise ValueError("base_unit must be a non-empty string.")

    validated_base_amount = _validate_positive_number(base_amount, "base_amount")
    validated_calories = _validate_non_negative_number(calories_per_base, "calories_per_base")
    validated_protein = _validate_non_negative_number(protein_per_base_g, "protein_per_base_g")
    validated_carbs = _validate_non_negative_number(carbs_per_base_g, "carbs_per_base_g")
    validated_fat = _validate_non_negative_number(fat_per_base_g, "fat_per_base_g")

    if isinstance(priority, bool) or not isinstance(priority, int):
        raise ValueError("priority must be an integer.")

    cleaned_aliases: list[str] = []
    seen_aliases: set[str] = set()
    for alias in aliases or []:
        text = str(alias).strip()
        lowered = text.lower()
        if text and lowered not in seen_aliases:
            seen_aliases.add(lowered)
            cleaned_aliases.append(text)

    base_slug = _slugify_food_id(cleaned_name)
    food_id = _resolve_unique_food_id(base_slug, db_path=db_path)

    return upsert_catalog_item(
        {
            "food_id": food_id,
            "name": cleaned_name,
            "aliases": cleaned_aliases,
            "category": "custom_staple",
            "base_unit": cleaned_unit,
            "base_amount": validated_base_amount,
            "calories_per_base": validated_calories,
            "protein_per_base_g": validated_protein,
            "carbs_per_base_g": validated_carbs,
            "fat_per_base_g": validated_fat,
            "source": "CUSTOM_USER",
            "priority": priority,
        },
        db_path=db_path,
    )
