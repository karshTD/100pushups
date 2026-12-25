from __future__ import annotations

import csv
import json
import math
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pandas as pd

try:
    from app.config import CUSTOM_STAPLES_PATH, DB_PATH, RAW_DATA_DIR
    from app.db.connection import DBConnection, get_connection, init_db
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from app.config import CUSTOM_STAPLES_PATH, DB_PATH, RAW_DATA_DIR
    from app.db.connection import DBConnection, get_connection, init_db

SOURCE_CUSTOM = "CUSTOM"
SOURCE_IFCT = "ICMR_NIN_IFCT2017"
SOURCE_INDB = "INDB_COOKED"
SOURCE_PACKAGED = "FSSAI_PACKAGED"

KJ_TO_KCAL = 4.184
VALID_BASE_UNITS = {"g", "ml", "piece", "serving"}
MISSING_TOKENS = {"", "na", "n/a", "nan", "nd", "none", "null", "-", "--", "tr", "trace"}
IGNORED_PARENS = {"raw", "cooked", "boiled", "fried", "roasted", "steamed", "toasted", "baked"}

DEFAULT_CUSTOM_STAPLES: list[dict[str, Any]] = [
    {
        "food_id": "chicken_breast_boneless",
        "name": "Chicken Breast (Boneless, Raw)",
        "aliases": json.dumps(["boneless chicken breast", "chicken breast", "raw chicken breast"]),
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 120.0,
        "protein_per_base_g": 22.5,
        "carbs_per_base_g": 0.0,
        "fat_per_base_g": 2.6,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "chicken_breast_bone_in",
        "name": "Chicken Breast (Bone-In, Raw)",
        "aliases": json.dumps(["bone in chicken breast", "chicken breast with bone"]),
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 102.0,
        "protein_per_base_g": 18.5,
        "carbs_per_base_g": 0.0,
        "fat_per_base_g": 2.4,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "chicken_curry_cut",
        "name": "Chicken Curry Cut (Bone-In, Skinless, Raw)",
        "aliases": json.dumps(["curry cut chicken", "chicken curry pieces"]),
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 135.0,
        "protein_per_base_g": 17.5,
        "carbs_per_base_g": 0.0,
        "fat_per_base_g": 7.0,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "whole_egg_boiled",
        "name": "Whole Egg (Boiled)",
        "aliases": json.dumps(["boiled egg", "whole egg", "boiled whole egg", "anda"]),
        "category": "custom_staple",
        "base_unit": "piece",
        "base_amount": 1.0,
        "calories_per_base": 77.0,
        "protein_per_base_g": 6.3,
        "carbs_per_base_g": 0.6,
        "fat_per_base_g": 5.3,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "egg_white_boiled",
        "name": "Egg White (Boiled)",
        "aliases": json.dumps(["boiled egg white", "egg whites", "egg white"]),
        "category": "custom_staple",
        "base_unit": "piece",
        "base_amount": 1.0,
        "calories_per_base": 17.0,
        "protein_per_base_g": 3.6,
        "carbs_per_base_g": 0.2,
        "fat_per_base_g": 0.1,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "whey_shake_water",
        "name": "Whey Protein Shake (in Water)",
        "aliases": json.dumps(["whey shake", "whey with water", "1 scoop whey water"]),
        "category": "custom_staple",
        "base_unit": "serving",
        "base_amount": 1.0,
        "calories_per_base": 120.0,
        "protein_per_base_g": 24.0,
        "carbs_per_base_g": 3.0,
        "fat_per_base_g": 1.5,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "whey_shake_milk_pb",
        "name": "Whey Protein Shake (Milk + Peanut Butter)",
        "aliases": json.dumps(["whey milk pb", "whey with milk and peanut butter"]),
        "category": "custom_staple",
        "base_unit": "serving",
        "base_amount": 1.0,
        "calories_per_base": 365.0,
        "protein_per_base_g": 35.5,
        "carbs_per_base_g": 18.0,
        "fat_per_base_g": 16.5,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "white_rice_cooked",
        "name": "White Rice (Cooked)",
        "aliases": json.dumps(["cooked white rice", "steamed rice", "chawal", "boiled rice"]),
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 130.0,
        "protein_per_base_g": 2.7,
        "carbs_per_base_g": 28.2,
        "fat_per_base_g": 0.3,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "paneer_raw",
        "name": "Paneer (Raw)",
        "aliases": json.dumps(["raw paneer", "cottage cheese", "fresh paneer"]),
        "category": "custom_staple",
        "base_unit": "g",
        "base_amount": 100.0,
        "calories_per_base": 265.0,
        "protein_per_base_g": 18.3,
        "carbs_per_base_g": 1.2,
        "fat_per_base_g": 20.8,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "milk_toned",
        "name": "Milk (Toned, 3% Fat)",
        "aliases": json.dumps(["milk", "toned milk", "amul taaza", "mother dairy toned milk", "doodh", "glass of milk"]),
        "category": "custom_staple",
        "base_unit": "ml",
        "base_amount": 100.0,
        "calories_per_base": 59.0,
        "protein_per_base_g": 3.0,
        "carbs_per_base_g": 4.8,
        "fat_per_base_g": 3.0,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "milk_full_cream",
        "name": "Milk (Full Cream, 6% Fat)",
        "aliases": json.dumps(["full cream milk", "amul gold", "buffalo milk", "whole milk", "full fat milk"]),
        "category": "custom_staple",
        "base_unit": "ml",
        "base_amount": 100.0,
        "calories_per_base": 88.0,
        "protein_per_base_g": 3.2,
        "carbs_per_base_g": 4.8,
        "fat_per_base_g": 6.0,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "milk_double_toned",
        "name": "Milk (Double Toned, 1.5% Fat)",
        "aliases": json.dumps(["double toned milk", "low fat milk", "amul slim n trim", "light milk"]),
        "category": "custom_staple",
        "base_unit": "ml",
        "base_amount": 100.0,
        "calories_per_base": 46.0,
        "protein_per_base_g": 3.1,
        "carbs_per_base_g": 4.9,
        "fat_per_base_g": 1.5,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "milk_skimmed",
        "name": "Milk (Skimmed, Fat-Free)",
        "aliases": json.dumps(["skimmed milk", "skim milk", "fat free milk", "nonfat milk"]),
        "category": "custom_staple",
        "base_unit": "ml",
        "base_amount": 100.0,
        "calories_per_base": 35.0,
        "protein_per_base_g": 3.4,
        "carbs_per_base_g": 5.0,
        "fat_per_base_g": 0.2,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "milk_whole_cow",
        "name": "Milk (Whole Cow Milk)",
        "aliases": json.dumps(["cow milk", "whole cow milk", "fresh cow milk"]),
        "category": "custom_staple",
        "base_unit": "ml",
        "base_amount": 100.0,
        "calories_per_base": 67.0,
        "protein_per_base_g": 3.2,
        "carbs_per_base_g": 4.8,
        "fat_per_base_g": 3.8,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
    {
        "food_id": "milk_soy_unsweetened",
        "name": "Soy Milk (Unsweetened)",
        "aliases": json.dumps(["soy milk", "soya milk"]),
        "category": "custom_staple",
        "base_unit": "ml",
        "base_amount": 100.0,
        "calories_per_base": 33.0,
        "protein_per_base_g": 3.3,
        "carbs_per_base_g": 1.2,
        "fat_per_base_g": 1.8,
        "source": SOURCE_CUSTOM,
        "priority": 1,
    },
]

UPSERT_SQL = """
INSERT INTO food_catalog (
    food_id, name, aliases, category, base_unit, base_amount,
    calories_per_base, protein_per_base_g, carbs_per_base_g, fat_per_base_g,
    source, priority
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(food_id) DO UPDATE SET
    name = excluded.name,
    aliases = excluded.aliases,
    category = excluded.category,
    base_unit = excluded.base_unit,
    base_amount = excluded.base_amount,
    calories_per_base = excluded.calories_per_base,
    protein_per_base_g = excluded.protein_per_base_g,
    carbs_per_base_g = excluded.carbs_per_base_g,
    fat_per_base_g = excluded.fat_per_base_g,
    source = excluded.source,
    priority = excluded.priority;
"""


@dataclass
class IngestionStats:
    source: str
    total_rows: int = 0
    accepted: int = 0
    skipped_empty_name: int = 0
    skipped_missing_macros: int = 0
    skipped_duplicates: int = 0
    disambiguated_ids: int = 0
    records: list[tuple[Any, ...]] = field(default_factory=list)


def clean_text(val: Any) -> str:
    """Strip whitespace and normalize non-breaking spaces."""
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return ""
    try:
        if pd.isna(val):
            return ""
    except (TypeError, ValueError):
        pass
    text = str(val).replace("\xa0", " ").strip()
    return re.sub(r"\s+", " ", text)


def slugify(text: str) -> str:
    """Convert text to an ASCII snake_case identifier slug."""
    normalized = unicodedata.normalize("NFKD", text)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "_", ascii_text).strip("_")


def parse_float(val: Any) -> float | None:
    """Safely parse numeric strings (including '<0.01' or '7,65') or return None."""
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(float(val)) else None
    text = clean_text(val)
    if text.lower() in MISSING_TOKENS:
        return None
    # Strip inequality/approximation prefixes like '<0.01' or '~12'.
    text = text.lstrip("<>~≈ ").strip()
    # Handle European decimal commas like '7,65' without mangling multi-dot typos.
    if re.fullmatch(r"-?\d+,\d+", text):
        text = text.replace(",", ".")
    try:
        parsed = float(text)
    except ValueError:
        return None
    return parsed if math.isfinite(parsed) else None


def normalize_unit(raw_unit: Any, default: str = "g") -> str:
    """Map raw unit strings to one of the canonical base_unit values."""
    text = clean_text(raw_unit).lower()
    if text in VALID_BASE_UNITS:
        return text
    if text in {"gm", "gms", "gram", "grams"}:
        return "g"
    if text in {"milliliter", "milliliters", "millilitre", "millilitres"}:
        return "ml"
    if text in {"pc", "pcs", "nos", "no", "unit", "egg"}:
        return "piece"
    if text in {"serve", "servings", "portion", "scoop"}:
        return "serving"
    return default


def normalize_col_name(col: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "_", clean_text(col).lower()).strip("_")


def resolve_columns(columns: list[Any], candidates_by_field: dict[str, list[str]]) -> dict[str, str | None]:
    """Dynamically map logical field names to exact dataframe column headers."""
    norm_to_orig: dict[str, str] = {}
    for col in columns:
        norm = normalize_col_name(col)
        if norm and norm not in norm_to_orig:
            norm_to_orig[norm] = str(col)

    resolved: dict[str, str | None] = {}
    for field_name, candidates in candidates_by_field.items():
        match: str | None = None
        for cand in candidates:
            if cand in norm_to_orig:
                match = norm_to_orig[cand]
                break
        if match is None:
            for cand in candidates:
                for norm, orig in norm_to_orig.items():
                    if cand in norm:
                        match = orig
                        break
                if match is not None:
                    break
        resolved[field_name] = match
    return resolved


def is_kj_energy_column(df: pd.DataFrame, col_map: dict[str, str | None]) -> bool:
    """Detect whether the mapped energy column stores kilojoules instead of kcal."""
    energy_col = col_map.get("energy")
    if not energy_col:
        return False
    norm = normalize_col_name(energy_col)
    if "kj" in norm:
        return True
    if "kcal" in norm:
        return False

    # Ambiguous columns like IFCT's 'enerc': compare against Atwater kcal estimate.
    ratios: list[float] = []
    prot_col = col_map.get("protein")
    carb_col = col_map.get("carbs")
    fat_col = col_map.get("fat")
    for _, row in df.head(50).iterrows():
        e = parse_float(row.get(energy_col))
        p = parse_float(row.get(prot_col)) if prot_col else 0.0
        c = parse_float(row.get(carb_col)) if carb_col else 0.0
        f = parse_float(row.get(fat_col)) if fat_col else 0.0
        atwater = 4.0 * (p or 0.0) + 4.0 * (c or 0.0) + 9.0 * (f or 0.0)
        if e and e > 0 and atwater > 10.0:
            ratios.append(e / atwater)
    if ratios:
        ratios.sort()
        median_ratio = ratios[len(ratios) // 2]
        return median_ratio > 2.5
    return False


def ensure_custom_staples_csv(csv_path: Path) -> bool:
    """Create or seed data/custom/custom_staples.csv with default staples if empty."""
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    if csv_path.exists() and csv_path.read_text(encoding="utf-8-sig").strip():
        return False

    fieldnames = [
        "food_id",
        "name",
        "aliases",
        "category",
        "base_unit",
        "base_amount",
        "calories_per_base",
        "protein_per_base_g",
        "carbs_per_base_g",
        "fat_per_base_g",
        "source",
        "priority",
    ]
    with csv_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(DEFAULT_CUSTOM_STAPLES)
    return True


def append_deduplicated_record(
    stats: IngestionStats,
    seen_records: dict[str, tuple[float, float, float | None, float | None, float, str]],
    base_food_id: str,
    name: str,
    aliases: list[str],
    category: str,
    base_unit: str,
    base_amount: float,
    calories: float,
    protein: float,
    carbs: float | None,
    fat: float | None,
    source: str,
    priority: int,
) -> None:
    """Deduplicate identical entries or suffix colliding food_id slugs cleanly."""
    signature = (
        round(calories, 2),
        round(protein, 2),
        round(carbs, 2) if carbs is not None else None,
        round(fat, 2) if fat is not None else None,
        round(base_amount, 2),
        base_unit,
    )

    candidate_id = base_food_id
    suffix = 2
    while candidate_id in seen_records:
        if seen_records[candidate_id] == signature:
            stats.skipped_duplicates += 1
            return
        candidate_id = f"{base_food_id}_{suffix}"
        suffix += 1

    if candidate_id != base_food_id:
        stats.disambiguated_ids += 1

    seen_records[candidate_id] = signature
    unique_aliases = list(dict.fromkeys(a for a in (clean_text(x) for x in aliases) if a))
    stats.records.append(
        (
            candidate_id,
            name,
            json.dumps(unique_aliases, ensure_ascii=False),
            category,
            base_unit,
            round(base_amount, 4),
            round(calories, 2),
            round(protein, 2),
            round(carbs, 2) if carbs is not None else None,
            round(fat, 2) if fat is not None else None,
            source,
            priority,
        )
    )
    stats.accepted += 1


def parse_aliases_value(raw: Any) -> list[str]:
    """Parse JSON list or delimiter-separated alias text into a clean string list."""
    text = clean_text(raw)
    if not text:
        return []
    if text.startswith("["):
        try:
            loaded = json.loads(text)
            if isinstance(loaded, list):
                return [clean_text(x) for x in loaded if clean_text(x)]
        except json.JSONDecodeError:
            pass
    return [clean_text(part) for part in re.split(r"[|;,]", text) if clean_text(part)]


def extract_indb_aliases(name: str) -> list[str]:
    """Extract parenthetical Hindi/alternate recipe names from INDB food titles."""
    aliases: list[str] = []
    for match in re.findall(r"\(([^()]{3,})\)", name):
        cleaned = clean_text(match)
        if cleaned.lower() not in IGNORED_PARENS:
            aliases.append(cleaned)
    return aliases


def load_custom_staples(csv_path: Path) -> IngestionStats:
    """Load personal staples from custom_staples.csv with priority=1."""
    seeded_default = ensure_custom_staples_csv(csv_path)
    df = pd.read_csv(csv_path, encoding="utf-8-sig")
    col_map = resolve_columns(
        list(df.columns),
        {
            "food_id": ["food_id", "id", "slug"],
            "name": ["name", "food_name", "item_name"],
            "aliases": ["aliases", "alias"],
            "category": ["category"],
            "base_unit": ["base_unit", "unit"],
            "base_amount": ["base_amount", "serving_size"],
            "energy": ["calories_per_base", "energy_kcal", "calories_kcal", "calories"],
            "protein": ["protein_per_base_g", "protein_g", "proteins_g"],
            "carbs": ["carbs_per_base_g", "carb_g", "carbohydrates_g"],
            "fat": ["fat_per_base_g", "fat_g", "total_fat_g"],
            "priority": ["priority"],
        },
    )
    print(f"[{SOURCE_CUSTOM}] File: {csv_path.name} (seeded_defaults={seeded_default})")
    print(f"         Detected columns: {col_map}")

    stats = IngestionStats(source=SOURCE_CUSTOM, total_rows=len(df))
    seen: dict[str, tuple[float, float, float | None, float | None, float, str]] = {}

    for _, row in df.iterrows():
        name = clean_text(row.get(col_map["name"])) if col_map["name"] else ""
        if not name:
            stats.skipped_empty_name += 1
            continue

        calories = parse_float(row.get(col_map["energy"])) if col_map["energy"] else None
        protein = parse_float(row.get(col_map["protein"])) if col_map["protein"] else None
        if calories is None or protein is None:
            stats.skipped_missing_macros += 1
            continue

        raw_id = clean_text(row.get(col_map["food_id"])) if col_map["food_id"] else ""
        food_id = slugify(raw_id or name)
        if not food_id:
            stats.skipped_empty_name += 1
            continue

        carbs = parse_float(row.get(col_map["carbs"])) if col_map["carbs"] else None
        fat = parse_float(row.get(col_map["fat"])) if col_map["fat"] else None
        base_unit = normalize_unit(row.get(col_map["base_unit"]) if col_map["base_unit"] else "g")
        base_amount = parse_float(row.get(col_map["base_amount"])) if col_map["base_amount"] else None
        if base_amount is None or base_amount <= 0:
            base_amount = 100.0 if base_unit in {"g", "ml"} else 1.0
        category = clean_text(row.get(col_map["category"])) if col_map["category"] else ""
        aliases = parse_aliases_value(row.get(col_map["aliases"])) if col_map["aliases"] else []
        prio_val = parse_float(row.get(col_map["priority"])) if col_map["priority"] else None
        priority = int(prio_val) if prio_val is not None else 1

        append_deduplicated_record(
            stats=stats,
            seen_records=seen,
            base_food_id=food_id,
            name=name,
            aliases=aliases,
            category=category or "custom_staple",
            base_unit=base_unit,
            base_amount=base_amount,
            calories=calories,
            protein=protein,
            carbs=carbs,
            fat=fat,
            source=SOURCE_CUSTOM,
            priority=priority,
        )
    return stats


def load_ifct2017(csv_path: Path) -> IngestionStats:
    """Ingest raw Indian ingredients from ICMR-NIN IFCT 2017 compositions CSV."""
    df = pd.read_csv(csv_path, encoding="utf-8-sig")
    col_map = resolve_columns(
        list(df.columns),
        {
            "code": ["code", "food_code"],
            "name": ["name", "food_name", "item_name"],
            "scientific": ["scie", "scientific_name"],
            "energy": ["energy_kcal", "calories_kcal", "enerc", "energy_kj"],
            "protein": ["protein_g", "proteins_g", "protcnt"],
            "carbs": ["carb_g", "carbs_g", "carbohydrates_g", "choavldf"],
            "fat": ["fat_g", "total_fat_g", "fatce"],
        },
    )
    convert_kj = is_kj_energy_column(df, col_map)
    print(f"[{SOURCE_IFCT}] File: {csv_path.name} (energy_unit={'kJ->kcal' if convert_kj else 'kcal'})")
    print(f"           Detected columns: {col_map}")

    stats = IngestionStats(source=SOURCE_IFCT, total_rows=len(df))
    seen: dict[str, tuple[float, float, float | None, float | None, float, str]] = {}

    for _, row in df.iterrows():
        name = clean_text(row.get(col_map["name"])) if col_map["name"] else ""
        if not name:
            stats.skipped_empty_name += 1
            continue

        energy = parse_float(row.get(col_map["energy"])) if col_map["energy"] else None
        protein = parse_float(row.get(col_map["protein"])) if col_map["protein"] else None
        if energy is None or protein is None:
            stats.skipped_missing_macros += 1
            continue

        calories = energy / KJ_TO_KCAL if convert_kj else energy
        carbs = parse_float(row.get(col_map["carbs"])) if col_map["carbs"] else None
        fat = parse_float(row.get(col_map["fat"])) if col_map["fat"] else None
        slug = slugify(name)
        if not slug:
            stats.skipped_empty_name += 1
            continue

        aliases: list[str] = []
        if col_map["scientific"]:
            sci = clean_text(row.get(col_map["scientific"]))
            if sci:
                aliases.append(sci)

        append_deduplicated_record(
            stats=stats,
            seen_records=seen,
            base_food_id=f"ifct_{slug}",
            name=name,
            aliases=aliases,
            category="raw_ingredient",
            base_unit="g",
            base_amount=100.0,
            calories=calories,
            protein=protein,
            carbs=carbs,
            fat=fat,
            source=SOURCE_IFCT,
            priority=0,
        )
    return stats


def load_indb(xlsx_path: Path) -> IngestionStats:
    """Inspect all sheets in INDB.xlsx and ingest cooked Indian food compositions."""
    excel_file = pd.ExcelFile(xlsx_path, engine="openpyxl")
    print(f"[{SOURCE_INDB}] File: {xlsx_path.name} (sheets={excel_file.sheet_names})")

    stats = IngestionStats(source=SOURCE_INDB)
    seen: dict[str, tuple[float, float, float | None, float | None, float, str]] = {}

    for sheet_name in excel_file.sheet_names:
        df = excel_file.parse(sheet_name)
        col_map = resolve_columns(
            list(df.columns),
            {
                "code": ["food_code", "code"],
                "name": ["food_name", "name", "item_name"],
                "serving_unit": ["servings_unit", "serving_unit", "base_unit"],
                "energy": ["energy_kcal", "calories_kcal", "energy_kj", "enerc"],
                "protein": ["protein_g", "proteins_g", "protcnt"],
                "carbs": ["carb_g", "carbs_g", "carbohydrates_g", "choavldf"],
                "fat": ["fat_g", "total_fat_g", "fatce"],
            },
        )
        if not col_map["name"] or not col_map["energy"] or not col_map["protein"]:
            print(f"       Skipping sheet '{sheet_name}' (missing required food/macro columns)")
            continue

        convert_kj = is_kj_energy_column(df, col_map)
        print(
            f"       Sheet '{sheet_name}' matched "
            f"(energy_unit={'kJ->kcal' if convert_kj else 'kcal'}, base=100g): {col_map}"
        )
        stats.total_rows += len(df)

        for _, row in df.iterrows():
            name = clean_text(row.get(col_map["name"]))
            if not name:
                stats.skipped_empty_name += 1
                continue

            energy = parse_float(row.get(col_map["energy"]))
            protein = parse_float(row.get(col_map["protein"]))
            if energy is None or protein is None:
                stats.skipped_missing_macros += 1
                continue

            calories = energy / KJ_TO_KCAL if convert_kj else energy
            carbs = parse_float(row.get(col_map["carbs"])) if col_map["carbs"] else None
            fat = parse_float(row.get(col_map["fat"])) if col_map["fat"] else None
            slug = slugify(name)
            if not slug:
                stats.skipped_empty_name += 1
                continue

            append_deduplicated_record(
                stats=stats,
                seen_records=seen,
                base_food_id=f"indb_{slug}",
                name=name,
                aliases=extract_indb_aliases(name),
                category="indian_cooked",
                base_unit="g",
                base_amount=100.0,
                calories=calories,
                protein=protein,
                carbs=carbs,
                fat=fat,
                source=SOURCE_INDB,
                priority=0,
            )
    return stats


def load_packaged_foods(csv_path: Path) -> IngestionStats:
    """Ingest packaged Indian foods (FSSAI/label data) from CSV."""
    df = pd.read_csv(csv_path, encoding="utf-8-sig")
    col_map = resolve_columns(
        list(df.columns),
        {
            "name": ["item_name", "food_name", "name", "product_name"],
            "brand": ["brand_name", "brand"],
            "serving_size": ["serving_size_g", "base_amount", "serving_size"],
            "energy": ["calories_kcal", "energy_kcal", "energy_kj"],
            "protein": ["proteins_g", "protein_g"],
            "carbs": ["carbohydrates_g", "carb_g", "carbs_g"],
            "fat": ["total_fat_g", "fat_g"],
        },
    )
    convert_kj = is_kj_energy_column(df, col_map)
    print(
        f"[{SOURCE_PACKAGED}] File: {csv_path.name} "
        f"(energy_unit={'kJ->kcal' if convert_kj else 'kcal'})"
    )
    print(f"                 Detected columns: {col_map}")

    stats = IngestionStats(source=SOURCE_PACKAGED, total_rows=len(df))
    seen: dict[str, tuple[float, float, float | None, float | None, float, str]] = {}

    for _, row in df.iterrows():
        name = clean_text(row.get(col_map["name"])) if col_map["name"] else ""
        if not name:
            stats.skipped_empty_name += 1
            continue

        energy = parse_float(row.get(col_map["energy"])) if col_map["energy"] else None
        protein = parse_float(row.get(col_map["protein"])) if col_map["protein"] else None
        if energy is None or protein is None:
            stats.skipped_missing_macros += 1
            continue

        calories = energy / KJ_TO_KCAL if convert_kj else energy
        carbs = parse_float(row.get(col_map["carbs"])) if col_map["carbs"] else None
        fat = parse_float(row.get(col_map["fat"])) if col_map["fat"] else None
        serving_g = parse_float(row.get(col_map["serving_size"])) if col_map["serving_size"] else None
        base_amount = serving_g if serving_g is not None and serving_g > 0 else 100.0

        slug = slugify(name)
        if not slug:
            stats.skipped_empty_name += 1
            continue

        aliases: list[str] = []
        if col_map["brand"]:
            brand = clean_text(row.get(col_map["brand"]))
            if brand and brand.lower() not in name.lower():
                aliases.append(f"{brand.title()} {name}")

        append_deduplicated_record(
            stats=stats,
            seen_records=seen,
            base_food_id=f"fssai_{slug}",
            name=name,
            aliases=aliases,
            category="packaged_fssai",
            base_unit="g",
            base_amount=base_amount,
            calories=calories,
            protein=protein,
            carbs=carbs,
            fat=fat,
            source=SOURCE_PACKAGED,
            priority=0,
        )
    return stats


def upsert_all(conn: DBConnection, all_stats: list[IngestionStats]) -> None:
    """Idempotently upsert all parsed food records inside a single transaction."""
    for stats in all_stats:
        conn.executemany(UPSERT_SQL, stats.records)
    conn.commit()


def print_summary_and_samples(conn: DBConnection, all_stats: list[IngestionStats]) -> None:
    """Print schema tables, ingestion counts, DB row counts, and 3 sample queries."""
    tables = [
        r["name"]
        for r in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
        ).fetchall()
    ]
    print(f"\n=== SQLite Tables Initialized ===\n  {tables}")

    print("\n=== Ingestion Summary ===")
    for st in all_stats:
        skipped = st.skipped_empty_name + st.skipped_missing_macros + st.skipped_duplicates
        print(
            f"  {st.source:<18} | upserted={st.accepted:<4} | read={st.total_rows:<4} "
            f"| skipped={skipped} (empty_name={st.skipped_empty_name}, "
            f"invalid_macros={st.skipped_missing_macros}, exact_dup={st.skipped_duplicates}) "
            f"| disambiguated_slugs={st.disambiguated_ids}"
        )

    print("\n=== Database Row Counts by Source ===")
    rows = conn.execute(
        "SELECT source, COUNT(*) AS cnt FROM food_catalog GROUP BY source ORDER BY cnt DESC;"
    ).fetchall()
    total = 0
    for r in rows:
        print(f"  {r['source']:<18}: {r['cnt']}")
        total += r["cnt"]
    print(f"  {'TOTAL':<18}: {total}")

    print("\n=== Sample Verification Queries ===")
    sample_queries = [
        (
            "Custom staple (chicken_breast_bone_in)",
            "SELECT food_id, name, category, base_amount, base_unit, calories_per_base, protein_per_base_g, source, priority "
            "FROM food_catalog WHERE food_id = 'chicken_breast_bone_in';",
        ),
        (
            "Cooked Indian dish (INDB_COOKED)",
            "SELECT food_id, name, category, base_amount, base_unit, calories_per_base, protein_per_base_g, source, priority "
            "FROM food_catalog WHERE source = 'INDB_COOKED' AND lower(name) LIKE '%paneer%' ORDER BY name LIMIT 1;",
        ),
        (
            "Packaged FSSAI item (FSSAI_PACKAGED)",
            "SELECT food_id, name, category, base_amount, base_unit, calories_per_base, protein_per_base_g, source, priority "
            "FROM food_catalog WHERE source = 'FSSAI_PACKAGED' AND lower(name) LIKE '%hide & seek%' LIMIT 1;",
        ),
    ]
    for label, sql in sample_queries:
        row = conn.execute(sql).fetchone()
        print(f"  [{label}] -> {dict(row) if row else 'NOT FOUND'}")


def seed_database(db_path: Path = DB_PATH) -> Path:
    """Initialize SQLite schema and ingest all nutrition datasets into food_catalog."""
    resolved_db = Path(db_path).resolve()
    init_db(resolved_db)

    custom_path = CUSTOM_STAPLES_PATH
    ifct_path = RAW_DATA_DIR / "ifct2017_compositions.csv"
    indb_path = RAW_DATA_DIR / "INDB.xlsx"
    packaged_path = RAW_DATA_DIR / "packaged_foods_india.csv"

    all_stats: list[IngestionStats] = [load_custom_staples(custom_path)]

    optional_sources: list[tuple[str, Path, Any]] = [
        (SOURCE_IFCT, ifct_path, load_ifct2017),
        (SOURCE_INDB, indb_path, load_indb),
        (SOURCE_PACKAGED, packaged_path, load_packaged_foods),
    ]
    for source_name, source_path, loader in optional_sources:
        if source_path.exists():
            all_stats.append(loader(source_path))
        else:
            print(f"[{source_name}] Skipping missing optional dataset: {source_path}")

    conn = get_connection(resolved_db)
    try:
        upsert_all(conn, all_stats)
        print_summary_and_samples(conn, all_stats)
    finally:
        conn.close()

    return resolved_db


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    db_file = seed_database()
    print(f"\nInitialized SQLite database at: {db_file}")
