from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator

from app.api.validators import resolve_and_validate_date
from app.auth import ensure_same_user, get_current_user_id
from app.db.repositories import delete_food_log, get_food_by_id, get_user
from app.services.food_engine import (
    DuplicateFoodError,
    get_user_meals,
    log_meal_item,
    register_custom_food,
    search_foods,
)
from app.services.gemini_service import (
    MAX_FOOD_LOOKUP_QUERY_LEN,
    FoodLookupResponseError,
    FoodLookupUnavailableError,
    lookup_food_on_web,
    parse_meal_text,
)
from app.services.workout_engine import get_session_history, log_workout_session

router = APIRouter(tags=["logs"], dependencies=[Depends(get_current_user_id)])


class CustomFoodCreateRequest(BaseModel):
    name: str
    base_unit: str
    base_amount: float
    calories_per_base: float
    protein_per_base_g: float
    carbs_per_base_g: float = 0.0
    fat_per_base_g: float = 0.0
    aliases: list[str] | None = None
    priority: int = 1
    source: str = "CUSTOM_USER"


class FoodLookupRequest(BaseModel):
    query: str

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("query must be a non-empty string.")
        if len(cleaned) > MAX_FOOD_LOOKUP_QUERY_LEN:
            raise ValueError(f"query must be {MAX_FOOD_LOOKUP_QUERY_LEN} characters or fewer.")
        return cleaned


class MealParseRequest(BaseModel):
    raw_text: str


class MealLogRequest(BaseModel):
    user_id: str
    food_id: str
    quantity: float
    logged_date: str | None = None
    unit: str | None = None


class WorkoutSetInput(BaseModel):
    exercise_id: str
    muscle_group: str
    weight_kg: float
    reps: int
    is_bodyweight: bool | None = None


class WorkoutLogRequest(BaseModel):
    user_id: str
    sets: list[WorkoutSetInput] = Field(..., min_length=1)
    session_date: str | None = None
    notes: str | None = None


@router.get("/foods/search")
def search_foods_endpoint(
    q: str = Query(default=""),
    limit: int = Query(default=10, ge=1, le=50),
) -> list[dict[str, Any]]:
    """Search food catalog entries deterministically."""
    return search_foods(q, limit=limit)


@router.post("/foods/lookup")
def lookup_food_endpoint(payload: FoodLookupRequest) -> dict[str, Any]:
    """Preview search-grounded nutrition facts without mutating food_catalog or food_logs."""
    try:
        return lookup_food_on_web(payload.query)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except FoodLookupUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except FoodLookupResponseError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


@router.post("/catalog/custom", status_code=status.HTTP_201_CREATED)
def register_custom_food_endpoint(payload: CustomFoodCreateRequest) -> dict[str, Any]:
    """Register an unknown food item as a priority=1 custom staple."""
    try:
        return register_custom_food(
            name=payload.name,
            base_unit=payload.base_unit,
            base_amount=payload.base_amount,
            calories_per_base=payload.calories_per_base,
            protein_per_base_g=payload.protein_per_base_g,
            carbs_per_base_g=payload.carbs_per_base_g,
            fat_per_base_g=payload.fat_per_base_g,
            aliases=payload.aliases,
            priority=payload.priority,
            source=payload.source,
        )
    except DuplicateFoodError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/meals/parse")
def parse_meal_endpoint(payload: MealParseRequest) -> dict[str, Any]:
    """Parse messy natural-language meal input into catalog-matched/unmatched candidates."""
    if not payload.raw_text.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="raw_text must be a non-empty string.",
        )
    return parse_meal_text(payload.raw_text)


@router.post("/meals", status_code=status.HTTP_201_CREATED)
def log_meal_endpoint(
    payload: MealLogRequest,
    current_user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Log a confirmed meal item with deterministic macro calculation."""
    cleaned_user_id = payload.user_id.strip()
    ensure_same_user(cleaned_user_id, current_user_id)
    cleaned_food_id = payload.food_id.strip()

    if not cleaned_user_id or get_user(cleaned_user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{payload.user_id}' not found.",
        )
    if not cleaned_food_id or get_food_by_id(cleaned_food_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Food item '{payload.food_id}' not found.",
        )

    resolved_date = resolve_and_validate_date(payload.logged_date)
    try:
        return log_meal_item(
            user_id=cleaned_user_id,
            food_id=cleaned_food_id,
            quantity=payload.quantity,
            logged_date=resolved_date,
            unit=payload.unit,
        )
    except ValueError as exc:
        msg = str(exc)
        # Incompatible units are a client unit error (422), not a generic bad request.
        if (
            "not compatible" in msg
            or "Unsupported unit" in msg
            or "cannot be logged" in msg
        ):
            raise HTTPException(status_code=422, detail=msg) from exc
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg) from exc


@router.get("/meals/{user_id}")
def get_meals_endpoint(
    user_id: str,
    date_param: str | None = Query(default=None, alias="date"),
    target_date: str | None = Query(default=None),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> list[dict[str, Any]]:
    """Return user-scoped meal logs for target_date (defaulting to today) or date range."""
    if get_user(user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_id}' not found.",
        )
    resolved_target = resolve_and_validate_date(date_param, target_date)
    try:
        return get_user_meals(
            user_id=user_id,
            target_date=resolved_target,
            start_date=start_date,
            end_date=end_date,
        )
    except ValueError as exc:
        msg = str(exc)
        if (
            "before 1970" in msg
            or "Invalid date range" in msg
            or "not supported" in msg
        ):
            raise HTTPException(status_code=422, detail=msg) from exc
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg) from exc


@router.delete("/meals/{user_id}/{log_id}")
def delete_meal_endpoint(
    user_id: str,
    log_id: str,
    current_user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Delete a meal log entry owned by user_id."""
    ensure_same_user(user_id, current_user_id)
    if get_user(user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_id}' not found.",
        )
    deleted = delete_food_log(user_id, log_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Meal log '{log_id}' not found for user '{user_id}'.",
        )
    return {"deleted": True, "user_id": user_id, "log_id": log_id}


@router.post("/workouts", status_code=status.HTTP_201_CREATED)
def log_workout_endpoint(
    payload: WorkoutLogRequest,
    current_user_id: str = Depends(get_current_user_id),
) -> dict[str, Any]:
    """Append a monotonically numbered workout session and its sets."""
    cleaned_user_id = payload.user_id.strip()
    ensure_same_user(cleaned_user_id, current_user_id)
    if get_user(cleaned_user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{payload.user_id}' not found.",
        )
    resolved_date = resolve_and_validate_date(payload.session_date)
    try:
        return log_workout_session(
            user_id=cleaned_user_id,
            sets=[item.model_dump() for item in payload.sets],
            session_date=resolved_date,
            notes=payload.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/workouts/{user_id}")
def get_workouts_endpoint(
    user_id: str,
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
) -> list[dict[str, Any]]:
    """Return user-scoped workout session history within optional date bounds."""
    if get_user(user_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_id}' not found.",
        )
    try:
        return get_session_history(
            user_id=user_id,
            start_date=start_date,
            end_date=end_date,
        )
    except ValueError as exc:
        msg = str(exc)
        if (
            "before 1970" in msg
            or "Invalid date range" in msg
            or "not supported" in msg
        ):
            raise HTTPException(status_code=422, detail=msg) from exc
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg) from exc
