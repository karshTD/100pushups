from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import CUSTOM_STAPLES_PATH, RAW_DATA_DIR
from app.db.connection import (
    DBConnection,
    get_connection,
    init_db,
    is_turso_configured,
)
from app.db.repositories import create_user, get_user
from app.db.seed_food_db import (
    SOURCE_IFCT,
    SOURCE_INDB,
    SOURCE_PACKAGED,
    UPSERT_SQL,
    IngestionStats,
    load_custom_staples,
    load_ifct2017,
    load_indb,
    load_packaged_foods,
)

BATCH_SIZE = 200

DEFAULT_USERS: tuple[dict[str, Any], ...] = (
    {
        "user_id": "user_a",
        "display_name": "User A",
        "body_model_type": "mesomorph",
        "daily_calorie_target": 2250,
        "daily_protein_target_g": 175.0,
        "daily_carbs_target_g": 240.0,
        "daily_fat_target_g": 68.0,
    },
    {
        "user_id": "user_b",
        "display_name": "User B",
        "body_model_type": "endomorph",
        "daily_calorie_target": 2400,
        "daily_protein_target_g": 160.0,
        "daily_carbs_target_g": 240.0,
        "daily_fat_target_g": 65.0,
    },
)


def _upsert_in_batches(
    conn: DBConnection,
    all_stats: list[IngestionStats],
    batch_size: int = BATCH_SIZE,
) -> int:
    total = 0
    for stats in all_stats:
        records = stats.records
        for start in range(0, len(records), batch_size):
            chunk = records[start : start + batch_size]
            conn.executemany(UPSERT_SQL, chunk)
            conn.commit()
            total += len(chunk)
    return total


def seed_day_one_catalog(*, allow_local: bool = False) -> None:
    """Initialize schema, seed base food_catalog, and ensure clean Day-1 user_a/user_b rows.

    Intentionally skips seed_my_history.py so the database starts clean from Day 1.
    """
    if not is_turso_configured() and not allow_local:
        raise SystemExit(
            "Error: TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be set before seeding Turso.\n"
            "Set them in backend/.env or your shell environment (or pass --allow-local for a local dry run)."
        )

    target = "Turso (libSQL)" if is_turso_configured() else "local SQLite (--allow-local)"
    print(f"Initializing schema on {target}...")
    init_db()

    all_stats: list[IngestionStats] = [load_custom_staples(CUSTOM_STAPLES_PATH)]
    optional_sources: list[tuple[str, Path, Any]] = [
        (SOURCE_IFCT, RAW_DATA_DIR / "ifct2017_compositions.csv", load_ifct2017),
        (SOURCE_INDB, RAW_DATA_DIR / "INDB.xlsx", load_indb),
        (SOURCE_PACKAGED, RAW_DATA_DIR / "packaged_foods_india.csv", load_packaged_foods),
    ]
    for source_name, source_path, loader in optional_sources:
        if source_path.exists():
            all_stats.append(loader(source_path))
        else:
            print(f"[{source_name}] Skipping missing optional dataset: {source_path}")

    conn = get_connection()
    try:
        upserted = _upsert_in_batches(conn, all_stats)
        catalog_count = int(
            conn.execute("SELECT COUNT(*) AS cnt FROM food_catalog;").fetchone()["cnt"]
        )
    finally:
        conn.close()

    print(f"Upserted {upserted} food catalog records (total in food_catalog: {catalog_count}).")

    for profile in DEFAULT_USERS:
        uid = profile["user_id"]
        if get_user(uid) is None:
            create_user(**profile)
            print(f"Created default Day-1 profile: {uid}")
        else:
            print(f"Profile already exists (left unchanged): {uid}")

    print("Done. Historical workout/meal logs were NOT seeded.")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Idempotently seed schema, base food_catalog, and Day-1 user_a/user_b rows on Turso."
    )
    parser.add_argument(
        "--allow-local",
        action="store_true",
        help="Allow running against local SQLite when Turso env vars are unset.",
    )
    args = parser.parse_args()
    seed_day_one_catalog(allow_local=args.allow_local)
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    raise SystemExit(main())
