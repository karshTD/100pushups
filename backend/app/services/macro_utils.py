from __future__ import annotations

from typing import Any


def fallback_macro_g(row: dict[str, Any], computed_key: str, per_base_key: str) -> float:
    """Shared deterministic fallback: use stored computed macros, else scale catalog per-base values.

    Used by both meal-row formatting and nutrition summaries so legacy rows
    without computed carbs/fat stay consistent.
    """
    try:
        computed = float(row.get(computed_key) or 0.0)
    except (TypeError, ValueError):
        computed = 0.0
    if computed > 0:
        return computed
    per_base = row.get(per_base_key)
    try:
        base_amount = float(row.get("base_amount") or 0.0)
    except (TypeError, ValueError):
        base_amount = 0.0
    try:
        per_base_f = float(per_base) if per_base is not None else 0.0
    except (TypeError, ValueError):
        per_base_f = 0.0
    if per_base_f > 0 and base_amount > 0:
        try:
            qty = float(row.get("quantity") or 0.0)
        except (TypeError, ValueError):
            qty = 0.0
        return round(per_base_f * (qty / base_amount), 2)
    return 0.0
