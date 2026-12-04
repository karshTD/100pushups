# Engineering Context & Architectural Invariants

This document captures the non-negotiable engineering boundaries of `fitness-telemetry`.

## 1. Zero LLM Arithmetic (Deterministic Core)
- All calorie/macro scaling, workout tonnage, monotonic session increments, active-day streaks, 21-day shade tiers, and weekly/session strength progression are computed deterministically in Python/SQL inside `backend/app/services/` (`food_engine.py`, `workout_engine.py`, `analytics_service.py`).
- `gemini_service.py` is restricted strictly to:
  1. Extracting `{item, quantity, unit}` entities from unstructured meal text (`parse_meal_text`).
  2. Formatting pre-computed deterministic analytics JSON into a Markdown status table and 2–3 coaching bullets (`generate_coach_summary`).
- Missing or failing `GEMINI_API_KEY` calls must degrade gracefully to deterministic fallback payloads without breaking logging or dashboard routes.

## 2. Strict `user_id` Tenant Isolation
- Every user-scoped table (`food_logs`, `workout_sessions`, `workout_sets`) requires `user_id` and filters queries with `WHERE user_id = ?`.
- Repository mutations (`delete_food_log`, `insert_workout_set`) verify ownership by `user_id` before modifying or deleting rows.
- Frontend `App.tsx` tracks `backendUserIds` per UI slot and uses `AbortController` when switching profiles (`user_a`, `user_b`, or `compare`) so stale responses never overwrite the active profile.

## 3. Append-Only Workout Telemetry
- Workout sessions per user increment monotonically (`1, 2, 3...`) via `get_next_session_number` and `BEGIN IMMEDIATE` inside `create_workout_session` with a `UNIQUE(user_id, session_number)` constraint.
- Existing sessions are never overwritten or renumbered when new workouts are logged.

## 4. Food Catalog Priority & Unknown-Item Isolation
- `food_catalog` combines seeded IFCT/INDB/FSSAI foods (`priority = 0`) with verified custom staples (`priority = 1`).
- `search_foods` always ranks `priority = 1` staples ahead of generic catalog rows, followed by exact/prefix/substring match quality on `name`, `food_id`, and `aliases`.
- When an item is missing or flagged `matched: false` by `parse_meal_text`, users register it via `POST /api/catalog/custom` (`category = "custom_staple"`, `source = "CUSTOM_USER"`, `priority = 1`) and log it deterministically via `POST /api/meals`.

## 5. Heatmap, Streak & Muscle Mapping
- **7-Day Muscle Heatmap:** Distinct workout sessions per muscle group within `[target_date - 6 days, target_date]` map to:
  - `0` hits -> `rested` (`#3b82f6`)
  - `1` hit -> `active` (`#ef4444`)
  - `2+` hits -> `peak` (`#991b1b`)
- **Frontend Silhouette Alignment:** Backend `legs` hits map onto both `quads` and `hamstrings` on `BodySilhouette` (in addition to any direct `quads`/`hamstrings` sets).
- **Streak & 21-Day Tiers:** Streaks count consecutive active dates (meal log or workout set) ending on `target_date` (or `target_date - 1` before today's first log), advancing `shade_tier = streak_days // 21` (`spark`, `ember`, `blaze`, `inferno`).
