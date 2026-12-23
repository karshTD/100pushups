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
    get_food_by_name,
    get_food_logs_by_date_range,
    get_user,
    insert_food_log,
    search_food_catalog,
    upsert_catalog_item,
)


class DuplicateFoodError(ValueError):
    """Raised when registering a custom food whose exact name already exists."""
from app.services.macro_utils import fallback_macro_g

# Canonical unit aliases for deterministic meal logging.
_CANONICAL_UNIT_ALIASES: dict[str, str] = {
    "g": "g",
    "gm": "g",
    "gms": "g",
    "gram": "g",
    "grams": "g",
    "kg": "kg",
    "kgs": "kg",
    "kilo": "kg",
    "kilos": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "ml": "ml",
    "milliliter": "ml",
    "milliliters": "ml",
    "millilitre": "ml",
    "millilitres": "ml",
    "l": "l",
    "liter": "l",
    "liters": "l",
    "litre": "l",
    "litres": "l",
    "lt": "l",
    "ltr": "l",
    "ltrs": "l",
    "glass": "glass",
    "glasses": "glass",
    "katori": "katori",
    "katoris": "katori",
    "bowl": "katori",
    "bowls": "katori",
    "cup": "cup",
    "cups": "cup",
    "piece": "piece",
    "pieces": "piece",
    "pc": "piece",
    "pcs": "piece",
    "count": "piece",
    "counts": "piece",
    "nos": "piece",
    "no": "piece",
    "unit": "piece",
    "units": "piece",
    "egg": "piece",
    "eggs": "piece",
    "serving": "serving",
    "servings": "serving",
    "scoop": "serving",
    "scoops": "serving",
    "portion": "serving",
    "portions": "serving",
    "serve": "serving",
    "serves": "serving",
}

_GLASS_TO_ML = 250.0
_KATORI_TO_ML = 150.0
_CUP_TO_ML = 240.0
_ROTI_PIECE_TO_G = 100.0


def normalize_unit(raw_unit: Any) -> str | None:
    """Map a free-form unit string to a canonical unit, or None when absent."""
    if raw_unit is None:
        return None
    text = str(raw_unit).strip().lower()
    if not text:
        return None
    if text in _CANONICAL_UNIT_ALIASES:
        return _CANONICAL_UNIT_ALIASES[text]
    return text


def _is_roti_like(catalog_item: dict[str, Any]) -> bool:
    haystack = f"{catalog_item.get('name', '')} {catalog_item.get('food_id', '')}".lower()
    return "roti" in haystack or "chapati" in haystack


def convert_quantity_to_base(
    quantity: float,
    from_unit: Any,
    catalog_item: dict[str, Any],
) -> float:
    """Convert a logged quantity in `from_unit` to the catalog item's base_unit.

    Raises ValueError with a clear message for incompatible units instead of
    silently mis-scaling (e.g. 2 pieces logged as 2 grams).
    """
    qty = _validate_positive_number(quantity, "quantity")
    base_unit = str(catalog_item.get("base_unit") or "").strip().lower()
    base_amount = catalog_item.get("base_amount")
    try:
        float(base_amount)
    except (TypeError, ValueError):
        raise ValueError("Catalog item has an invalid base_amount.")
    canonical = normalize_unit(from_unit)
    if canonical is None or canonical == base_unit:
        return qty
    # g <-> kg mass conversions
    if base_unit == "g":
        if canonical == "g":
            return qty
        if canonical == "kg":
            return qty * 1000.0
        if canonical in ("piece", "serving"):
            if _is_roti_like(catalog_item):
                return qty * _ROTI_PIECE_TO_G
            raise ValueError(
                f"Unit '{from_unit}' is not compatible with gram-based item "
                f"'{catalog_item.get('name')}'. Please log in grams (g/kg)."
            )
        if canonical in ("ml", "l", "glass", "katori", "cup"):
            raise ValueError(
                f"Volume unit '{from_unit}' cannot be logged against mass-based item "
                f"'{catalog_item.get('name')}' (g). Please log in grams (g/kg)."
            )
        raise ValueError(
            f"Unsupported unit '{from_unit}' for gram-based item '{catalog_item.get('name')}'."
        )
    if base_unit == "ml":
        if canonical == "ml":
            return qty
        if canonical == "l":
            return qty * 1000.0
        if canonical == "glass":
            return qty * _GLASS_TO_ML
        if canonical == "katori":
            return qty * _KATORI_TO_ML
        if canonical == "cup":
            return qty * _CUP_TO_ML
        if canonical in ("g", "kg", "piece", "serving"):
            raise ValueError(
                f"Unit '{from_unit}' is not compatible with volume-based item "
                f"'{catalog_item.get('name')}' (ml). Please log in ml/l/glass/katori."
            )
        raise ValueError(
            f"Unsupported unit '{from_unit}' for volume-based item '{catalog_item.get('name')}'."
        )
    if base_unit in ("piece", "serving"):
        if canonical in ("piece", "serving", "cup"):
            return qty
        if canonical in ("g", "kg", "ml", "l", "glass", "katori"):
            raise ValueError(
                f"Unit '{from_unit}' is not compatible with count-based item "
                f"'{catalog_item.get('name')}' ({base_unit}). Please log in {base_unit}."
            )
        raise ValueError(
            f"Unsupported unit '{from_unit}' for item '{catalog_item.get('name')}'."
        )
    # Unknown base_unit: only allow exact match (handled above).
    raise ValueError(
        f"Unsupported unit '{from_unit}' for item '{catalog_item.get('name')}'."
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
    unit: str | None = None,
) -> dict[str, Any]:
    """Scale catalog nutrition values deterministically for a given food_id and quantity."""
    cleaned_food_id = str(food_id or "").strip()
    if not cleaned_food_id:
        raise ValueError("food_id must be a non-empty string.")

    item = get_food_by_id(cleaned_food_id, db_path=db_path)
    if item is None:
        raise ValueError(f"Food item '{cleaned_food_id}' not found in catalog.")

    qty_in_base = convert_quantity_to_base(quantity, unit, item)
    qty = _validate_positive_number(qty_in_base, "quantity")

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
    unit: str | None = None,
) -> dict[str, Any]:
    """Validate user and food item, compute macros deterministically, and log the meal."""
    if get_user(user_id, db_path=db_path) is None:
        raise ValueError(f"User '{user_id}' not found.")

    resolved_date = date.today().isoformat() if logged_date is None else str(logged_date).strip()
    parsed_date = date.fromisoformat(resolved_date)
    if parsed_date > date.today():
        raise ValueError(f"Future logged_date '{resolved_date}' is not allowed.")

    macros = calculate_macros(food_id, quantity, db_path=db_path, unit=unit)
    logged_row = insert_food_log(
        user_id=user_id,
        food_id=macros["food_id"],
        quantity=macros["quantity"],
        computed_calories=macros["calories"],
        computed_protein_g=macros["protein_g"],
        logged_date=resolved_date,
        db_path=db_path,
        computed_carbs_g=macros["carbs_g"],
        computed_fat_g=macros["fat_g"],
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


def format_meal_log_row(row: dict[str, Any]) -> dict[str, Any]:
    """Normalize a joined food_logs + food_catalog row into the API meal shape."""
    base_amount = float(row.get("base_amount") or 0.0)
    qty = float(row.get("quantity") or 0.0)
    carbs_g = fallback_macro_g(row, "computed_carbs_g", "carbs_per_base_g")
    fat_g = fallback_macro_g(row, "computed_fat_g", "fat_per_base_g")
    # Keep legacy recompute path for rows missing stored macros.
    if carbs_g == 0.0 and row.get("carbs_per_base_g") and base_amount > 0:
        carbs_g = round(float(row["carbs_per_base_g"]) * (qty / base_amount), 2)
    if fat_g == 0.0 and row.get("fat_per_base_g") and base_amount > 0:
        fat_g = round(float(row["fat_per_base_g"]) * (qty / base_amount), 2)

    return {
        "log_id": row["log_id"],
        "user_id": row["user_id"],
        "food_id": row["food_id"],
        "name": row.get("food_name") or row["food_id"],
        "base_unit": row.get("base_unit") or "serving",
        "quantity": qty,
        "calories": round(float(row["computed_calories"]), 2),
        "protein_g": round(float(row["computed_protein_g"]), 2),
        "carbs_g": round(carbs_g, 2),
        "fat_g": round(fat_g, 2),
        "logged_date": row["logged_date"],
        "logged_at": row["logged_at"],
    }


MIN_API_DATE = "1970-01-01"


def _validate_api_date_range(start_str: str, end_str: str) -> tuple[str, str]:
    start_dt = date.fromisoformat(start_str)
    end_dt = date.fromisoformat(end_str)
    if start_str < MIN_API_DATE or end_str < MIN_API_DATE:
        raise ValueError(f"Dates before {MIN_API_DATE} are not supported.")
    if start_dt > end_dt:
        raise ValueError(f"Invalid date range: start_date '{start_str}' is after end_date '{end_str}'.")
    return start_str, end_str


def get_user_meals(
    user_id: str,
    target_date: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    """Return user-scoped meal logs with macro breakdowns ordered newest first."""
    if get_user(user_id, db_path=db_path) is None:
        raise ValueError(f"User '{user_id}' not found.")

    if target_date is not None:
        resolved = str(target_date).strip()
        date.fromisoformat(resolved)
        if resolved < MIN_API_DATE:
            raise ValueError(f"Dates before {MIN_API_DATE} are not supported.")
        resolved_start = resolved
        resolved_end = resolved
    elif start_date is not None or end_date is not None:
        resolved_start = "1970-01-01" if start_date is None else str(start_date).strip()
        resolved_end = date.today().isoformat() if end_date is None else str(end_date).strip()
        _validate_api_date_range(resolved_start, resolved_end)
    else:
        today_str = date.today().isoformat()
        resolved_start = today_str
        resolved_end = today_str

    rows = get_food_logs_by_date_range(
        user_id,
        resolved_start,
        resolved_end,
        db_path=db_path,
    )

    return [format_meal_log_row(row) for row in reversed(rows)]


_ALLOWED_CUSTOM_SOURCES: dict[str, str] = {
    "custom_user": "CUSTOM_USER",
    "web_lookup": "web_lookup",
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
    source: str = "CUSTOM_USER",
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    """Validate and persist a custom food staple into food_catalog with safe ID generation."""
    cleaned_name = " ".join(str(name or "").strip().split())
    if not cleaned_name:
        raise ValueError("name must be a non-empty string.")

    cleaned_unit = str(base_unit or "").strip().lower()
    if not cleaned_unit:
        raise ValueError("base_unit must be a non-empty string.")
    if cleaned_unit not in ("g", "ml", "piece", "serving"):
        raise ValueError("base_unit must be one of g, ml, piece, serving.")

    validated_base_amount = _validate_positive_number(base_amount, "base_amount")
    validated_calories = _validate_non_negative_number(calories_per_base, "calories_per_base")
    validated_protein = _validate_non_negative_number(protein_per_base_g, "protein_per_base_g")
    validated_carbs = _validate_non_negative_number(carbs_per_base_g, "carbs_per_base_g")
    validated_fat = _validate_non_negative_number(fat_per_base_g, "fat_per_base_g")

    if isinstance(priority, bool) or not isinstance(priority, int):
        raise ValueError("priority must be an integer.")

    raw_source = str(source or "CUSTOM_USER").strip().lower()
    if raw_source not in _ALLOWED_CUSTOM_SOURCES:
        raise ValueError("source must be one of CUSTOM_USER, web_lookup.")
    validated_source = _ALLOWED_CUSTOM_SOURCES[raw_source]

    existing = get_food_by_name(cleaned_name, db_path=db_path)
    if existing is not None:
        raise DuplicateFoodError(
            f"Food '{existing['name']}' already exists in the catalog."
        )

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
            "source": validated_source,
            "priority": priority,
        },
        db_path=db_path,
    )
