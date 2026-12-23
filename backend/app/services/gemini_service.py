from __future__ import annotations

import json
import math
import os
import re
from typing import Any
from urllib.parse import urlparse

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.config import BASE_DIR
from app.services.food_engine import search_foods

load_dotenv(BASE_DIR / ".env")
load_dotenv()

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
FALLBACK_GEMINI_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
)
_PLACEHOLDER_KEYS = {"", "your_gemini_api_key_here"}
_GEMINI_TIMEOUT_MS = 20000
MAX_FOOD_LOOKUP_QUERY_LEN = 120
_VALID_LOOKUP_UNITS = ("g", "ml", "piece", "serving")
_LOOKUP_UNIT_ALIASES: dict[str, str] = {
    "g": "g",
    "gm": "g",
    "gms": "g",
    "gram": "g",
    "grams": "g",
    "ml": "ml",
    "milliliter": "ml",
    "milliliters": "ml",
    "millilitre": "ml",
    "millilitres": "ml",
    "piece": "piece",
    "pieces": "piece",
    "pc": "piece",
    "pcs": "piece",
    "serving": "serving",
    "servings": "serving",
    "serve": "serving",
    "portion": "serving",
}
_VALID_CONFIDENCE = {"low", "medium", "high"}


class FoodLookupUnavailableError(RuntimeError):
    """Raised when web food lookup cannot run (missing API key or rate limit/quota)."""


class FoodLookupResponseError(RuntimeError):
    """Raised when web food lookup fails upstream or returns malformed nutrition JSON."""


class ParsedMealItem(BaseModel):
    item: str = Field(..., description="Normalized food item name to look up in the catalog.")
    quantity: float = Field(..., description="Positive numeric quantity consumed.")
    unit: str = Field(..., description="Unit of measurement such as g, ml, piece, or serving.")


class ParsedMealResponse(BaseModel):
    items: list[ParsedMealItem] = Field(default_factory=list)


class CoachSummaryResponse(BaseModel):
    markdown_table: str = Field(
        ...,
        description="Compact Markdown status table covering Calories, Protein, Streak, and Top Muscle Focus.",
    )
    coaching_bullets: list[str] = Field(
        ...,
        description="2 to 3 concise, grounded coaching bullets using only supplied numbers.",
    )


def _get_gemini_config() -> tuple[str | None, str]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key in _PLACEHOLDER_KEYS:
        resolved_key: str | None = None
    else:
        resolved_key = api_key
    model = os.getenv("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL
    return resolved_key, model


def _build_client(api_key: str) -> genai.Client:
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=_GEMINI_TIMEOUT_MS,
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )


def _generate_with_model_fallback(
    client: genai.Client,
    primary_model: str,
    contents: str,
    config: types.GenerateContentConfig,
) -> Any:
    """Try primary_model first, falling back to reliable lite models on quota/availability errors."""
    candidates: list[str] = []
    for candidate in (primary_model, *FALLBACK_GEMINI_MODELS):
        if candidate and candidate not in candidates:
            candidates.append(candidate)

    last_exc: Exception | None = None
    for candidate in candidates:
        try:
            return client.models.generate_content(
                model=candidate,
                contents=contents,
                config=config,
            )
        except Exception as exc:
            last_exc = exc
    assert last_exc is not None
    raise last_exc


_UNIT_ALIASES: dict[str, str] = {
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
}


def _fallback_parse_meal_entries(raw_text: str) -> list[ParsedMealItem]:
    """Deterministic regex extraction when Gemini is unconfigured or unavailable."""
    chunks = re.split(r"(?:,|\band\b|\+|&|\n)+", raw_text.strip(), flags=re.IGNORECASE)
    entries: list[ParsedMealItem] = []
    # Accept attached units like "200g chicken" and "1.5kg paneer".
    pattern = re.compile(
        r"^\s*(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\s+(.+?)\s*$"
    )
    attached_pattern = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s*$")
    for chunk in chunks:
        text = chunk.strip()
        if not text:
            continue
        # Handle a leading "200g ..." style token where unit is attached to the number.
        attached = attached_pattern.match(text)
        if attached and attached.group(2).lower() in _UNIT_ALIASES:
            # e.g. "200g" alone is not a full entry; fall through to main pattern.
            pass
        match = pattern.match(text)
        if match:
            qty = float(match.group(1))
            raw_unit = (match.group(2) or "").lower()
            rest = match.group(3).strip()
            # Support "200g chicken breast": group(2) may be part of attached unit.
            # Re-check when rest is present but raw_unit looks like a unit prefix.
            if raw_unit in _UNIT_ALIASES:
                unit = _UNIT_ALIASES[raw_unit]
                item_name = rest
            else:
                # Unknown unit token is part of the item name (e.g. "roti").
                unit = "piece" if rest else "serving"
                item_name = f"{match.group(2)} {rest}".strip() if match.group(2) else rest
            if qty > 0 and item_name:
                entries.append(ParsedMealItem(item=item_name, quantity=qty, unit=unit))
        else:
            # No leading quantity: check for attached "200g chicken" without space.
            attached_qty = re.match(r"^\s*(\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s+(.+?)\s*$", text)
            if attached_qty:
                qty = float(attached_qty.group(1))
                raw_unit = attached_qty.group(2).lower()
                rest = attached_qty.group(3).strip()
                if raw_unit in _UNIT_ALIASES and qty > 0 and rest:
                    entries.append(
                        ParsedMealItem(item=rest, quantity=qty, unit=_UNIT_ALIASES[raw_unit])
                    )
                    continue
            entries.append(ParsedMealItem(item=text, quantity=1.0, unit="serving"))
    return entries


def _resolve_parsed_items(entries: list[ParsedMealItem]) -> list[dict[str, Any]]:
    resolved_items: list[dict[str, Any]] = []
    for entry in entries:
        item_name = entry.item.strip()
        qty = float(entry.quantity)
        if not item_name or qty <= 0:
            continue
        matches = search_foods(item_name, limit=3)
        if matches:
            top = matches[0]
            resolved_items.append(
                {
                    "item": item_name,
                    "quantity": qty,
                    "unit": entry.unit.strip(),
                    "matched": True,
                    "food_id": top["food_id"],
                    "name": top["name"],
                    "base_unit": top["base_unit"],
                    "base_amount": float(top["base_amount"]),
                    "candidates": [
                        {
                            "food_id": candidate["food_id"],
                            "name": candidate["name"],
                            "base_unit": candidate["base_unit"],
                            "base_amount": float(candidate["base_amount"]),
                        }
                        for candidate in matches
                    ],
                }
            )
        else:
            resolved_items.append(
                {
                    "item": item_name,
                    "quantity": qty,
                    "unit": entry.unit.strip(),
                    "matched": False,
                    "food_id": None,
                    "name": None,
                    "base_unit": None,
                    "base_amount": None,
                    "candidates": [],
                }
            )
    return resolved_items


def _build_fallback_summary(analytics_payload: dict[str, Any]) -> dict[str, Any]:
    nutrition = analytics_payload.get("nutrition") or {}
    streak = analytics_payload.get("streak") or {}
    heatmap = analytics_payload.get("muscle_heatmap") or {}

    consumed_cal = nutrition.get("consumed_calories", 0.0)
    target_cal = nutrition.get("target_calories", 0)
    cal_pct = nutrition.get("calorie_completion_pct", 0.0)
    rem_cal = nutrition.get("remaining_calories", 0.0)

    consumed_pro = nutrition.get("consumed_protein_g", 0.0)
    target_pro = nutrition.get("target_protein_g", 0.0)
    pro_pct = nutrition.get("protein_completion_pct", 0.0)
    rem_pro = nutrition.get("remaining_protein_g", 0.0)

    streak_days = streak.get("streak_days", 0)
    tier_label = streak.get("tier_label", "spark")

    active_muscles = [
        (group, int(info.get("hits", 0)))
        for group, info in heatmap.items()
        if isinstance(info, dict) and int(info.get("hits", 0)) > 0
    ]
    if active_muscles:
        max_hits = max(hits for _, hits in active_muscles)
        top_groups = [group for group, hits in active_muscles if hits == max_hits]
        top_focus = f"{', '.join(top_groups)} ({max_hits} {'hit' if max_hits == 1 else 'hits'})"
    else:
        top_focus = "None (all groups rested)"

    rested_groups = [
        group
        for group, info in heatmap.items()
        if isinstance(info, dict) and int(info.get("hits", 0)) == 0
    ]

    markdown_table = "\n".join(
        [
            "| Metric | Status |",
            "| --- | --- |",
            f"| Calories | {consumed_cal} / {target_cal} kcal ({cal_pct}%) |",
            f"| Protein | {consumed_pro} / {target_pro} g ({pro_pct}%) |",
            f"| Streak | {streak_days} days ({tier_label}) |",
            f"| Top Muscle Focus | {top_focus} |",
        ]
    )

    bullets = [
        f"Nutrition progress: {rem_cal} kcal and {rem_pro} g protein remaining toward today's targets.",
        f"Consistency streak stands at {streak_days} day(s) in the '{tier_label}' tier.",
    ]
    if rested_groups:
        bullets.append(
            f"Rested muscle groups in this window: {', '.join(rested_groups[:4])}."
        )
    else:
        bullets.append("All tracked muscle groups have been trained in the current window.")

    return {
        "markdown_table": markdown_table,
        "coaching_bullets": bullets,
        "fallback": True,
    }


def parse_meal_text(raw_text: str) -> dict[str, Any]:
    """Extract structured {item, quantity, unit} entities via Gemini and match against food_catalog."""
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise ValueError("raw_text must be a non-empty string.")

    api_key, model = _get_gemini_config()
    if not api_key:
        fallback_items = _resolve_parsed_items(_fallback_parse_meal_entries(raw_text))
        return {
            "items": fallback_items,
            "fallback": True,
            "message": "AI meal parser offline; matched locally from catalog.",
        }

    try:
        client = _build_client(api_key)
        response = _generate_with_model_fallback(
            client,
            model,
            contents=raw_text.strip(),
            config=types.GenerateContentConfig(
                system_instruction=(
                    "Extract food items, numeric quantities, and units from the user's meal text. "
                    "Normalize units to g, ml, piece, or serving (e.g. convert kg to g, L/liters to ml, "
                    "and standard glass/cup liquids to ml such as 1 glass = 250 ml). "
                    "Return only the structured food entities. Never calculate or estimate calories, "
                    "protein, carbs, fat, or totals."
                ),
                response_mime_type="application/json",
                response_schema=ParsedMealResponse,
                temperature=0.1,
            ),
        )

        parsed = getattr(response, "parsed", None)
        if parsed is None:
            raw_json = (getattr(response, "text", None) or "").strip()
            if not raw_json:
                raise ValueError("Empty response from Gemini.")
            parsed = ParsedMealResponse.model_validate_json(raw_json)
        elif not isinstance(parsed, ParsedMealResponse):
            parsed = ParsedMealResponse.model_validate(parsed)

        return {
            "items": _resolve_parsed_items(parsed.items),
            "fallback": False,
            "message": None,
        }
    except Exception:
        fallback_items = _resolve_parsed_items(_fallback_parse_meal_entries(raw_text))
        return {
            "items": fallback_items,
            "fallback": True,
            "message": "AI meal parser unavailable; matched locally from catalog.",
        }


def generate_coach_summary(analytics_payload: dict[str, Any]) -> dict[str, Any]:
    """Format pre-computed deterministic analytics into a Markdown table and coaching bullets."""
    if not isinstance(analytics_payload, dict) or not analytics_payload:
        raise ValueError("analytics_payload must be a non-empty dict.")

    api_key, model = _get_gemini_config()
    if not api_key:
        return _build_fallback_summary(analytics_payload)

    try:
        client = _build_client(api_key)
        progression = analytics_payload.get("progression") or {}
        compact_payload = {
            "user_id": analytics_payload.get("user_id"),
            "display_name": analytics_payload.get("display_name"),
            "target_date": analytics_payload.get("target_date"),
            "nutrition": analytics_payload.get("nutrition"),
            "streak": analytics_payload.get("streak"),
            "muscle_heatmap": analytics_payload.get("muscle_heatmap"),
            "progression": {
                "total_sessions": progression.get("total_sessions", 0),
                "total_volume_kg": progression.get("total_volume_kg", 0.0),
                "recent_sessions": (progression.get("by_session") or [])[-5:],
            },
        }
        payload_json = json.dumps(compact_payload, ensure_ascii=False)
        response = _generate_with_model_fallback(
            client,
            model,
            contents=(
                "Format the following pre-computed fitness telemetry JSON into a concise "
                "Markdown status table (Calories, Protein, Streak, Top Muscle Focus) and "
                "2 to 3 grounded coaching bullets:\n\n"
                f"{payload_json}"
            ),
            config=types.GenerateContentConfig(
                system_instruction=(
                    "You are a concise fitness telemetry formatter. Use ONLY the exact numbers "
                    "provided in the JSON payload. Never perform arithmetic, never invent new "
                    "metrics or numbers, and return 2 to 3 short coaching bullets."
                ),
                response_mime_type="application/json",
                response_schema=CoachSummaryResponse,
                temperature=0.2,
            ),
        )

        parsed = getattr(response, "parsed", None)
        if parsed is None:
            raw_json = (getattr(response, "text", None) or "").strip()
            if not raw_json:
                raise ValueError("Empty response from Gemini.")
            parsed = CoachSummaryResponse.model_validate_json(raw_json)
        elif not isinstance(parsed, CoachSummaryResponse):
            parsed = CoachSummaryResponse.model_validate(parsed)

        table = parsed.markdown_table.strip()
        bullets = [bullet.strip() for bullet in parsed.coaching_bullets if bullet and bullet.strip()]
        if not table or not bullets:
            raise ValueError("Incomplete coach summary from Gemini.")

        return {
            "markdown_table": table,
            "coaching_bullets": bullets[:3],
            "fallback": False,
        }
    except Exception:
        return _build_fallback_summary(analytics_payload)


def _extract_json_object(raw_text: str) -> str:
    """Strip optional markdown code fences and isolate the first JSON object."""
    text = (raw_text or "").strip()
    if not text:
        raise FoodLookupResponseError(
            "Web food lookup returned an empty response. Enter nutrition facts manually."
        )
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, flags=re.IGNORECASE)
    if fence_match:
        text = fence_match.group(1).strip()
    if text.startswith("{") and text.endswith("}"):
        return text
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]
    raise FoodLookupResponseError(
        "Web food lookup returned malformed nutrition data. Enter nutrition facts manually."
    )


def _normalize_finite_float(value: Any, field_name: str, *, positive: bool = False) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise FoodLookupResponseError(
            f"Web food lookup returned invalid '{field_name}'. Enter nutrition facts manually."
        )
    num = float(value)
    if not math.isfinite(num):
        raise FoodLookupResponseError(
            f"Web food lookup returned non-finite '{field_name}'. Enter nutrition facts manually."
        )
    if positive and num <= 0:
        raise FoodLookupResponseError(
            f"Web food lookup returned invalid '{field_name}'. Enter nutrition facts manually."
        )
    if not positive and num < 0:
        raise FoodLookupResponseError(
            f"Web food lookup returned negative '{field_name}'. Enter nutrition facts manually."
        )
    return round(num, 2)


def _normalize_lookup_unit(raw_unit: Any) -> str:
    cleaned = str(raw_unit or "").strip().lower()
    mapped = _LOOKUP_UNIT_ALIASES.get(cleaned)
    if mapped is None or mapped not in _VALID_LOOKUP_UNITS:
        raise FoodLookupResponseError(
            "Web food lookup returned an unsupported base unit. Enter nutrition facts manually."
        )
    return mapped


def _clean_source_title(raw_title: str, fallback: str) -> str:
    title = " ".join((raw_title or "").strip().split())
    if not title:
        return fallback
    # Some search backends occasionally concatenate adjacent page titles; trim cleanly.
    if len(title) > 80:
        title = title[:77].rstrip(" -|·:,") + "..."
    return title


def _search_web_for_food(query: str, max_results: int = 6) -> list[dict[str, str]]:
    """Fetch free live web search results (title, url, snippet) via ddgs with no API key."""
    from ddgs import DDGS

    attempts = (
        (f"{query} nutrition facts", "yahoo"),
        (f"{query} calories protein", "yahoo"),
        (f"{query} nutrition facts", "auto"),
    )

    raw_results: list[dict[str, Any]] = []
    last_exc: Exception | None = None
    for search_query, backend in attempts:
        try:
            with DDGS(timeout=10) as ddgs:
                results = list(ddgs.text(search_query, max_results=max_results, backend=backend))
            if results:
                raw_results = results
                break
        except Exception as exc:
            last_exc = exc

    if not raw_results and last_exc is not None:
        raise FoodLookupUnavailableError(
            "Free web search is temporarily unavailable. Try again shortly or enter nutrition facts manually."
        ) from last_exc

    entries: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    for item in raw_results:
        if not isinstance(item, dict):
            continue
        snippet = " ".join(str(item.get("body") or "").strip().split())
        raw_url = str(item.get("href") or item.get("url") or "").strip()
        parsed = urlparse(raw_url)
        valid_url = raw_url if (parsed.scheme in ("http", "https") and parsed.netloc) else ""
        if valid_url and valid_url in seen_urls:
            continue
        if valid_url:
            seen_urls.add(valid_url)
        raw_title = str(item.get("title") or "").strip()
        title = _clean_source_title(raw_title, parsed.netloc if valid_url else "Web source")
        if not snippet and not valid_url:
            continue
        entries.append(
            {
                "title": title,
                "url": valid_url,
                "snippet": snippet[:400],
            }
        )
    return entries


def _extract_sources_from_search_entries(entries: list[dict[str, str]]) -> list[dict[str, str]]:
    """Return deduplicated clickable http(s) sources from retrieved web search results."""
    sources: list[dict[str, str]] = []
    seen_urls: set[str] = set()
    for entry in entries:
        url = str(entry.get("url") or "").strip()
        if not url or url in seen_urls:
            continue
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            continue
        seen_urls.add(url)
        sources.append(
            {
                "title": _clean_source_title(str(entry.get("title") or ""), parsed.netloc),
                "url": url,
            }
        )
    return sources


def _is_rate_limit_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code == 429:
        return True
    text = str(exc).upper()
    return (
        "RESOURCE_EXHAUSTED" in text
        or "RATE LIMIT" in text
        or "RATE_LIMIT" in text
        or "QUOTA" in text
        or "429" in text
    )


def lookup_food_on_web(query: str) -> dict[str, Any]:
    """Perform a free web-search-grounded nutrition preview lookup without mutating any DB table."""
    cleaned_query = " ".join(str(query or "").strip().split())
    if not cleaned_query:
        raise ValueError("query must be a non-empty string.")
    if len(cleaned_query) > MAX_FOOD_LOOKUP_QUERY_LEN:
        raise ValueError(f"query must be {MAX_FOOD_LOOKUP_QUERY_LEN} characters or fewer.")

    api_key, model = _get_gemini_config()
    if not api_key:
        raise FoodLookupUnavailableError(
            "GEMINI_API_KEY is not configured. Enter nutrition facts manually."
        )

    search_entries = _search_web_for_food(cleaned_query, max_results=6)
    if not search_entries:
        raise FoodLookupUnavailableError(
            "No web search results found for that food. Try a simpler name or enter nutrition facts manually."
        )

    context_lines: list[str] = []
    for idx, entry in enumerate(search_entries, start=1):
        source_label = entry["url"] or entry["title"]
        context_lines.append(
            f"[{idx}] {entry['title']} ({source_label})\nSnippet: {entry['snippet']}"
        )
    search_context = "\n\n".join(context_lines)

    prompt = (
        f"Requested food: {cleaned_query}\n\n"
        f"Retrieved live web search snippets:\n{search_context}\n\n"
        "Extract a single clean JSON nutrition profile grounded in the snippets above:\n"
        "{\n"
        '  "food_name": "Standardized food name (explicitly note raw vs. cooked if applicable)",\n'
        '  "base_amount": 100,\n'
        '  "base_unit": "g",\n'
        '  "calories": 0,\n'
        '  "protein_g": 0,\n'
        '  "carbs_g": 0,\n'
        '  "fat_g": 0,\n'
        '  "preparation_note": "Brief note on preparation state / oil / serving basis from the snippets",\n'
        '  "confidence": "medium"\n'
        "}\n"
        "Rules:\n"
        "- Base your values strictly on the retrieved web search snippets above.\n"
        "- Standardize base_amount/base_unit to 100 g, 100 ml, 1 piece, or 1 serving as appropriate "
        "(convert proportionally if a snippet gives e.g. 200 ml or 150 g).\n"
        "- base_unit MUST be one of: g, ml, piece, serving.\n"
        "- confidence MUST be one of: low, medium, high (use low if snippets conflict or lack full macros).\n"
        "- All macro and calorie values must be non-negative numbers (use 0 if carbs_g or fat_g is omitted by snippets, never null)."
    )

    try:
        client = _build_client(api_key)
        response = _generate_with_model_fallback(
            client,
            model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=(
                    "You are a precise nutrition data extractor. Extract structured JSON nutrition "
                    "values grounded strictly in the provided web search snippets. Explicitly note "
                    "raw vs. cooked state when applicable. Do not invent URLs. Return only one valid JSON object."
                ),
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
    except Exception as exc:
        if _is_rate_limit_error(exc):
            raise FoodLookupUnavailableError(
                "Web food lookup is rate-limited right now. "
                "Try again later or enter nutrition facts manually."
            ) from exc
        raise FoodLookupResponseError(
            "Web food lookup failed to parse results with Gemini. Enter nutrition facts manually."
        ) from exc

    raw_text = getattr(response, "text", None) or ""
    json_str = _extract_json_object(raw_text)
    try:
        payload = json.loads(json_str)
    except json.JSONDecodeError as exc:
        raise FoodLookupResponseError(
            "Web food lookup returned invalid JSON. Enter nutrition facts manually."
        ) from exc

    if not isinstance(payload, dict):
        raise FoodLookupResponseError(
            "Web food lookup returned malformed nutrition data. Enter nutrition facts manually."
        )

    food_name = str(payload.get("food_name") or "").strip()
    if not food_name:
        raise FoodLookupResponseError(
            "Web food lookup did not include a food_name. Enter nutrition facts manually."
        )

    base_amount = _normalize_finite_float(payload.get("base_amount"), "base_amount", positive=True)
    base_unit = _normalize_lookup_unit(payload.get("base_unit"))
    calories = _normalize_finite_float(payload.get("calories"), "calories")
    protein_g = _normalize_finite_float(payload.get("protein_g"), "protein_g")
    carbs_raw = payload.get("carbs_g")
    fat_raw = payload.get("fat_g")
    carbs_g = _normalize_finite_float(0.0 if carbs_raw is None else carbs_raw, "carbs_g")
    fat_g = _normalize_finite_float(0.0 if fat_raw is None else fat_raw, "fat_g")
    preparation_note = str(payload.get("preparation_note") or "").strip()
    raw_confidence = str(payload.get("confidence") or "medium").strip().lower()
    confidence = raw_confidence if raw_confidence in _VALID_CONFIDENCE else "medium"
    sources = _extract_sources_from_search_entries(search_entries)

    return {
        "food_name": food_name,
        "base_amount": base_amount,
        "base_unit": base_unit,
        "calories": calories,
        "protein_g": protein_g,
        "carbs_g": carbs_g,
        "fat_g": fat_g,
        "preparation_note": preparation_note,
        "confidence": confidence,
        "sources": sources,
    }
