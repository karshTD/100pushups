from __future__ import annotations

import sqlite3
from typing import Any

from fastapi import APIRouter, Body, HTTPException, Query, status
from pydantic import BaseModel

from app.api.validators import resolve_and_validate_date
from app.db.repositories import create_user, get_user, list_users, update_user
from app.services.analytics_service import compare_users, get_user_analytics
from app.services.gemini_service import generate_coach_summary

router = APIRouter(tags=["dashboard"])


class UserCreateRequest(BaseModel):
    user_id: str
    display_name: str
    body_model_type: str
    daily_calorie_target: int
    daily_protein_target_g: float
    daily_carbs_target_g: float = 240.0
    daily_fat_target_g: float = 65.0


class UserUpdateRequest(BaseModel):
    display_name: str | None = None
    body_model_type: str | None = None
    daily_calorie_target: int | None = None
    daily_protein_target_g: float | None = None
    daily_carbs_target_g: float | None = None
    daily_fat_target_g: float | None = None


class SummaryRequest(BaseModel):
    date: str | None = None
    target_date: str | None = None


@router.get("/users")
def list_users_endpoint() -> list[dict[str, Any]]:
    """List all user profiles for the frontend profile switcher."""
    return list_users()


@router.post("/users", status_code=status.HTTP_201_CREATED)
def create_user_endpoint(payload: UserCreateRequest) -> dict[str, Any]:
    """Create a new user profile, returning 409 if user_id already exists."""
    cleaned_user_id = payload.user_id.strip()
    cleaned_name = payload.display_name.strip()
    cleaned_model = payload.body_model_type.strip()

    if not cleaned_user_id or not cleaned_name or not cleaned_model:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="user_id, display_name, and body_model_type must be non-empty.",
        )
    if payload.daily_calorie_target < 0 or payload.daily_protein_target_g < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="daily_calorie_target and daily_protein_target_g must be non-negative.",
        )

    if get_user(cleaned_user_id) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User '{cleaned_user_id}' already exists.",
        )

    try:
        return create_user(
            user_id=cleaned_user_id,
            display_name=cleaned_name,
            body_model_type=cleaned_model,
            daily_calorie_target=payload.daily_calorie_target,
            daily_protein_target_g=payload.daily_protein_target_g,
            daily_carbs_target_g=payload.daily_carbs_target_g,
            daily_fat_target_g=payload.daily_fat_target_g,
        )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User '{cleaned_user_id}' already exists.",
        ) from exc


@router.patch("/users/{user_id}")
def update_user_endpoint(user_id: str, payload: UserUpdateRequest) -> dict[str, Any]:
    """Update editable profile attributes and daily macro targets for user_id."""
    if get_user(user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_id}' not found.",
        )

    cleaned_name = payload.display_name.strip() if payload.display_name is not None else None
    cleaned_model = payload.body_model_type.strip() if payload.body_model_type is not None else None
    if cleaned_name is not None and not cleaned_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="display_name must be non-empty.")
    if cleaned_model is not None and not cleaned_model:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="body_model_type must be non-empty.")

    for field_name, val in (
        ("daily_calorie_target", payload.daily_calorie_target),
        ("daily_protein_target_g", payload.daily_protein_target_g),
        ("daily_carbs_target_g", payload.daily_carbs_target_g),
        ("daily_fat_target_g", payload.daily_fat_target_g),
    ):
        if val is not None and val < 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{field_name} must be non-negative.",
            )

    updated = update_user(
        user_id,
        display_name=cleaned_name,
        body_model_type=cleaned_model,
        daily_calorie_target=payload.daily_calorie_target,
        daily_protein_target_g=payload.daily_protein_target_g,
        daily_carbs_target_g=payload.daily_carbs_target_g,
        daily_fat_target_g=payload.daily_fat_target_g,
    )
    assert updated is not None
    return updated


@router.get("/dashboard/{user_id}")
def get_dashboard_endpoint(
    user_id: str,
    date_param: str | None = Query(default=None, alias="date"),
    target_date: str | None = Query(default=None),
    days_window: int = Query(default=7, ge=1),
) -> dict[str, Any]:
    """Return deterministic nutrition, heatmap, streak, and progression telemetry."""
    if get_user(user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_id}' not found.",
        )
    resolved_date = resolve_and_validate_date(date_param, target_date)
    try:
        return get_user_analytics(
            user_id=user_id,
            target_date=resolved_date,
            days_window=days_window,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/compare")
def compare_users_endpoint(
    user_a: str = Query(...),
    user_b: str = Query(...),
    date_param: str | None = Query(default=None, alias="date"),
    target_date: str | None = Query(default=None),
) -> dict[str, Any]:
    """Compare two users' telemetry deterministically for a target date."""
    if get_user(user_a) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_a}' not found.",
        )
    if get_user(user_b) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_b}' not found.",
        )
    resolved_date = resolve_and_validate_date(date_param, target_date)
    try:
        return compare_users(
            user_id_a=user_a,
            user_id_b=user_b,
            target_date=resolved_date,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/summary/{user_id}")
def generate_summary_endpoint(
    user_id: str,
    date_param: str | None = Query(default=None, alias="date"),
    target_date: str | None = Query(default=None),
    payload: SummaryRequest | None = Body(default=None),
) -> dict[str, Any]:
    """Generate an AI coach Markdown summary grounded strictly in deterministic analytics."""
    if get_user(user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_id}' not found.",
        )

    query_date = date_param if date_param is not None else target_date
    body_date = (
        payload.date
        if payload is not None and payload.date is not None
        else (payload.target_date if payload is not None else None)
    )
    resolved_date = resolve_and_validate_date(query_date, body_date)
    try:
        analytics = get_user_analytics(user_id=user_id, target_date=resolved_date)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return generate_coach_summary(analytics)
