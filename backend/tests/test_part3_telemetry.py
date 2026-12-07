from __future__ import annotations

import sys
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.config as app_config
import app.db.connection as db_connection
import app.db.repositories as repositories
import app.main as app_main
from app.db.repositories import create_user, upsert_catalog_item
from app.services.analytics_service import get_user_analytics, resolve_streak_tier
from app.services.food_engine import log_meal_item
from app.services.workout_engine import log_workout_session
from scripts.seed_my_history import seed_history


@pytest.fixture()
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db_path = tmp_path / "part3_test.db"
    orig_get_connection = db_connection.get_connection
    orig_init_db = db_connection.init_db

    monkeypatch.setattr(app_config, "DB_PATH", db_path)
    monkeypatch.setattr(db_connection, "DB_PATH", db_path)
    monkeypatch.setattr(repositories, "DB_PATH", db_path)
    monkeypatch.setattr(
        db_connection,
        "get_connection",
        lambda _db_path=db_path: orig_get_connection(db_path),
    )
    monkeypatch.setattr(
        repositories,
        "get_connection",
        lambda _db_path=db_path: orig_get_connection(db_path),
    )
    monkeypatch.setattr(
        db_connection,
        "init_db",
        lambda _db_path=db_path: orig_init_db(db_path),
    )
    monkeypatch.setattr(
        app_main,
        "init_db",
        lambda _db_path=db_path: orig_init_db(db_path),
    )

    orig_init_db(db_path)
    return db_path


def _seed_staple(db_path: Path) -> None:
    upsert_catalog_item(
        {
            "food_id": "test_chicken",
            "name": "Test Chicken Breast",
            "aliases": ["chicken"],
            "category": "custom_staple",
            "base_unit": "g",
            "base_amount": 100.0,
            "calories_per_base": 120.0,
            "protein_per_base_g": 22.5,
            "carbs_per_base_g": 1.5,
            "fat_per_base_g": 2.6,
            "source": "CUSTOM",
            "priority": 1,
        },
        db_path=db_path,
    )


def test_historical_date_hopping_and_macro_consistency(isolated_db: Path) -> None:
    seed_history(db_path=isolated_db)
    create_user("user_b", "User B", "endomorph", 2400, 200.0, db_path=isolated_db)

    with TestClient(app_main.app) as client:
        for target_dt, expected_protein in (
            ("2026-09-16", 210.0),
            ("2026-09-28", 138.0),
            ("2026-12-04", 110.0),
        ):
            res = client.get("/api/dashboard/user_a", params={"date": target_dt})
            assert res.status_code == 200
            data = res.json()

            nutrition = data["nutrition"]
            meals = data["logged_meals"]
            assert len(meals) > 0
            assert nutrition["meal_count"] == len(meals)
            assert nutrition["consumed_protein_g"] == expected_protein
            assert nutrition["consumed_carbs_g"] > 0
            assert nutrition["consumed_fat_g"] > 0

            assert round(sum(m["calories"] for m in meals), 2) == nutrition["consumed_calories"]
            assert round(sum(m["protein_g"] for m in meals), 2) == nutrition["consumed_protein_g"]
            assert round(sum(m["carbs_g"] for m in meals), 2) == nutrition["consumed_carbs_g"]
            assert round(sum(m["fat_g"] for m in meals), 2) == nutrition["consumed_fat_g"]

            if target_dt == "2026-09-28":
                session_dates = [s["session_date"] for s in data["progression"]["by_session"]]
                assert session_dates[-1] == "2026-09-28"
                assert all(d <= "2026-09-28" for d in session_dates)
                assert data["muscle_heatmap"]["chest"]["hits"] >= 1

        cmp_res = client.get(
            "/api/compare",
            params={"user_a": "user_a", "user_b": "user_b", "date": "2026-09-28"},
        )
        assert cmp_res.status_code == 200
        cmp_data = cmp_res.json()
        assert cmp_data["target_date"] == "2026-09-28"
        assert cmp_data["user_a"]["nutrition"]["consumed_protein_g"] == 138.0
        assert cmp_data["user_b"]["nutrition"]["consumed_protein_g"] == 0.0


def test_future_date_rejection_returns_422(isolated_db: Path) -> None:
    _seed_staple(isolated_db)
    create_user("user_a", "User A", "mesomorph", 2200, 120.0, db_path=isolated_db)

    with TestClient(app_main.app) as client:
        dash_res = client.get("/api/dashboard/user_a", params={"date": "2099-01-01"})
        assert dash_res.status_code == 422

        meal_res = client.post(
            "/api/meals",
            json={
                "user_id": "user_a",
                "food_id": "test_chicken",
                "quantity": 100.0,
                "logged_date": "2099-01-01",
            },
        )
        assert meal_res.status_code == 422

        workout_res = client.post(
            "/api/workouts",
            json={
                "user_id": "user_a",
                "sets": [
                    {"exercise_id": "bench_press", "muscle_group": "chest", "weight_kg": 60.0, "reps": 8}
                ],
                "session_date": "2099-01-01",
            },
        )
        assert workout_res.status_code == 422


def test_backdated_workout_chronological_ordering_and_heatmap(isolated_db: Path) -> None:
    create_user("user_b", "User B", "endomorph", 2400, 200.0, db_path=isolated_db)
    today_dt = date.today()
    yesterday_dt = today_dt - timedelta(days=1)
    today_str = today_dt.isoformat()
    yesterday_str = yesterday_dt.isoformat()

    with TestClient(app_main.app) as client:
        # Insert today's workout first, then backdate yesterday's workout second.
        res_today = client.post(
            "/api/workouts",
            json={
                "user_id": "user_b",
                "sets": [
                    {"exercise_id": "bench_press", "muscle_group": "chest", "weight_kg": 90.0, "reps": 6}
                ],
                "session_date": today_str,
            },
        )
        assert res_today.status_code == 201

        res_yesterday = client.post(
            "/api/workouts",
            json={
                "user_id": "user_b",
                "sets": [
                    {"exercise_id": "barbell_row", "muscle_group": "back", "weight_kg": 75.0, "reps": 8}
                ],
                "session_date": yesterday_str,
            },
        )
        assert res_yesterday.status_code == 201

        dash_today = client.get("/api/dashboard/user_b", params={"date": today_str})
        assert dash_today.status_code == 200
        payload_today = dash_today.json()

        by_session = payload_today["progression"]["by_session"]
        assert len(by_session) == 2
        assert by_session[0]["session_date"] == yesterday_str
        assert by_session[0]["max_weight_kg"] == 75.0
        assert by_session[1]["session_date"] == today_str
        assert by_session[1]["max_weight_kg"] == 90.0

        assert payload_today["muscle_heatmap"]["back"]["hits"] == 1
        assert payload_today["muscle_heatmap"]["chest"]["hits"] == 1

        dash_yesterday = client.get("/api/dashboard/user_b", params={"date": yesterday_str})
        assert dash_yesterday.status_code == 200
        payload_yesterday = dash_yesterday.json()
        assert len(payload_yesterday["progression"]["by_session"]) == 1
        assert payload_yesterday["progression"]["by_session"][0]["session_date"] == yesterday_str


@pytest.mark.parametrize(
    ("points", "expected_tier", "expected_shade"),
    [
        (0, "spark", 0),
        (19, "spark", 0),
        (20, "ember", 1),
        (59, "ember", 1),
        (60, "blaze", 2),
        (119, "blaze", 2),
        (120, "inferno", 3),
    ],
)
def test_streak_non_linear_tier_thresholds(
    points: int,
    expected_tier: str,
    expected_shade: int,
) -> None:
    resolved = resolve_streak_tier(points)
    assert resolved["tier_label"] == expected_tier
    assert resolved["shade_tier"] == expected_shade


def test_streak_dual_log_bonus_and_two_day_gap_reset(isolated_db: Path) -> None:
    _seed_staple(isolated_db)
    create_user("user_a", "User A", "mesomorph", 2200, 120.0, db_path=isolated_db)

    start = date(2026, 3, 1)
    # 10 consecutive dual-log days => 10 days, 20 pts (ember)
    for offset in range(10):
        day_str = (start + timedelta(days=offset)).isoformat()
        log_meal_item("user_a", "test_chicken", 100.0, logged_date=day_str, db_path=isolated_db)
        log_workout_session(
            "user_a",
            [{"exercise_id": "bench_press", "muscle_group": "chest", "weight_kg": 60.0, "reps": 8}],
            session_date=day_str,
            db_path=isolated_db,
        )

    day_10 = get_user_analytics("user_a", target_date="2026-03-10", db_path=isolated_db)
    assert day_10["streak"]["streak_days"] == 10
    assert day_10["streak"]["streak_points"] == 20
    assert day_10["streak"]["tier_label"] == "ember"

    # 1-day grace (2026-03-11 has no logs yet): streak still preserved
    day_11 = get_user_analytics("user_a", target_date="2026-03-11", db_path=isolated_db)
    assert day_11["streak"]["streak_days"] == 10
    assert day_11["streak"]["streak_points"] == 20
    assert day_11["streak"]["active_today"] is False

    # 2-day inactivity gap (2026-03-11 and 2026-03-12 both inactive): resets both to 0
    day_12 = get_user_analytics("user_a", target_date="2026-03-12", db_path=isolated_db)
    assert day_12["streak"]["streak_days"] == 0
    assert day_12["streak"]["streak_points"] == 0
    assert day_12["streak"]["tier_label"] == "spark"


def test_over_target_protein_and_past_date_meal_deletion(isolated_db: Path) -> None:
    _seed_staple(isolated_db)
    create_user("user_a", "User A", "mesomorph", 2200, 120.0, db_path=isolated_db)

    with TestClient(app_main.app) as client:
        m1 = client.post(
            "/api/meals",
            json={
                "user_id": "user_a",
                "food_id": "test_chicken",
                "quantity": 600.0,
                "logged_date": "2026-10-10",
            },
        ).json()
        m2 = client.post(
            "/api/meals",
            json={
                "user_id": "user_a",
                "food_id": "test_chicken",
                "quantity": 200.0,
                "logged_date": "2026-10-10",
            },
        ).json()

        dash_before = client.get("/api/dashboard/user_a", params={"date": "2026-10-10"}).json()
        assert dash_before["nutrition"]["consumed_protein_g"] == 180.0
        assert dash_before["nutrition"]["remaining_protein_g"] == 0.0
        assert len(dash_before["logged_meals"]) == 2

        del_res = client.delete(f"/api/meals/user_a/{m2['log_id']}")
        assert del_res.status_code == 200

        dash_after = client.get("/api/dashboard/user_a", params={"date": "2026-10-10"}).json()
        assert dash_after["nutrition"]["consumed_protein_g"] == 135.0
        assert len(dash_after["logged_meals"]) == 1
        assert dash_after["logged_meals"][0]["log_id"] == m1["log_id"]


def test_favicon_endpoint_returns_200_svg(isolated_db: Path) -> None:
    with TestClient(app_main.app) as client:
        res = client.get("/favicon.ico")
        assert res.status_code == 200
        assert "svg" in res.headers["content-type"]
        assert "<svg" in res.text
