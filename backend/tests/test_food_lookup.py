from __future__ import annotations

import json
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.connection import get_connection
from app.db.repositories import create_user
from app.services import gemini_service


def _table_counts(db_path: Path) -> tuple[int, int]:
    conn = get_connection(db_path)
    try:
        catalog_count = int(conn.execute("SELECT COUNT(*) FROM food_catalog;").fetchone()[0])
        logs_count = int(conn.execute("SELECT COUNT(*) FROM food_logs;").fetchone()[0])
        return catalog_count, logs_count
    finally:
        conn.close()


def _make_mock_response(
    text: str,
    chunks: list[tuple[str | None, str | None]] | None = None,
) -> SimpleNamespace:
    grounding_chunks = []
    if chunks is not None:
        for title, uri in chunks:
            grounding_chunks.append(
                SimpleNamespace(
                    web=SimpleNamespace(title=title, uri=uri, domain=None)
                )
            )
    metadata = SimpleNamespace(grounding_chunks=grounding_chunks) if chunks is not None else None
    candidate = SimpleNamespace(grounding_metadata=metadata)
    return SimpleNamespace(text=text, candidates=[candidate])


class _FakeModels:
    def __init__(self, handler: Any) -> None:
        self._handler = handler
        self.calls: list[dict[str, Any]] = []

    def generate_content(self, *, model: str, contents: str, config: Any) -> Any:
        self.calls.append({"model": model, "contents": contents, "config": config})
        return self._handler(model=model, contents=contents, config=config)


class _FakeClient:
    def __init__(self, handler: Any) -> None:
        self.models = _FakeModels(handler)


def test_food_lookup_returns_macros_citations_and_no_db_writes(
    isolated_db: Path,
    monkeypatch: pytest.MonkeyPatch,
    auth_as,
) -> None:
    import app.main as app_main

    create_user("lookup_u", "Lookup User", "mesomorph", 2100, 140.0, db_path=isolated_db)
    before_counts = _table_counts(isolated_db)

    model_json = json.dumps(
        {
            "food_name": "Sattu Paratha (cooked)",
            "base_amount": 100,
            "base_unit": "g",
            "calories": 284,
            "protein_g": 11.2,
            "carbs_g": 41.5,
            "fat_g": 8.4,
            "preparation_note": "Cooked whole-wheat paratha stuffed with roasted chana sattu and light ghee",
            "confidence": "medium",
        }
    )
    fake_client = _FakeClient(
        lambda **_: _make_mock_response(f"```json\n{model_json}\n```")
    )
    monkeypatch.setattr(gemini_service, "_get_gemini_config", lambda: ("fake-key", "gemini-test"))
    monkeypatch.setattr(gemini_service, "_build_client", lambda _key: fake_client)
    monkeypatch.setattr(
        gemini_service,
        "_search_web_for_food",
        lambda _q, max_results=6: [
            {
                "title": "Healthline Nutrition",
                "url": "https://www.healthline.com/nutrition/sattu",
                "snippet": "Sattu paratha nutrition facts per 100g: 284 kcal, 11.2g protein.",
            },
            {
                "title": "Duplicate Source",
                "url": "https://www.healthline.com/nutrition/sattu",
                "snippet": "Duplicate url should be skipped.",
            },
            {
                "title": "Unsafe Link",
                "url": "javascript:alert(1)",
                "snippet": "Should be filtered out.",
            },
            {
                "title": "Relative Redirect",
                "url": "",
                "snippet": "Snippet usable for extraction, no clickable URL.",
            },
            {
                "title": "IFCT / Nutrition Guide",
                "url": "https://example.org/sattu-paratha",
                "snippet": "Carbs 41.5g, fat 8.4g.",
            },
        ],
    )

    with auth_as("lookup_u"), TestClient(app_main.app) as client:
        res = client.post("/api/foods/lookup", json={"query": "sattu paratha"})

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["food_name"] == "Sattu Paratha (cooked)"
    assert body["base_amount"] == 100.0
    assert body["base_unit"] == "g"
    assert body["calories"] == 284.0
    assert body["protein_g"] == 11.2
    assert body["carbs_g"] == 41.5
    assert body["fat_g"] == 8.4
    assert "roasted chana sattu" in body["preparation_note"]
    assert body["confidence"] == "medium"
    assert body["sources"] == [
        {"title": "Healthline Nutrition", "url": "https://www.healthline.com/nutrition/sattu"},
        {"title": "IFCT / Nutrition Guide", "url": "https://example.org/sattu-paratha"},
    ]

    # Confirm Gemini received the retrieved web snippets and used JSON extraction (not paid search tool).
    assert len(fake_client.models.calls) == 1
    assert "Sattu paratha nutrition facts" in fake_client.models.calls[0]["contents"]
    config = fake_client.models.calls[0]["config"]
    assert config.response_mime_type == "application/json"

    # Strict non-mutation: zero writes to food_catalog or food_logs.
    assert _table_counts(isolated_db) == before_counts


def test_food_lookup_falls_back_to_empty_sources_when_no_http_urls(
    isolated_db: Path,
    monkeypatch: pytest.MonkeyPatch,
    auth_as,
) -> None:
    import app.main as app_main

    model_json = json.dumps(
        {
            "food_name": "Amul High Protein Lassi",
            "base_amount": 100,
            "base_unit": "ml",
            "calories": 54,
            "protein_g": 7.5,
            "carbs_g": 5.0,
            "fat_g": 0.4,
            "preparation_note": "Ready-to-drink packaged lassi (per 100 ml)",
            "confidence": "high",
        }
    )
    fake_client = _FakeClient(lambda **_: _make_mock_response(model_json))
    monkeypatch.setattr(gemini_service, "_get_gemini_config", lambda: ("fake-key", "gemini-test"))
    monkeypatch.setattr(gemini_service, "_build_client", lambda _key: fake_client)
    monkeypatch.setattr(
        gemini_service,
        "_search_web_for_food",
        lambda _q, max_results=6: [
            {"title": "Snippet Only", "url": "", "snippet": "200ml has 108 kcal and 15g protein."}
        ],
    )

    with auth_as("user_a"), TestClient(app_main.app) as client:
        res = client.post("/api/foods/lookup", json={"query": "amul high protein lassi"})

    assert res.status_code == 200, res.text
    assert res.json()["sources"] == []
    assert res.json()["base_unit"] == "ml"


@pytest.mark.parametrize("bad_query", ["", "   ", "\t\n", "x" * 121])
def test_food_lookup_rejects_empty_and_oversized_queries_with_422(
    isolated_db: Path,
    bad_query: str,
    auth_as,
) -> None:
    import app.main as app_main

    with auth_as("user_a"), TestClient(app_main.app) as client:
        res = client.post("/api/foods/lookup", json={"query": bad_query})

    assert res.status_code == 422, (bad_query, res.text)


def test_food_lookup_missing_api_key_returns_503(
    isolated_db: Path,
    monkeypatch: pytest.MonkeyPatch,
    auth_as,
) -> None:
    import app.main as app_main

    monkeypatch.setattr(gemini_service, "_get_gemini_config", lambda: (None, "gemini-test"))
    with auth_as("user_a"), TestClient(app_main.app) as client:
        res = client.post("/api/foods/lookup", json={"query": "paneer bhurji"})

    assert res.status_code == 503, res.text
    assert "GEMINI_API_KEY" in res.json()["detail"]


def test_food_lookup_rate_limit_returns_503(
    isolated_db: Path,
    monkeypatch: pytest.MonkeyPatch,
    auth_as,
) -> None:
    import app.main as app_main

    def _raise_429(**_: Any) -> Any:
        raise RuntimeError("429 RESOURCE_EXHAUSTED: quota exceeded")

    fake_client = _FakeClient(_raise_429)
    monkeypatch.setattr(gemini_service, "_get_gemini_config", lambda: ("fake-key", "gemini-test"))
    monkeypatch.setattr(gemini_service, "_build_client", lambda _key: fake_client)
    monkeypatch.setattr(
        gemini_service,
        "_search_web_for_food",
        lambda _q, max_results=6: [
            {"title": "Mock Source", "url": "https://example.org/sattu", "snippet": "300 kcal"}
        ],
    )

    with auth_as("lookup_u"), TestClient(app_main.app) as client:
        res = client.post("/api/foods/lookup", json={"query": "sattu paratha"})

    assert res.status_code == 503, res.text
    assert "quota" in res.json()["detail"].lower() or "rate-limited" in res.json()["detail"].lower()


@pytest.mark.parametrize(
    "bad_text",
    [
        "",
        "Sure! Here is some prose without JSON.",
        "{not valid json",
        json.dumps(
            {
                "food_name": "Bad Unit Food",
                "base_amount": 100,
                "base_unit": "katori",
                "calories": 100,
                "protein_g": 5,
                "carbs_g": 10,
                "fat_g": 2,
            }
        ),
        json.dumps(
            {
                "food_name": "Negative Macro Food",
                "base_amount": 100,
                "base_unit": "g",
                "calories": -10,
                "protein_g": 5,
                "carbs_g": 10,
                "fat_g": 2,
            }
        ),
    ],
)
def test_food_lookup_malformed_model_json_returns_502(
    isolated_db: Path,
    monkeypatch: pytest.MonkeyPatch,
    bad_text: str,
    auth_as,
) -> None:
    import app.main as app_main

    fake_client = _FakeClient(lambda **_: _make_mock_response(bad_text, chunks=[]))
    monkeypatch.setattr(gemini_service, "_get_gemini_config", lambda: ("fake-key", "gemini-test"))
    monkeypatch.setattr(gemini_service, "_build_client", lambda _key: fake_client)
    monkeypatch.setattr(
        gemini_service,
        "_search_web_for_food",
        lambda _q, max_results=6: [
            {"title": "Mock Source", "url": "https://example.org/paneer", "snippet": "265 kcal"}
        ],
    )

    with auth_as("user_a"), TestClient(app_main.app) as client:
        res = client.post("/api/foods/lookup", json={"query": "paneer bhurji"})

    assert res.status_code == 502, (bad_text, res.text)
    assert "manual" in res.json()["detail"].lower()


def test_custom_catalog_persists_web_lookup_source_and_prevents_duplicates(
    isolated_db: Path,
    auth_as,
) -> None:
    import app.main as app_main

    payload = {
        "name": "Sattu Paratha (cooked)",
        "base_unit": "g",
        "base_amount": 100,
        "calories_per_base": 284,
        "protein_per_base_g": 11.2,
        "carbs_per_base_g": 41.5,
        "fat_per_base_g": 8.4,
        "priority": 1,
        "source": "web_lookup",
    }

    with auth_as("user_a"), TestClient(app_main.app) as client:
        created = client.post("/api/catalog/custom", json=payload)
        assert created.status_code == 201, created.text
        body = created.json()
        assert body["source"] == "web_lookup"
        assert body["priority"] == 1

        dup = client.post(
            "/api/catalog/custom",
            json={**payload, "name": "  sattu paratha (cooked)  "},
        )
        assert dup.status_code == 409, dup.text

        bad_unit = client.post(
            "/api/catalog/custom",
            json={**payload, "name": "Other Food", "base_unit": "cup"},
        )
        assert bad_unit.status_code == 400, bad_unit.text

        neg_macro = client.post(
            "/api/catalog/custom",
            json={**payload, "name": "Bad Macro", "protein_per_base_g": -1},
        )
        assert neg_macro.status_code == 400, neg_macro.text

        bad_source = client.post(
            "/api/catalog/custom",
            json={**payload, "name": "Bad Source", "source": "arbitrary_source"},
        )
        assert bad_source.status_code == 400, bad_source.text


def test_workout_supports_calves_muscle_group(isolated_db: Path, auth_as) -> None:
    import app.main as app_main

    create_user("calf_u", "Calf User", "mesomorph", 2200, 150.0, db_path=isolated_db)
    with auth_as("calf_u"), TestClient(app_main.app) as client:
        res = client.post(
            "/api/workouts",
            json={
                "user_id": "calf_u",
                "session_date": "2026-12-20",
                "sets": [
                    {
                        "exercise_id": "standing_calf_raise",
                        "muscle_group": "calves",
                        "weight_kg": 60,
                        "reps": 15,
                    }
                ],
            },
        )
        assert res.status_code == 201, res.text
        dash = client.get("/api/dashboard/calf_u", params={"date": "2026-12-20"})
        assert dash.status_code == 200, dash.text
        assert dash.json()["muscle_heatmap"]["calves"]["hits"] == 1
