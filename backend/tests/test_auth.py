from __future__ import annotations

import io
import sys
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.main as app_main
from app.auth import (
    SESSION_COOKIE_NAME,
    SESSION_MAX_AGE_SECONDS,
    create_session_token,
    get_cors_origins,
    hash_password,
    verify_password,
    verify_session_token,
)
from app.db.repositories import create_user, upsert_catalog_item
from app.services.food_engine import log_meal_item
from app.utils import hash_password as hash_password_cli

TEST_SECRET = "test-secret-key-with-at-least-32-bytes-123456"
USER_A_USER = "alpha"
USER_A_PASS = "alpha-strong-pass-1"
USER_B_USER = "bravo"
USER_B_PASS = "bravo-strong-pass-2"


def _seed_test_data(db_path: Path) -> str:
    create_user("user_a", "User A", "mesomorph", 2100, 150.0, db_path=db_path)
    create_user("user_b", "User B", "endomorph", 2600, 180.0, db_path=db_path)
    upsert_catalog_item(
        {
            "food_id": "whey_test",
            "name": "Whey Test",
            "aliases": ["whey"],
            "category": "custom_staple",
            "base_unit": "serving",
            "base_amount": 1.0,
            "calories_per_base": 120.0,
            "protein_per_base_g": 25.0,
            "carbs_per_base_g": 1.0,
            "fat_per_base_g": 0.5,
            "source": "CUSTOM",
            "priority": 1,
        },
        db_path=db_path,
    )
    meal_b = log_meal_item("user_b", "whey_test", 1.0, logged_date="2026-02-10", db_path=db_path)
    return meal_b["log_id"]


@pytest.fixture()
def auth_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_SECRET_KEY", TEST_SECRET)
    monkeypatch.setenv("USER_A_USERNAME", USER_A_USER)
    monkeypatch.setenv("USER_A_PASSWORD_HASH", hash_password(USER_A_PASS))
    monkeypatch.setenv("USER_B_USERNAME", USER_B_USER)
    monkeypatch.setenv("USER_B_PASSWORD_HASH", hash_password(USER_B_PASS))
    monkeypatch.delenv("COOKIE_SECURE", raising=False)
    monkeypatch.delenv("VERCEL", raising=False)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    monkeypatch.delenv("ENV", raising=False)


def test_unauthenticated_access_returns_401(isolated_db: Path, auth_env: None) -> None:
    _seed_test_data(isolated_db)
    protected_requests: list[tuple[str, str, dict[str, Any] | None]] = [
        ("GET", "/api/auth/me", None),
        ("GET", "/api/users", None),
        ("POST", "/api/users", {"user_id": "user_a", "display_name": "A", "body_model_type": "mesomorph", "daily_calorie_target": 2000, "daily_protein_target_g": 140}),
        ("PATCH", "/api/users/user_a", {"display_name": "New"}),
        ("GET", "/api/dashboard/user_a", None),
        ("GET", "/api/compare?user_a=user_a&user_b=user_b", None),
        ("POST", "/api/summary/user_a", {"date": "2026-02-10"}),
        ("GET", "/api/foods/search?q=whey", None),
        ("POST", "/api/foods/lookup", {"query": "paneer"}),
        ("POST", "/api/catalog/custom", {"name": "Oats", "base_unit": "g", "base_amount": 100, "calories_per_base": 389, "protein_per_base_g": 17}),
        ("POST", "/api/meals/parse", {"raw_text": "2 eggs"}),
        ("POST", "/api/meals", {"user_id": "user_a", "food_id": "whey_test", "quantity": 1}),
        ("GET", "/api/meals/user_a", None),
        ("DELETE", "/api/meals/user_a/nonexistent", None),
        ("POST", "/api/workouts", {"user_id": "user_a", "sets": [{"exercise_id": "bench", "muscle_group": "chest", "weight_kg": 60, "reps": 8}]}),
        ("GET", "/api/workouts/user_a", None),
    ]

    with TestClient(app_main.app) as client:
        assert client.get("/health").status_code == 200
        assert client.get("/favicon.ico").status_code == 200
        for method, url, body in protected_requests:
            res = client.request(method, url, json=body)
            assert res.status_code == 401, (method, url, res.status_code, res.text)


def test_valid_login_sets_httponly_cookie_and_me_returns_user_id(
    isolated_db: Path,
    auth_env: None,
) -> None:
    _seed_test_data(isolated_db)

    for username, password, expected_id in (
        (USER_A_USER, USER_A_PASS, "user_a"),
        (USER_B_USER, USER_B_PASS, "user_b"),
    ):
        with TestClient(app_main.app) as client:
            res = client.post(
                "/api/auth/login",
                json={"username": username, "password": password},
            )
            assert res.status_code == 200, res.text
            assert res.json() == {"user_id": expected_id}

            set_cookie = res.headers.get("set-cookie", "").lower()
            assert f"{SESSION_COOKIE_NAME}=" in set_cookie
            assert "httponly" in set_cookie
            assert "samesite=lax" in set_cookie
            assert f"max-age={SESSION_MAX_AGE_SECONDS}" in set_cookie
            assert "secure" not in set_cookie

            me = client.get("/api/auth/me")
            assert me.status_code == 200
            assert me.json() == {"user_id": expected_id}


def test_production_login_sets_secure_cookie(
    isolated_db: Path,
    auth_env: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("VERCEL_ENV", "production")

    with TestClient(app_main.app) as client:
        res = client.post(
            "/api/auth/login",
            json={"username": USER_A_USER, "password": USER_A_PASS},
        )
        assert res.status_code == 200
        set_cookie = res.headers.get("set-cookie", "").lower()
        assert "secure" in set_cookie
        assert "httponly" in set_cookie


def test_invalid_credentials_return_401(isolated_db: Path, auth_env: None) -> None:
    with TestClient(app_main.app) as client:
        wrong_pw = client.post(
            "/api/auth/login",
            json={"username": USER_A_USER, "password": "wrong-password"},
        )
        assert wrong_pw.status_code == 401
        assert SESSION_COOKIE_NAME not in wrong_pw.cookies

        wrong_user = client.post(
            "/api/auth/login",
            json={"username": "nobody", "password": USER_A_PASS},
        )
        assert wrong_user.status_code == 401
        assert SESSION_COOKIE_NAME not in wrong_user.cookies


def test_user_a_cannot_mutate_user_b_returns_403_and_can_compare(
    isolated_db: Path,
    auth_env: None,
) -> None:
    meal_b_id = _seed_test_data(isolated_db)

    with TestClient(app_main.app) as client:
        login = client.post(
            "/api/auth/login",
            json={"username": USER_A_USER, "password": USER_A_PASS},
        )
        assert login.status_code == 200

        assert (
            client.post(
                "/api/users",
                json={
                    "user_id": "user_b",
                    "display_name": "Hack",
                    "body_model_type": "mesomorph",
                    "daily_calorie_target": 1000,
                    "daily_protein_target_g": 50,
                },
            ).status_code
            == 403
        )
        assert (
            client.patch(
                "/api/users/user_b",
                json={"display_name": "Tampered"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/meals",
                json={
                    "user_id": "user_b",
                    "food_id": "whey_test",
                    "quantity": 1.0,
                    "logged_date": "2026-02-10",
                },
            ).status_code
            == 403
        )
        assert client.delete(f"/api/meals/user_b/{meal_b_id}").status_code == 403
        assert (
            client.post(
                "/api/workouts",
                json={
                    "user_id": "user_b",
                    "sets": [
                        {
                            "exercise_id": "squat",
                            "muscle_group": "legs",
                            "weight_kg": 100.0,
                            "reps": 5,
                        }
                    ],
                    "session_date": "2026-02-10",
                },
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/summary/user_b",
                json={"date": "2026-02-10"},
            ).status_code
            == 403
        )

        # Read-only compare mode remains accessible to authenticated users.
        cmp_res = client.get(
            "/api/compare",
            params={"user_a": "user_a", "user_b": "user_b", "date": "2026-02-10"},
        )
        assert cmp_res.status_code == 200
        assert cmp_res.json()["user_b"]["nutrition"]["consumed_calories"] == 120.0

        # Own mutation still succeeds.
        own_meal = client.post(
            "/api/meals",
            json={
                "user_id": "user_a",
                "food_id": "whey_test",
                "quantity": 1.0,
                "logged_date": "2026-02-10",
            },
        )
        assert own_meal.status_code == 201


def test_logout_clears_cookie_and_invalidates_me(
    isolated_db: Path,
    auth_env: None,
) -> None:
    with TestClient(app_main.app) as client:
        login = client.post(
            "/api/auth/login",
            json={"username": USER_A_USER, "password": USER_A_PASS},
        )
        assert login.status_code == 200
        assert client.get("/api/auth/me").status_code == 200

        logout = client.post("/api/auth/logout")
        assert logout.status_code == 200
        assert logout.json() == {"logged_out": True}
        set_cookie = logout.headers.get("set-cookie", "").lower()
        assert f"{SESSION_COOKIE_NAME}=" in set_cookie
        assert "max-age=0" in set_cookie

        assert client.get("/api/auth/me").status_code == 401


def test_token_tampering_and_expiry_rejected(auth_env: None) -> None:
    valid = create_session_token("user_a", ttl_seconds=60)
    assert verify_session_token(valid) == "user_a"

    payload_b64, sig_b64 = valid.split(".")
    tampered_sig = sig_b64[:-1] + ("A" if sig_b64[-1] != "A" else "B")
    assert verify_session_token(f"{payload_b64}.{tampered_sig}") is None
    assert verify_session_token("not-a-valid-token") is None

    expired = create_session_token("user_a", ttl_seconds=-1)
    assert verify_session_token(expired) is None

    # Sanity check clock offset
    assert verify_session_token(create_session_token("user_b", ttl_seconds=int(time.time()) % 10 + 10)) == "user_b"


def test_password_hash_helper_and_cli(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    stored = hash_password("gym-session-123")
    assert stored.startswith("scrypt:")
    assert verify_password("gym-session-123", stored) is True
    assert verify_password("wrong", stored) is False
    assert verify_password("gym-session-123", "malformed-hash") is False

    # Dollar-delimited variant also accepted.
    assert verify_password("gym-session-123", stored.replace(":", "$")) is True

    # Non-interactive CLI usage (piped stdin).
    fake_stdin = io.StringIO("cli-secret-pw\n")
    monkeypatch.setattr(fake_stdin, "isatty", lambda: False)
    monkeypatch.setattr(sys, "stdin", fake_stdin)
    assert hash_password_cli.main() == 0
    cli_hash = capsys.readouterr().out.strip()
    assert verify_password("cli-secret-pw", cli_hash) is True


def test_cors_origins_rejects_wildcard(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ORIGINS", "*, https://my-app.vercel.app/ , http://localhost:3000")
    assert get_cors_origins() == ["https://my-app.vercel.app", "http://localhost:3000"]

    monkeypatch.setenv("CORS_ORIGINS", "*")
    assert "*" not in get_cors_origins()


def test_missing_secret_key_fails_closed(isolated_db: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AUTH_SECRET_KEY", raising=False)
    monkeypatch.setenv("USER_A_USERNAME", USER_A_USER)
    monkeypatch.setenv("USER_A_PASSWORD_HASH", hash_password(USER_A_PASS))

    with TestClient(app_main.app) as client:
        assert (
            client.post(
                "/api/auth/login",
                json={"username": USER_A_USER, "password": USER_A_PASS},
            ).status_code
            == 503
        )
        assert client.get("/api/auth/me").status_code == 401
