from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel

from app.auth import (
    SESSION_COOKIE_NAME,
    SESSION_MAX_AGE_SECONDS,
    AuthConfigError,
    create_session_token,
    get_auth_secret_key,
    get_current_user_id,
    is_production,
    verify_user_credentials,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str
    password: str


@router.post("/login")
def login_endpoint(payload: LoginRequest, response: Response) -> dict[str, str]:
    """Authenticate a user via env-configured credentials and set the HttpOnly session cookie."""
    try:
        get_auth_secret_key()
    except AuthConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    user_id = verify_user_credentials(payload.username, payload.password)
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    token = create_session_token(user_id)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_MAX_AGE_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_production(),
        path="/",
    )
    return {"user_id": user_id}


@router.post("/logout")
def logout_endpoint(response: Response) -> dict[str, bool]:
    """Clear the session cookie."""
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        httponly=True,
        samesite="lax",
        secure=is_production(),
        path="/",
    )
    return {"logged_out": True}


@router.get("/me")
def me_endpoint(current_user_id: str = Depends(get_current_user_id)) -> dict[str, str]:
    """Return the authenticated user's id."""
    return {"user_id": current_user_id}
