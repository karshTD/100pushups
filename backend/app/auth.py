from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Final

from fastapi import HTTPException, Request, status

SESSION_COOKIE_NAME: Final[str] = "ft_session"
SESSION_MAX_AGE_SECONDS: Final[int] = 30 * 24 * 60 * 60  # 30 days
ALLOWED_USER_IDS: Final[tuple[str, ...]] = ("user_a", "user_b")

SCRYPT_N: Final[int] = 16384
SCRYPT_R: Final[int] = 8
SCRYPT_P: Final[int] = 1
SCRYPT_DKLEN: Final[int] = 64
_MAX_SCRYPT_N: Final[int] = 1 << 20
_MAX_SCRYPT_R: Final[int] = 32
_MAX_SCRYPT_P: Final[int] = 16

DEFAULT_CORS_ORIGINS: Final[list[str]] = [
    "http://localhost:5173",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:3000",
]


class AuthConfigError(RuntimeError):
    """Raised when required authentication environment variables are missing."""


def is_production() -> bool:
    """Return True when cookies should be marked Secure (production environments)."""
    explicit = os.getenv("COOKIE_SECURE", "").strip().lower()
    if explicit in ("1", "true", "yes"):
        return True
    if explicit in ("0", "false", "no"):
        return False

    env_name = (
        os.getenv("VERCEL_ENV")
        or os.getenv("APP_ENV")
        or os.getenv("ENVIRONMENT")
        or os.getenv("ENV")
        or ""
    ).strip().lower()
    return env_name in ("production", "prod") or os.getenv("VERCEL") == "1"


def get_auth_secret_key() -> str:
    """Return the signing secret from AUTH_SECRET_KEY or raise AuthConfigError."""
    secret = os.getenv("AUTH_SECRET_KEY", "").strip()
    if not secret:
        raise AuthConfigError("AUTH_SECRET_KEY environment variable is not configured.")
    return secret


def get_cors_origins() -> list[str]:
    """Parse explicit CORS origins from CORS_ORIGINS env var (rejecting wildcard '*')."""
    raw = os.getenv("CORS_ORIGINS", "").strip()
    if not raw:
        return list(DEFAULT_CORS_ORIGINS)
    origins = [
        origin.strip().rstrip("/")
        for origin in raw.split(",")
        if origin.strip() and origin.strip() != "*"
    ]
    return origins or list(DEFAULT_CORS_ORIGINS)


def hash_password(password: str) -> str:
    """Hash a plaintext password using stdlib hashlib.scrypt."""
    if not password:
        raise ValueError("Password must be non-empty.")
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return f"scrypt:{SCRYPT_N}:{SCRYPT_R}:{SCRYPT_P}:{salt.hex()}:{derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored scrypt hash in constant time."""
    if not password or not stored_hash:
        return False

    separator = ":" if ":" in stored_hash else "$"
    parts = stored_hash.strip().split(separator)
    if len(parts) != 6 or parts[0] != "scrypt":
        return False

    try:
        n = int(parts[1])
        r = int(parts[2])
        p = int(parts[3])
        if n <= 1 or (n & (n - 1)) != 0 or n > _MAX_SCRYPT_N:
            return False
        if r <= 0 or r > _MAX_SCRYPT_R or p <= 0 or p > _MAX_SCRYPT_P:
            return False
        salt = bytes.fromhex(parts[4])
        expected = bytes.fromhex(parts[5])
        if not salt or not expected:
            return False
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=n,
            r=r,
            p=p,
            dklen=len(expected),
        )
    except (ValueError, MemoryError):
        return False

    return hmac.compare_digest(derived, expected)


def _load_configured_users() -> list[tuple[str, str, str]]:
    """Return configured (user_id, username, password_hash) tuples from env vars."""
    return [
        (
            "user_a",
            os.getenv("USER_A_USERNAME", "").strip(),
            os.getenv("USER_A_PASSWORD_HASH", "").strip(),
        ),
        (
            "user_b",
            os.getenv("USER_B_USERNAME", "").strip(),
            os.getenv("USER_B_PASSWORD_HASH", "").strip(),
        ),
    ]


def verify_user_credentials(username: str, password: str) -> str | None:
    """Validate username/password against USER_A_* / USER_B_* env vars in constant time."""
    cleaned_username = username.strip()
    if not cleaned_username or not password:
        return None

    matched_user_id: str | None = None
    for user_id, env_username, env_hash in _load_configured_users():
        if not env_username or not env_hash:
            continue
        user_ok = hmac.compare_digest(
            cleaned_username.encode("utf-8"),
            env_username.encode("utf-8"),
        )
        # Always verify password hash to avoid leaking username validity via timing.
        pass_ok = verify_password(password, env_hash)
        if user_ok and pass_ok:
            matched_user_id = user_id

    return matched_user_id


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("ascii"))


def create_session_token(
    user_id: str,
    *,
    ttl_seconds: int = SESSION_MAX_AGE_SECONDS,
) -> str:
    """Create a signed HMAC-SHA256 session token for user_a or user_b."""
    if user_id not in ALLOWED_USER_IDS:
        raise ValueError(f"Unsupported user_id '{user_id}'.")
    secret = get_auth_secret_key()
    now = int(time.time())
    payload = {"sub": user_id, "iat": now, "exp": now + ttl_seconds}
    payload_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(
        secret.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def verify_session_token(token: str) -> str | None:
    """Verify signature and expiry of a session token, returning user_id or None."""
    if not token:
        return None
    parts = token.split(".")
    if len(parts) != 2:
        return None

    payload_b64, sig_b64 = parts
    try:
        secret = get_auth_secret_key()
        provided_sig = _b64url_decode(sig_b64)
    except (AuthConfigError, ValueError):
        return None

    expected_sig = hmac.new(
        secret.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        return None

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None

    if not isinstance(payload, dict):
        return None

    sub = payload.get("sub")
    exp = payload.get("exp")
    if not isinstance(sub, str) or sub not in ALLOWED_USER_IDS:
        return None
    if not isinstance(exp, int) or isinstance(exp, bool) or exp <= int(time.time()):
        return None

    return sub


def get_current_user_id(request: Request) -> str:
    """FastAPI dependency that validates the ft_session cookie and returns user_a or user_b."""
    token = request.cookies.get(SESSION_COOKIE_NAME)
    user_id = verify_session_token(token) if token else None
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return user_id


def ensure_same_user(target_user_id: str, current_user_id: str) -> None:
    """Raise 403 Forbidden if an authenticated user attempts to mutate another user's data."""
    if target_user_id != current_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: you can only modify your own data.",
        )
