from __future__ import annotations

from datetime import date

from fastapi import HTTPException


def resolve_and_validate_date(
    date_param: str | None = None,
    target_date: str | None = None,
    *,
    default_today: bool = False,
) -> str | None:
    """Resolve ?date= or ?target_date= and reject invalid or future dates with HTTP 422."""
    raw = date_param if date_param is not None else target_date
    if raw is None:
        return date.today().isoformat() if default_today else None

    cleaned = raw.strip()
    if not cleaned:
        raise HTTPException(
            status_code=422,
            detail="Date parameter must not be empty. Expected YYYY-MM-DD.",
        )

    try:
        parsed = date.fromisoformat(cleaned)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid date '{cleaned}'. Expected YYYY-MM-DD.",
        ) from exc

    if cleaned < "1970-01-01":
        raise HTTPException(
            status_code=422,
            detail="Dates before 1970-01-01 are not supported.",
        )

    if parsed > date.today():
        raise HTTPException(
            status_code=422,
            detail=f"Future date '{cleaned}' is not allowed.",
        )

    return cleaned
